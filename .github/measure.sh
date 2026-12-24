#!/usr/bin/env bash
# THROWAWAY (PR 1j): the README's deploy and way back, and the lesson's exercise. Removed before review.
set -uo pipefail
R=$PWD; N=ghcr.io/rubensousadinis/jobs-rag-search
echo "## lesson exercise"
( mkdir /tmp/layers && cd /tmp/layers
echo "not-a-real-secret" > planted.txt
printf 'FROM busybox:1.36\nCOPY planted.txt /planted.txt\nRUN rm /planted.txt\n' > Dockerfile
docker build -q --provenance=false -t layers-demo .
docker run --rm layers-demo ls /planted.txt        # No such file
docker save layers-demo -o image.tar && mkdir out && tar -xf image.tar -C out
find out -type f -exec sh -c 'tar -tf "$1" 2>/dev/null | grep planted' _ {} \; )
echo "## the old version, built from the last commit before 1i"
OLD=076ad1a31f529e3dc091a152f3bb62af881b4ad5
git fetch -q --unshallow origin 2>&1 | tail -1; git fetch -q origin main
W=/tmp/w; git clone -q "$R" $W; cd $W; git checkout -q $OLD
docker build -q -f deploy/self-hosted/Dockerfile -t jobs-rag-search:local . 
cd deploy/self-hosted
printf 'POSTGRES_USER=s\nPOSTGRES_PASSWORD=s\nPOSTGRES_DB=s\nSEARCH_SERVICE_SECRET=0123456789012345678901234567890123456789\nSEARCH_SERVICE_PUBLISH_PORT=18082\n' > .env
export SEARCH_SERVICE_PUBLISH_PORT=18082
docker compose up -d --wait db 2>/dev/null; docker compose run --rm -T service pnpm db:migrate 2>/dev/null | tail -1
docker compose up -d --no-build --wait service 2>/dev/null
docker compose --profile schedule create --no-build crawler 2>/dev/null
state() { docker inspect -f '{{.Name}} {{.Config.Image}} {{.Image}} {{json .Config.Cmd}} {{.State.Status}}' $(docker compose --profile schedule ps -aq service crawler); curl -s http://127.0.0.1:18082/v1/health; echo; }
builds() { docker images --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep jobs-rag-search | sort; }
state
echo "## step 2: keep"
docker inspect -f '{{.Name}} {{.Image}} {{json .Config.Cmd}}' $(docker compose --profile schedule ps -aq service crawler)
docker tag "$(docker inspect -f '{{.Image}}' "$(docker compose ps -aq service)")" jobs-rag-search:before-github
echo "## step 3 with a pull that fails (nothing is published yet)"
SHA=$(git -C $R rev-parse HEAD); IMAGE="$N:$SHA"
docker pull "$IMAGE" && docker image inspect -f 'on the disk: {{.Id}}' "$IMAGE" \
  && git fetch origin && git checkout "$SHA"
echo "exit $?, still at $(git rev-parse HEAD)"
echo "## step 5 anyway, with .env already naming the missing image"
git checkout -q "$SHA"; echo "SEARCH_SERVICE_IMAGE=$IMAGE" >> .env
docker compose config --images service | grep ":$SHA\$" \
  && docker image inspect $(docker compose --profile schedule config --images) >/dev/null && \
docker compose run --rm service pnpm db:migrate \
  && docker compose up -d --no-build service && echo started
echo "exit $?"; builds
echo "## the pull works (stood in for by a local tag)"
docker tag jobs-rag-search:ci "$IMAGE"
docker compose config --images service | grep ":$SHA\$" \
  && docker image inspect $(docker compose --profile schedule config --images) >/dev/null && \
docker compose run --rm -T service pnpm db:migrate 2>/dev/null \
  && docker compose up -d --no-build --wait service 2>/dev/null && echo started
docker compose --profile schedule create --no-build crawler 2>/dev/null
state
echo "## the new compose.yaml's crawler command on the old image"
docker run --rm -e CRAWL_DAILY_MAX_TOKENS= jobs-rag-search:before-github node --import tsx scripts/crawl-daily.ts 2>&1 | grep -E 'Error|not set' | head -3
echo "## back from the first deploy"
docker tag jobs-rag-search:before-github jobs-rag-search:local && git checkout -q "$OLD" \
  && docker compose up -d --no-build --wait service 2>/dev/null && echo started
docker compose --profile schedule create --no-build crawler 2>/dev/null
state
docker compose --profile schedule run --rm -T crawler 2>&1 | grep 'not set'
builds
docker compose --profile schedule down -v 2>/dev/null
exit 0
