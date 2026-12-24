#!/usr/bin/env bash
# THROWAWAY (PR 1j): what compose does with an image that isn't on the disk. Removed before review.
set -uo pipefail
v=$(mktemp); printf 'POSTGRES_USER=s\nPOSTGRES_PASSWORD=s\nPOSTGRES_DB=s\nSEARCH_SERVICE_SECRET=s\nSEARCH_SERVICE_PUBLISH_PORT=18081\nSEARCH_SERVICE_IMAGE=ghcr.io/rubensousadinis/jobs-rag-search:nope\n' >$v
dc() { docker compose -p throwaway --env-file $v -f deploy/self-hosted/compose.yaml "$@"; }
echo "## images"; dc --profile schedule config --images
echo "## up --no-build"; dc up -d --no-build --no-deps service 2>&1 | tail -5; echo "exit ${PIPESTATUS[0]}"
echo "## run"; dc run --rm --no-deps -T service node -v 2>&1 | grep -vE '#[0-9]+ [0-9.]+ ' | tail -12; echo "exit ${PIPESTATUS[0]}"
docker images | grep jobs-rag-search
dc down -v
exit 0
