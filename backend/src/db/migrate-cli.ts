/**
 * `npm run migrate -w backend` (built) or `npm run db:migrate -w backend` (local, reads backend/.env).
 * Runs as Railway's pre-deploy command in later stages.
 * Needs DATABASE_URL_MIGRATIONS: a direct (unpooled) connection as the schema owner.
 */
import pg from "pg";
import { safeErrorSummary } from "../log.js";
import { migrate } from "./migrate.js";

const url = process.env.DATABASE_URL_MIGRATIONS;
if (!url) {
  console.error("DATABASE_URL_MIGRATIONS is not set (see backend/.env.example).");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  const { applied, alreadyApplied } = await migrate(client);
  console.log(`Migrations: ${alreadyApplied.length} already applied, ${applied.length} applied now.`);
  for (const name of applied) console.log(`  ✓ ${name}`);
} catch (err) {
  console.error(`✗ ${safeErrorSummary(err)}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
