#!/usr/bin/env node
/**
 * Fails if any git-tracked file looks like it contains a secret, or if a real
 * .env file is tracked. Runs locally (`npm run security`) and in CI, alongside gitleaks.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PATTERNS = [
  ["Anthropic API key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{16,}/],
  ["JWT (e.g. Supabase service role key)", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["Postgres URL with password", /postgres(?:ql)?:\/\/[^\s:/@]+:[^\s@]{6,}@[^\s/]+/],
  ["Neon API key", /napi_[A-Za-z0-9]{40,}/],
  ["Railway token", /RAILWAY_(?:API_)?TOKEN\s*=\s*['"]?[0-9a-f-]{30,}/i],
  ["AWS / S3 access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["Private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
];

// Marker that skips one line: "check-secrets: allow test-only" (for throwaway CI credentials only).
const SKIP = [/^package-lock\.json$/, /\.(png|jpe?g|webp|gif|ico|woff2?)$/i, /^scripts\/check-secrets\.mjs$/];

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const problems = [];

for (const file of files) {
  const base = file.split("/").pop();
  if (/^\.env(\..+)?$/.test(base) && base !== ".env.example") {
    problems.push(`${file}: real .env file is tracked by git`);
    continue;
  }
  if (SKIP.some((re) => re.test(file))) continue;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue; // deleted in the working tree
  }
  text.split("\n").forEach((line, i) => {
    // A deliberate test-only credential can be marked on its own line. Reviewers should check every use.
    if (line.includes("check-secrets: allow test-only")) return;
    for (const [name, re] of PATTERNS) if (re.test(line)) problems.push(`${file}:${i + 1}: possible ${name}`);
  });
}

if (problems.length) {
  console.error("✗ Possible secrets found — remove them and rotate the key:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(`✓ No secrets found in ${files.length} tracked files.`);
