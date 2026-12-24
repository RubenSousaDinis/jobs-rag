#!/usr/bin/env bash
# THROWAWAY (PR 1j measurements): removed before review.
set -uo pipefail
L=jobs-rag-search:ci
echo "## docker"; docker version -f '{{.Server.Version}}'; docker info -f '{{.Driver}} {{json .DriverStatus}} cgroup={{.CgroupVersion}}' 2>/dev/null
echo "## registry answer for a package that does not exist, with the workflow token (read only)"
echo "$GITHUB_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin 2>&1 | tail -1
docker buildx imagetools inspect --format '{{.Manifest.Digest}}' "ghcr.io/rubensousadinis/jobs-rag-search:$GITHUB_SHA"; echo "exit $?"
docker logout ghcr.io
echo "## planted"
d=$(mktemp -d); mkdir -p $d/p/src/test-fixtures $d/p/docs $d/p/.git
echo planted >$d/p/.env; echo planted >$d/p/docs/x.md; echo planted >$d/p/src/test-fixtures/cv.txt; echo planted >$d/p/.git/config; echo planted >$d/p/package.json; echo planted >$d/p/src/untracked.ts
printf 'FROM %s\nUSER root\nCOPY p/ /app/\nRUN rm /app/.env\nLABEL build_token=planted-value\nENV VOYAGE_API_KEY=planted-value\n' $L >$d/Dockerfile
docker build -q --provenance=false -t planted:x $d; docker run --rm planted:x ls -la /app/.env
docker save planted:x -o $d/x.tar; node deploy/self-hosted/image/contents.mjs $d/x.tar | grep -c . ; echo "exit ${PIPESTATUS[0]}"
docker image rm -f planted:x >/dev/null; rm -rf $d
echo "## history"; docker history --format '{{.Size}}\t{{.CreatedBy}}' $L | cut -c1-110
echo "## round trip"; docker image inspect -f '{{.Id}}' $L; docker image rm -f $L >/dev/null; docker load -i $RUNNER_TEMP/image.tar; docker image inspect -f '{{.Id}}' $L
dev=$(findmnt -no SOURCE -T /var/lib/docker | sed 's#.*/##'); echo "device $dev"
w() { sync; sleep 2; sync; awk -v d="$dev" '$3==d{print $8, $10}' /proc/diskstats; }
m() { local n=$1 a b; shift; a=($(w)); local t=$SECONDS; "$@" >/tmp/m.log 2>&1 || tail -5 /tmp/m.log; b=($(w)); echo "WRITES $n: $(( (b[1]-a[1])*512/1000000 )) MB, $(( b[0]-a[0] )) write requests, $((SECONDS-t)) s"; }
docker image prune -af >/dev/null; docker builder prune -af >/dev/null; docker image rm -f $(docker images -q) >/dev/null 2>&1
m idle sleep 30
m "pull node base" docker pull node:22.11-bookworm-slim
m "pull pgvector" docker pull pgvector/pgvector:0.8.7-pg17
for i in node:22.11-bookworm-slim pgvector/pgvector:0.8.7-pg17; do docker image inspect -f '{{.Size}}' $i; docker manifest inspect -v $i | jq '[.. | objects | select(.Descriptor?.platform?.architecture=="amd64")][0] | [.. | .layers? // empty | .[] .size] | add'; done
m "full build, base present" docker build --no-cache --provenance=false -f deploy/self-hosted/Dockerfile -t again:1 .
docker image rm -f again:1 >/dev/null; docker builder prune -af >/dev/null
m "load our image, base present" docker load -i $RUNNER_TEMP/image.tar
exit 0
