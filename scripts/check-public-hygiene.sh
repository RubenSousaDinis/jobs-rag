#!/usr/bin/env bash
# Fails when a tracked text file names details of the self-hosted server or a personal e-mail
# address. PR 13b (#199).
#
# The public repo is built from this one's tree (decision of 2026-12-20, #201), so whatever is at
# HEAD is published. The patterns are generic on purpose: this file is published too, so it names
# no vendor, host or path of the real server. What fails:
#   - the word NAS (case-sensitive: "nas" is a Portuguese word in the synthetic fixtures). Write
#     "self-hosted server" or "the server".
#   - /volume<N> paths.
#   - private IPv4 addresses (10/8, 172.16/12, 192.168/16).
#   - e-mail addresses, except reserved or obviously fake domains (anything with "example" in it,
#     .invalid, .test, .tld, .localhost), GitHub noreply, and the two glued addresses the CV
#     redaction tests need (x.pt, y.pt).
#   - "reapply" or "apply to Ashby" (case-insensitive): the project is a learning resource and a
#     tool for anyone job-hunting, not part of the owner's own applications (CEO directive #217).
# Binary files are skipped (git grep -I). pnpm-lock.yaml is skipped: its base64 hashes can contain
# any short word between "+" and "/".
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

# The guard and its test name the patterns they look for.
paths=(. ':!pnpm-lock.yaml' ':!scripts/check-public-hygiene.sh' ':!scripts/check-public-hygiene.test.ts')
# Test data that needs a private IP or a fake address (IP parsing, the CV redaction) carries this
# on the same line. It only quiets those two checks, never the server ones.
unless_marked=(--and --not -e 'public-hygiene: allow')
failed=0

# Prints what a check found under a heading, and remembers the failure.
flag() {
  local heading="$1" found="$2"
  if [[ -n "$found" ]]; then
    echo "error: $heading" >&2
    echo "$found" >&2
    failed=1
  fi
}

# git grep exits 1 when nothing matches; that is the good case, so `|| true`.
flag 'the word NAS (write "self-hosted server" or "the server"):' \
  "$(git grep -nIw -e NAS -- "${paths[@]}" || true)"

flag 'a /volume<N> path (a self-hosted server path):' \
  "$(git grep -nIE -e '/volume[0-9]' -- "${paths[@]}" || true)"

octet='(25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])'
private_ip="(^|[^0-9.])(10\\.$octet\\.$octet\\.$octet|172\\.(1[6-9]|2[0-9]|3[01])\\.$octet\\.$octet|192\\.168\\.$octet\\.$octet)([^0-9.]|\$)"
flag 'a private IPv4 address:' \
  "$(git grep -nIE -e "$private_ip" "${unless_marked[@]}" -- "${paths[@]}" || true)"

# -o prints file:line:address, one per address, so one allowed address can't hide another.
email='[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'
allowed='@([^:]*example[^:]*|[^:]*\.(invalid|test|tld|localhost)|([^:]*\.)?noreply\.github\.com|[xy]\.pt)$'
flag 'an e-mail address (use one at example.com, or a GitHub noreply one):' \
  "$( (git grep -nIoE -e "$email" "${unless_marked[@]}" -- "${paths[@]}" || true) | (grep -vE "$allowed" || true))"

flag 'a line about the owner applying to jobs (the goal is learning and being useful to others, #217):' \
  "$(git grep -nIiE -e 're-?apply|appl(y|ies|ying) to ashby' -- "${paths[@]}" || true)"

if [[ "$failed" -ne 0 ]]; then
  echo "The public repo is built from this tree (#199, #201): remove these before merging." >&2
  exit 1
fi
echo "ok: no self-hosted server details or personal e-mail addresses in tracked files"
