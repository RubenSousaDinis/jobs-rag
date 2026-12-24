#!/usr/bin/env bash
# Watchdog for the self-hosted stack (PR 5u, #210). Run as root every 5 minutes by the host's
# task scheduler. After a Docker daemon restart, `restart: unless-stopped` did not bring our
# containers back (#204: 19 h and 12 h down); this script does, and nothing else:
#
#   daemon not ready, hold file present, or another run still busy  -> exit 0, change nothing
#   every expected service running                                   -> exit 0, silent
#   docker not found, or found but can't be run                      -> exit 1, change nothing
#   otherwise  `docker compose up -d --no-build --no-recreate <core>` and/or the crawler's `up`
#
# The scheduler's PATH can differ from a shell's, so a run by hand doesn't prove a scheduled one:
# after installing, read the log once the scheduler has fired.
#
# It never builds, pulls, migrates, stops or removes anything. Install and maintenance:
# README.md next to this file, "Watchdog: ensure-up".
#
# Usage: ensure-up.sh [REPO_DIR]
#   REPO_DIR               repo root; else $JOBS_RAG_DIR; else the repo containing this script
#   ENSURE_UP_SERVICES     core services (default "db service")
#   ENSURE_UP_SCHEDULED    services under profile "schedule" (default "crawler"; empty = none)
#   ENSURE_UP_LOG          log file (default: ensure-up.log beside the repo root)
#   ENSURE_UP_INFO_TIMEOUT seconds `docker info` may take (default 20)
#   ENSURE_UP_UP_TIMEOUT   seconds one `up` may take (default 900)
#   ENSURE_UP_LOCK_STALE_MIN  age after which a leftover mkdir lock is cleared (default 60)
#   DOCKER                 docker binary (default: "docker" on PATH, else /usr/local/bin/docker)
#   COMPOSE_FILE, COMPOSE_PROJECT_NAME and other compose env pass through untouched.

set -u

SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
REPO="${1:-${JOBS_RAG_DIR:-$(dirname "$0")/../..}}"
# Absolute before anything derives from it: the log and lock paths must not move with the `cd` below.
if ! REPO="$(cd "$REPO" 2>/dev/null && pwd)"; then
  echo "ensure-up: repo dir ${1:-${JOBS_RAG_DIR:-}} not found" >&2
  exit 1
fi
COMPOSE_DIR="$REPO/deploy/self-hosted"
LOG="${ENSURE_UP_LOG:-$(dirname "$REPO")/ensure-up.log}"
DOCKER="${DOCKER:-}"
# Fixed, not a setting: root runs what it finds here. Absolute and, on a normal install, root-owned.
DOCKER_FALLBACK="/usr/local/bin/docker"
CORE="${ENSURE_UP_SERVICES:-db service}"
SCHEDULED="${ENSURE_UP_SCHEDULED-crawler}"
INFO_TIMEOUT="${ENSURE_UP_INFO_TIMEOUT:-20}"
UP_TIMEOUT="${ENSURE_UP_UP_TIMEOUT:-900}"
LOCK_STALE_MIN="${ENSURE_UP_LOCK_STALE_MIN:-60}"
KEEP_LINES=500

log() {
  local line
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
  # Root writes this file in a directory a normal user can write: never follow a planted link.
  if [ -L "$LOG" ] || { [ -e "$LOG" ] && [ ! -f "$LOG" ]; }; then
    echo "ensure-up: not writing $LOG (symlink or not a regular file): $line" >&2
    return 0
  fi
  printf '%s\n' "$line" >>"$LOG" || return 0
  if [ "$(wc -l <"$LOG")" -gt "$KEEP_LINES" ]; then
    local tmp
    # mktemp creates a fresh file (O_EXCL), and mv replaces the name rather than writing through it.
    tmp="$(mktemp "$LOG.XXXXXX")" || return 0
    tail -n "$KEEP_LINES" "$LOG" >"$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$LOG"
    rm -f "$tmp"
  fi
}

# GNU or busybox `timeout` when present; without it the call is unbounded, and the lock below still
# stops later runs from piling up behind it. Stderr goes to $ERR from here, not from the callers, so
# that bash's own "Terminated" line about a killed `timeout` can't replace docker's last line.
bounded() {
  local secs="$1"
  shift
  if command -v timeout >/dev/null 2>&1; then
    timeout "$secs" "$@" 2>"$ERR"
  else
    "$@" 2>"$ERR"
  fi
}

# A failing call's last stderr line goes into the log, so a failure can be read without a shell.
ERR="$(mktemp "${TMPDIR:-/tmp}/ensure-up.XXXXXX")" || exit 1
INFO_OUT=""
LOCK_DIR=""
# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  rm -f "$ERR"
  if [ -n "$INFO_OUT" ]; then rm -f "$INFO_OUT"; fi
  if [ -n "$LOCK_DIR" ]; then rmdir "$LOCK_DIR" 2>/dev/null; fi
  return 0
}
trap cleanup EXIT
last_err() {
  local line
  line="$(grep -v '^[[:space:]]*$' "$ERR" | tail -n 1 | tr -s '[:space:]' ' ' | cut -c1-200)"
  line="${line# }"
  line="${line% }"
  [ -n "$line" ] && printf ' (%s)' "$line"
}

if [ -e "$REPO/.hold-ensure-up" ]; then
  log "skip: hold file $REPO/.hold-ensure-up present"
  exit 0
