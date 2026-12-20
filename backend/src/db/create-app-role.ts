/**
 * Creates (or rotates the password of) the restricted runtime role `sola_app` on the
 * database in DATABASE_URL_MIGRATIONS, applies its grants, checks that it can log in
 * through the pooled endpoint, and writes its pooled connection string to the env file
 * as DATABASE_URL.
 *
 *   npm run db:create-app-role -w backend                 # updates backend/.env
 *   npm run db:create-app-role -w backend -- --env-file x  # another file
 *
 * The role is created with SQL (not the Neon console/API). Neon gives console/API roles
 * neon_superuser membership, which a least-privilege runtime role must not have.
 * The password is never printed.
 */
import { randomBytes } from "node:crypto";
import { chmod, readFile, writeFile } from "node:fs/promises";
import pg from "pg";
import { GRANTS_FILE } from "./migrate.js";

const ROLE = "sola_app";
const envFileArg = process.argv.indexOf("--env-file");
const envFile = envFileArg > -1 ? process.argv[envFileArg + 1] : ".env";

const ownerUrl = process.env.DATABASE_URL_MIGRATIONS;
if (!ownerUrl) {
  console.error("DATABASE_URL_MIGRATIONS is not set (see backend/.env.example).");
  process.exit(1);
}

/** Neon's pooled host is the direct host with "-pooler" after the endpoint id. */
function pooledUrl(direct: string, password: string) {
  const u = new URL(direct);
  const [endpoint, ...rest] = u.hostname.split(".");
  if (u.hostname.includes(".neon.tech") && !endpoint.endsWith("-pooler")) {
    u.hostname = [`${endpoint}-pooler`, ...rest].join(".");
  }
  u.username = ROLE;
  u.password = password;
  return u.toString();
}

const password = randomBytes(24).toString("base64url");
const owner = new pg.Client({ connectionString: ownerUrl });
await owner.connect();
try {
  const { rowCount } = await owner.query("select 1 from pg_roles where rolname = $1", [ROLE]);
  const verb = rowCount ? "alter" : "create";
  const { rows } = await owner.query<{ sql: string }>(
    `select format('${verb} role %I with login nosuperuser nocreatedb nocreaterole noinherit password %L', $1::text, $2::text) as sql`,
    [ROLE, password],
  );
  await owner.query(rows[0].sql);
  await owner.query("select set_config('sola.app_role', $1, false)", [ROLE]);
  await owner.query(await readFile(GRANTS_FILE, "utf8"));
  console.log(`${verb === "create" ? "Created" : "Rotated password for"} role ${ROLE}; grants applied.`);
} finally {
  await owner.end();
}

const appUrl = pooledUrl(ownerUrl, password);
const app = new pg.Client({ connectionString: appUrl });
await app.connect();
const { rows } = await app.query<{ who: string }>("select current_user as who");
await app.end();
console.log(`Verified login as ${rows[0].who} through the pooled endpoint.`);

let env = "";
try {
  env = await readFile(envFile, "utf8");
} catch {
  // new file
}
const line = `DATABASE_URL=${appUrl}`;
env = /^DATABASE_URL=.*$/m.test(env) ? env.replace(/^DATABASE_URL=.*$/m, line) : `${env.trimEnd()}\n${line}\n`;
await writeFile(envFile, env, { mode: 0o600 });
await chmod(envFile, 0o600); // `mode` only applies to new files
console.log(`Wrote DATABASE_URL for ${ROLE} to ${envFile}.`);
