# The search service's image, which also runs the batch commands next to the corpus database.
# PR 5b; spec §14. Build from the repository root (compose.yaml does):
#   docker build -f deploy/self-hosted/Dockerfile -t jobs-rag-search .
#
#   default command        the search service (`pnpm service`)
#   pnpm db:migrate        migrations
#   pnpm crawl / pnpm embed / pnpm tenants:sync / pnpm term-stats
#
# Production dependencies only, plus tsx (the scripts are TypeScript, run as the developer runs them).
# Only the folders the commands need are copied: no .env, no fixtures, no docs, no .git.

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
 # tsx at the exact version package.json pins for development: one pin, read here.
 && npm install --global "tsx@$(node -p 'require("./package.json").devDependencies.tsx')" \
 && npm cache clean --force \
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

# tsx directly, not `pnpm service`: one less process between Docker's SIGTERM and the service's
# graceful stop. compose.yaml adds an init process to reap children.
CMD ["tsx", "scripts/service.ts"]
