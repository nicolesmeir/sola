/**
 * Sets a temporary password for one student (see password-reset.ts, docs/PASSWORD_RESET.md).
 *
 *   npm run db:reset-password -w backend -- student@example.com   # local: Neon dev (backend/.env)
 *   npm run reset-password -w backend -- student@example.com      # built: inside a Railway backend service
 *
 * Runs as the restricted runtime role, with the same startup guard as the backend.
 * The password is printed once, here only; it isn't logged or stored anywhere else.
 */
import { createAuth } from "./auth.js";
import { loadConfig } from "./config.js";
import { getPool } from "./db/pool.js";
import { assertDifferentUsers, assertRestrictedRole, scrubMigrationCredentials } from "./db/runtime-guard.js";
import { safeErrorSummary } from "./log.js";
import { normalizeEmail, resetPassword } from "./password-reset.js";

const migrationUser = scrubMigrationCredentials();
const email = normalizeEmail(process.argv[2]);
if (!email) {
  console.error("Usage: npm run db:reset-password -w backend -- student@example.com");
  process.exit(1);
}

const db = getPool();
try {
  const config = loadConfig();
  assertDifferentUsers(config.DATABASE_URL, migrationUser);
  await assertRestrictedRole(db);
  const host = new URL(config.DATABASE_URL).hostname;
  const auth = createAuth({ db, secret: config.BETTER_AUTH_SECRET, baseURL: config.BETTER_AUTH_URL });
  const result = await resetPassword(auth, email);

  if (result.status === "not-found") {
    console.error(`No SOLA account uses ${email} (database ${host}). Nothing changed.`);
    process.exitCode = 1;
  } else if (result.status === "no-password-login") {
    console.error(`${email} has no password login (database ${host}). Nothing changed.`);
    process.exitCode = 1;
  } else {
    console.log(`Reset the password for ${email} (database ${host}).`);
    console.log(`Signed out of ${result.sessionsEnded} session(s).`);
    console.log("");
    console.log(`Temporary password: ${result.password}`);
    console.log("");
    console.log("Reply only to the account's own address, and don't keep the password anywhere else.");
  }
} catch (err) {
  console.error(`[reset-password] ${safeErrorSummary(err)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
