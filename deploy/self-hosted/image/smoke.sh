#!/usr/bin/env bash
# Smoke test of the search service's image, through compose.yaml itself: the same commands, read-only
# file system, dropped capabilities and memory limits as the server. PR 1j (#94).
#
#   deploy/self-hosted/image/smoke.sh IMAGE
#
# Throwaway values and an empty database. Nothing leaves the machine: there is no Voyage key, and
# the crawler is started without its required setting, so it stops before it connects to anything.
set -euo pipefail

IMAGE="${1:?usage: smoke.sh IMAGE}"
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$HERE/../../.."
PORT="${SMOKE_PORT:-18080}"
# The clean-up deletes the project's volumes, so the project is this run's own. Never the name in
# compose.yaml: on the server that one is the corpus.
PROJECT="image-smoke-$$"

TMP="$(mktemp -d)"
cat >"$TMP/values" <<EOF
POSTGRES_USER=smoke
POSTGRES_PASSWORD=smoke
POSTGRES_DB=smoke
SEARCH_SERVICE_SECRET=throwaway-value-for-the-smoke-test-only
SEARCH_SERVICE_PUBLISH_PORT=$PORT
SEARCH_SERVICE_IMAGE=$IMAGE
EOF
# For compose, the shell's variables win over --env-file, so it runs with an empty environment plus
# what the docker command itself needs. With --env-file it doesn't read a .env beside compose.yaml.
CLEAN=(env -i "PATH=$PATH" "HOME=$HOME")
for name in DOCKER_HOST DOCKER_CONTEXT DOCKER_CONFIG; do
  if [ -n "${!name:-}" ]; then CLEAN+=("$name=${!name}"); fi
done

dc() { "${CLEAN[@]}" docker compose -p "$PROJECT" --env-file "$TMP/values" -f "$HERE/../compose.yaml" "$@"; }
say() { printf '\n== %s\n' "$*"; }
fail() {
  echo "error: $*" >&2
  exit 1
}
# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  local rc=$?
  if [ "$rc" -ne 0 ]; then dc logs --tail 40 >&2 || true; fi
  dc --profile schedule down -v --timeout 5 >/dev/null 2>&1 || true
  rm -rf "$TMP"
  exit "$rc"
}
trap cleanup EXIT

# Without this, compose would build a missing image, and the test would pass on something else.
docker image inspect "$IMAGE" >/dev/null || fail "no local image $IMAGE"

say "migrate an empty database, twice"
dc up -d --no-build --wait db
dc run --rm -T service pnpm db:migrate
dc run --rm -T service pnpm db:migrate
applied="$(dc exec -T db psql -U smoke -d smoke -Atc 'select count(*) from drizzle.__drizzle_migrations')"
expected="$(find "$REPO/drizzle" -maxdepth 1 -name '*.sql' | wc -l | tr -d ' ')"
[ "$applied" = "$expected" ] || fail "$applied migrations applied, the repo has $expected"
echo "ok: $applied migrations, none applied twice"

say "the service answers /v1/health"
dc up -d --no-build --wait --wait-timeout 90 service
container="$(dc ps -q service)"
[ "$(docker inspect -f '{{.Image}}' "$container")" = "$(docker image inspect -f '{{.Id}}' "$IMAGE")" ] || fail "the service runs another image"
docker inspect -f 'read_only={{.HostConfig.ReadonlyRootfs}} cap_drop={{.HostConfig.CapDrop}} user={{.Config.User}} cmd={{.Config.Cmd}}' "$container"
health="$(curl -fsS --max-time 10 "http://127.0.0.1:$PORT/v1/health")"
echo "$health"
[ "$(jq -r .database <<<"$health")" = ok ] || fail "health does not say the database is ok"

say "the batch command that embeds starts (dry run: no request, no tokens)"
dc run --rm -T service pnpm embed --dry-run

say "the crawler's own command loads its imports, then stops at the missing setting"
rc=0
out="$(dc run --rm -T crawler 2>&1)" || rc=$?
echo "$out"
echo "exit code $rc"
[ "$rc" -eq 1 ] || fail "expected exit code 1"
# main() checks the setting after every import has loaded; a missing package fails before, with
# ERR_MODULE_NOT_FOUND and the same exit code. So the message is what proves it.
grep -q '^CRAWL_DAILY_MAX_TOKENS is not set' <<<"$out" || fail "the crawler did not get as far as its settings"

say "SIGTERM stops the service cleanly"
dc stop service # SIGTERM, then SIGKILL after 10 s
code="$(docker inspect -f '{{.State.ExitCode}}' "$container")"
dc logs --no-log-prefix service | grep SIGTERM || fail "the service never logged the signal"
echo "exit code $code"
[ "$code" = 0 ] || fail "expected exit code 0 (137 is SIGKILL, 143 an unhandled SIGTERM)"

say "smoke test passed"
