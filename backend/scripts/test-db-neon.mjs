#!/usr/bin/env node
/**
 * Runs the database tests against a temporary Neon branch:
 *   1. create branch `test-<timestamp>` from `dev` (never from `production`), set to expire in 2 hours
 *   2. run `npm run test:db` with TEST_DATABASE_URL pointing at it
 *   3. delete the branch, even if the tests fail
 *
 * Needs the Neon CLI (logged in) and NEON_PROJECT_ID in backend/.env.
 * Connection strings are passed via the environment only and never printed.
 */
import { execFileSync, spawnSync } from "node:child_process";

const project = process.env.NEON_PROJECT_ID;
if (!project) {
  console.error("NEON_PROJECT_ID is not set (see backend/.env.example).");
  process.exit(1);
}

const branch = `test-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}`;
const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
const neon = (...args) =>
  execFileSync("neon", [...args, "--project-id", project], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

console.log(`Creating temporary Neon branch ${branch} from dev (expires ${expiresAt})…`);
neon("branches", "create", "--name", branch, "--parent", "dev", "--expires-at", expiresAt, "--no-secrets");

let status = 1;
try {
  const url = neon("connection-string", branch, "--role-name", "neondb_owner", "--database-name", "neondb")
    .trim()
    .replace("sslmode=require", "sslmode=verify-full");
  // Extra arguments go to Vitest, e.g. one file or `-t "test name"`.
  const run = spawnSync("npm", ["run", "test:db", "--", ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, TEST_DATABASE_URL: url },
  });
  status = run.status ?? 1;
} finally {
  console.log(`Deleting temporary branch ${branch}…`);
  neon("branches", "delete", branch);
}
process.exit(status);
