#!/usr/bin/env node
/**
 * Fails if any git-tracked file looks like it contains a secret, or if a real
 * .env file is tracked. Runs locally (`npm run security`) and in CI, alongside gitleaks.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PATTERNS = [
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

/**
 * Known test-only credentials, each allowed in exactly one file. Only the exact string is
 * ignored; the rest of the line is still scanned. Adding an entry needs review: it must be
 * a throwaway credential for a CI-only service with no real data.
 */
export const ALLOWED_TEST_CREDENTIALS = [
  {
    file: ".github/workflows/ci.yml",
    value: "postgres://postgres:postgres@localhost:5432/postgres", // job-scoped postgres:18 service container
  },
];

const SKIP = [/^package-lock\.json$/, /\.(png|jpe?g|webp|gif|ico|woff2?)$/i, /^scripts\/check-secrets\.mjs$/];

/** Returns "<file>:<line>: possible <kind>" for each suspicious line in one file's text. */
export function scanText(file, text) {
  const allowed = ALLOWED_TEST_CREDENTIALS.filter((a) => a.file === file).map((a) => a.value);
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const scanned = allowed.reduce((l, value) => l.split(value).join(""), line);
    for (const [name, re] of PATTERNS) if (re.test(scanned)) problems.push(`${file}:${i + 1}: possible ${name}`);
  });
  return problems;
}

function main() {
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
    problems.push(...scanText(file, text));
  }

  if (problems.length) {
    console.error("✗ Possible secrets found — remove them and rotate the key:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  console.log(`✓ No secrets found in ${files.length} tracked files.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
