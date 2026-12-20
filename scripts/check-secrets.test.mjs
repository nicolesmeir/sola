// Tests for the secret scanner's narrow test-credential exception. Run: node --test scripts/
// Fake secrets are assembled at runtime so this file itself contains none.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { ALLOWED_TEST_CREDENTIALS, scanText } from "./check-secrets.mjs";

const CI = ".github/workflows/ci.yml";
const allowedUrl = ALLOWED_TEST_CREDENTIALS[0].value;
const pg = (user, pass, host) => ["postgres", "://", user, ":", pass, "@", host].join("");
const anthropicKey = ["sk", "ant", "api03", "x".repeat(30)].join("-");

test("the CI test database URL is allowed in ci.yml", () => {
  assert.deepEqual(scanText(CI, `TEST_DATABASE_URL: ${allowedUrl}`), []);
});

test("the same credential is flagged in any other file", () => {
  assert.equal(scanText("backend/src/db/pool.ts", `const url = "${allowedUrl}"`).length, 1);
  assert.equal(scanText(".github/workflows/codeql.yml", allowedUrl).length, 1);
});

test("a different password or host in ci.yml is flagged", () => {
  assert.equal(scanText(CI, pg("postgres", "hunter2secret", "localhost:5432/postgres")).length, 1);
  assert.equal(scanText(CI, pg("postgres", "postgres", "db.example.com:5432/postgres")).length, 1);
  assert.equal(scanText(CI, pg("neondb_owner", "postgres", "localhost:5432/postgres")).length, 1);
});

test("a real secret on the same line as the allowed credential is still flagged", () => {
  assert.equal(scanText(CI, `${allowedUrl} ${anthropicKey}`).length, 1);
  assert.equal(scanText(CI, `${allowedUrl} ${pg("u", "realpassword1", "prod.neon.tech/db")}`).length, 1);
});

test("the old per-line marker no longer bypasses scanning", () => {
  const line = `${pg("u", "realpassword1", "h.neon.tech/db")} # check-secrets: allow test-only`;
  assert.equal(scanText("backend/src/x.ts", line).length, 1);
  assert.equal(scanText(CI, line).length, 1);
});

test("ordinary secrets are detected", () => {
  assert.equal(scanText("a.ts", anthropicKey).length, 1);
  assert.deepEqual(scanText("a.ts", "const x = 1;"), []);
});

test("running the script actually scans (it can never pass silently)", () => {
  const run = spawnSync(process.execPath, ["scripts/check-secrets.mjs"], { encoding: "utf8" });
  assert.match(run.stdout + run.stderr, /No secrets found in \d+ tracked files|Possible secrets found/);
});
