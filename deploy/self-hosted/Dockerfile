# The search service's image, which also runs the batch commands next to the corpus database.
# PR 5b; spec §14. GitHub builds it (.github/workflows/image.yml) and the server downloads it, because
# a build there took Docker down (PR 1j). To build it on another machine, from the repository root:
#   docker build -f deploy/self-hosted/Dockerfile -t jobs-rag-search:local .
#
#   default command        the search service (`pnpm service`)
#   pnpm db:migrate        migrations
#   pnpm crawl / pnpm embed / pnpm tenants:sync / pnpm term-stats
#
# Production dependencies only. tsx is one of them (package.json): the scripts are TypeScript.
# Only the folders the commands need are copied: no .env, no fixtures, no docs, no .git. The published
# image is public, so image/contents.mjs checks that. A new COPY also goes in the workflow's `paths:`,
# in APP_TOP_LEVEL (image/contents.mjs) and in Dockerfile.dockerignore.

FROM node:22.11-bookworm-slim

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0

WORKDIR /app

# pnpm at the version package.json pins, fetched once at build time into a folder every user can
# read, so `pnpm crawl` works as the unprivileged user with no network call to fetch pnpm.
COPY package.json pnpm-lock.yaml ./
RUN corepack enable \
 && corepack prepare "$(node -p 'require("./package.json").packageManager')" --activate \
 && chmod -R a+rX /opt/corepack \
 && pnpm install --frozen-lockfile --prod \
 # The web app's packages (next, react, sharp and their native binaries: ~400 of ~500 MB) are
 # production dependencies of the Vercel app, not of the service or the batch commands, which never
 # import them (src/service/image.test.ts fails if a file they run does). Removed from this image
 # only, after the exact lockfile install.
 && rm -rf node_modules/next node_modules/react node_modules/react-dom \
           node_modules/.pnpm/next@* node_modules/.pnpm/@next+* node_modules/.pnpm/react@* \
           node_modules/.pnpm/react-dom@* node_modules/.pnpm/sharp@* node_modules/.pnpm/@img+* \
           node_modules/.pnpm/styled-jsx@* node_modules/.pnpm/caniuse-lite@* node_modules/.pnpm/@babel+* \
 && pnpm store prune

COPY tsconfig.json ./
COPY drizzle ./drizzle
COPY seeds ./seeds
COPY scripts ./scripts
COPY src ./src

# Code and dependencies stay owned by root: the service can read them, not change them.
USER node

EXPOSE 8080
ENV SEARCH_SERVICE_HOST=0.0.0.0 \
    SEARCH_SERVICE_PORT=8080

# node itself, not `pnpm service` or the `tsx` command: Docker's SIGTERM must reach the service. The
# `tsx` command runs the script in a child and kills it if it hasn't reacted about 60 ms after the
# signal, and the requests in flight with it (PR 1i; src/service/stop.test.ts). compose.yaml adds an
# init process, which passes the signal on and reaps children.
CMD ["node", "--import", "tsx", "scripts/service.ts"]
