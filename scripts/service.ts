// `pnpm service`: the search service (PR 5b; spec §14). Settings and behaviour: src/service/main.ts.
//
//   SEARCH_SERVICE_SECRET=$(openssl rand -hex 32) pnpm service
//
// Refuses to start (exit code 1) without a secret of 32+ characters. Never prints a secret.

import { SearchConfigError } from "../src/lib/search/config";
import { installProcessPolicy, stampedLog, startService } from "../src/service/main";
import { errorKind } from "../src/service/server";

const log = stampedLog();
const logError = stampedLog((line) => console.error(line));

try {
  const service = await startService(process.env, { log });
  installProcessPolicy(process, { log, stop: service.stop, exit: (code) => process.exit(code) });
  log(`search service listening on port ${service.port}; query embedder: ${service.embedder}`);
} catch (err) {
  logError(err instanceof SearchConfigError ? `search service refused to start: ${err.message}` : `search service failed to start: ${errorKind(err)}`);
  process.exit(1);
}
