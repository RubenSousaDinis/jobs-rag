#!/usr/bin/env bash
# Publishes a tested image as REPO:<commit> and points REPO:main at the newest published commit.
# PR 1j (#94). Only .github/workflows/image.yml runs it, on main, after the smoke test.
#
#   deploy/self-hosted/image/publish.sh LOCAL_IMAGE REPO COMMIT
#
# Safe to run again, and in any order:
#   - A commit that is already published keeps its image. A rebuild is never the same bytes (the
#     base image's tag moves), and a server or a way back may point at that commit.
#   - `main` only moves forward: to a descendant of the commit it is on.
# The workflow runs one of these at a time; two at once could both read `main` before either moves it.
# Needs the full git history of main.
set -euo pipefail

LOCAL="${1:?usage: publish.sh LOCAL_IMAGE REPO COMMIT}"
REPO="${2:?usage: publish.sh LOCAL_IMAGE REPO COMMIT}"
COMMIT="${3:?usage: publish.sh LOCAL_IMAGE REPO COMMIT}"
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || { echo "error: $COMMIT is not a full commit SHA" >&2; exit 1; }

ERR="$(mktemp)"
trap 'rm -f "$ERR"' EXIT

# Prints what the registry says about a tag, or nothing when the tag doesn't exist. Only buildx's exact
# line for this very tag means that. Any other failure stops the run, a "not found" about something
# else included (one of the image's blobs, say): read as "not published yet", it would replace a
# published image or move `main` back.
inspect() {
  if docker buildx imagetools inspect --format "$2" "$1" 2>"$ERR"; then return 0; fi
  if grep -qxF "ERROR: $1: not found" "$ERR"; then return 0; fi
  echo "error: could not read $1: $(tail -n 1 "$ERR")" >&2
  return 1
}
digest() { inspect "$1" '{{.Manifest.Digest}}'; }

published="$(digest "$REPO:$COMMIT")"
if [ -n "$published" ]; then
  echo "$REPO:$COMMIT is already published ($published): leaving it as it is"
else
  docker tag "$LOCAL" "$REPO:$COMMIT"
  docker push "$REPO:$COMMIT"
  published="$(digest "$REPO:$COMMIT")"
  [ -n "$published" ] || { echo "error: $REPO:$COMMIT is not there after the push" >&2; exit 1; }
  echo "published $REPO:$COMMIT ($published)"
fi

image="$(inspect "$REPO:main" '{{json .Image}}')"
if [ -n "$image" ]; then
  current="$(jq -r '.config.Labels["org.opencontainers.image.revision"] // ""' <<<"$image")"
  if [ "$current" != "$COMMIT" ]; then
    if git merge-base --is-ancestor "$COMMIT" "$current"; then
      echo "main is on $current, which is newer: leaving it"
      exit 0
    fi
    git merge-base --is-ancestor "$current" "$COMMIT" || {
      echo "error: main is on '$current', which is not in the history of $COMMIT: not moving it" >&2
      exit 1
    }
  fi
fi
# In the registry, from the published image, so both names are one image even when the build above
# was not pushed. Without --prefer-index=false the tag would get a wrapper with its own digest.
docker buildx imagetools create --prefer-index=false -t "$REPO:main" "$REPO:$COMMIT"
[ "$(digest "$REPO:main")" = "$published" ] || { echo "error: main is not $published after the move" >&2; exit 1; }
echo "main is $COMMIT"