fi

if [ ! -d "$COMPOSE_DIR" ]; then
  log "error: $COMPOSE_DIR not found; pass the repo root as the first argument"
  exit 1
fi
cd "$COMPOSE_DIR" || exit 1

# One run at a time: a hung `up` must not collect a new copy of itself every 5 minutes.
if command -v flock >/dev/null 2>&1; then
  # Lock the script file itself, opened read-only: no lock file to create in a user-writable place.
  exec 9<"$SELF"
  if ! flock -n 9; then
    log "skip: lock held by another run"
    exit 0
  fi
else
  lock="$REPO/.ensure-up.lock"
  if [ -d "$lock" ] && [ -n "$(find "$lock" -maxdepth 0 -mmin +"$LOCK_STALE_MIN" 2>/dev/null)" ]; then
    rmdir "$lock" 2>/dev/null && log "cleared stale lock older than $LOCK_STALE_MIN min"
  fi
  if ! mkdir "$lock" 2>/dev/null; then
    log "skip: lock held by another run"
    exit 0
  fi
  LOCK_DIR="$lock" # only now is the lock ours to remove on exit
fi

# A scheduler's PATH is often shorter than a shell's and can lack the folder docker is in (#96).
if [ -z "$DOCKER" ]; then
  if command -v docker >/dev/null 2>&1; then
    DOCKER=docker
  elif [ -f "$DOCKER_FALLBACK" ] && [ -x "$DOCKER_FALLBACK" ]; then
    DOCKER="$DOCKER_FALLBACK"
  else
    log "error: docker not found on PATH=$PATH"
    exit 1
  fi
fi

# A file, not $(...): a child docker leaves behind would hold the pipe open past the timeout.
INFO_OUT="$(mktemp "${TMPDIR:-/tmp}/ensure-up.XXXXXX")" || exit 1
info_start=$SECONDS
bounded "$INFO_TIMEOUT" "$DOCKER" info >"$INFO_OUT"
info_exit=$?
info_secs=$((SECONDS - info_start))

# 124 is GNU `timeout`'s exit code; an older busybox one dies of its own SIGTERM, 143. Docker could
# exit with either by itself, so call it a timeout only if `timeout` ran and the limit had passed.
info_timed_out() {
  [ "$info_exit" -eq 124 ] || [ "$info_exit" -eq 143 ] || return 1
  command -v timeout >/dev/null 2>&1 && [ "$info_secs" -ge "$INFO_TIMEOUT" ]
}
# 126 and 127: the command could not be started, so nothing was learned about the daemon.
if [ "$info_exit" -eq 126 ] || [ "$info_exit" -eq 127 ]; then
  log "error: can't run DOCKER=$DOCKER, exit=$info_exit$(last_err)"
  exit 1
fi
if [ "$info_exit" -ne 0 ]; then
  # `docker info` ends with a generic "errors pretty printing info". The reason is the "ERROR:" line
  # before it, on stderr or, from client 20.10, on stdout.
  reason="$(cat "$INFO_OUT" "$ERR" | grep '^ERROR:' | tail -n 1)"
  [ -n "$reason" ] && printf '%s\n' "$reason" >"$ERR"
  why="docker info"
  info_timed_out && why="docker info timed out after ${INFO_TIMEOUT}s,"
  log "skip: daemon not ready: $why exit=$info_exit$(last_err)"
  exit 0
fi

# Same project and files as `up` uses, so "running" means running in this stack, not a name match.
running="$(bounded "$INFO_TIMEOUT" "$DOCKER" compose --profile schedule ps --status running --services)"
ps_exit=$?
if [ "$ps_exit" -ne 0 ]; then
  log "error: compose ps exit=$ps_exit$(last_err); not guessing what is down, nothing started"
  exit 1
fi

missing_in() {
  local s out=""
  for s in $1; do
    printf '%s\n' "$running" | grep -qxF "$s" || out="$out $s"
  done
  printf '%s' "${out# }"
}
core_down="$(missing_in "$CORE")"
sched_down="$(missing_in "$SCHEDULED")"

if [ -z "$core_down" ] && [ -z "$sched_down" ]; then
  exit 0
fi

msg="down: ${core_down}${core_down:+${sched_down:+ }}${sched_down};"
status=0
if [ -n "$core_down" ]; then
  # --no-recreate: start the stopped containers as they are; never recreate a running database.
  # shellcheck disable=SC2086 # word splitting of the service list is intended
  bounded "$UP_TIMEOUT" "$DOCKER" compose up -d --no-build --no-recreate $CORE >/dev/null
  rc=$?
  msg="$msg up core exit=$rc"
  [ "$rc" -ne 0 ] && { status=1; msg="$msg$(last_err)"; }
  msg="$msg;"
fi
# Something is down by now: after a core restart the crawler goes too (with --no-recreate a running
# crawler is left as it is). --no-deps: the core step above owns db and service.
if [ -n "$SCHEDULED" ]; then
  # shellcheck disable=SC2086
  bounded "$UP_TIMEOUT" "$DOCKER" compose --profile schedule up -d --no-build --no-recreate --no-deps $SCHEDULED >/dev/null
  rc=$?
  msg="$msg up crawler exit=$rc"
  [ "$rc" -ne 0 ] && { status=1; msg="$msg$(last_err)"; }
fi
log "$msg"
exit "$status"
