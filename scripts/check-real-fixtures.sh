#!/usr/bin/env bash
# Fails when any file under fixtures/real/ is tracked by git. PR 1; spec §20.6.
#
# fixtures/real/ holds real Ashby responses used while developing. They are employers' text, not
# ours to publish, and the repository goes public at launch with its full history. The folder is
# git-ignored, but `git add -f` gets past that; this check does not.
set -euo pipefail

tracked="$(git ls-files -- fixtures/real)"
if [[ -n "$tracked" ]]; then
  echo "error: files under fixtures/real/ are tracked by git (real job ads must never be committed):" >&2
  echo "$tracked" >&2
  echo "Remove them with: git rm --cached -r fixtures/real" >&2
  exit 1
fi
echo "ok: nothing tracked under fixtures/real/"
