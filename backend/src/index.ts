import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { loadConfig } from "./config.js";
import { getPool } from "./db/pool.js";
import { assertDifferentUsers, assertRestrictedRole, scrubMigrationCredentials } from "./db/runtime-guard.js";

// Owner credentials are for migrations only: drop them before anything else can read them.
const migrationUser = scrubMigrationCredentials();

const config = loadConfig();
assertDifferentUsers(config.DATABASE_URL, migrationUser);

const db = getPool();
await assertRestrictedRole(db);

const auth = createAuth({ db, secret: config.BETTER_AUTH_SECRET, baseURL: config.BETTER_AUTH_URL });
const app = createApp({ auth, db, trustedOrigin: new URL(config.BETTER_AUTH_URL).origin });

// "::" accepts IPv4 and IPv6, so Railway's private network (backend.railway.internal) can reach it.
serve({ fetch: app.fetch, port: config.PORT, hostname: "::" }, (info) => {
  console.log(`SOLA backend listening on port ${info.port}`);
});
