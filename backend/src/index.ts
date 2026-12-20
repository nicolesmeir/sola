import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { loadConfig } from "./config.js";
import { getPool } from "./db/pool.js";

const config = loadConfig();
const db = getPool();
const auth = createAuth({ db, secret: config.BETTER_AUTH_SECRET, baseURL: config.BETTER_AUTH_URL });
const app = createApp({ auth, db, trustedOrigin: new URL(config.BETTER_AUTH_URL).origin });

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`SOLA backend listening on http://localhost:${info.port}`);
});
