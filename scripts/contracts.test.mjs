// Contract tests: values the frontend and backend must agree on. Run: node --test scripts/contracts.test.mjs
// Imports TypeScript directly (Node strips the types), so it checks the real source files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { QUESTIONS } from "../frontend/src/lib/style/questions.ts";
import { ONBOARDING_ORDER as FRONTEND_ORDER } from "../frontend/src/lib/types.ts";
import { SESSION_COOKIE_NAMES } from "../frontend/src/lib/auth/cookies.ts";
import { QUESTION_OPTIONS, SINGLE_CHOICE_QUESTIONS } from "../backend/src/domain/questionnaire.ts";
import { ONBOARDING_ORDER as BACKEND_ORDER } from "../backend/src/domain/onboarding.ts";
import { CLIENT_IP_HEADER } from "../backend/src/http.ts";
import { CATEGORIES as FRONTEND_CATEGORIES } from "../frontend/src/lib/types.ts";
import { COLORS as BACKEND_COLORS, CATEGORIES as BACKEND_CATEGORIES } from "../backend/src/domain/wardrobe.ts";
import { DUPLICATE_PHOTO as FRONTEND_DUPLICATE, photoSha256 as frontendSha256 } from "../frontend/src/lib/wardrobe/photo-hash.ts";
import { DUPLICATE_PHOTO as BACKEND_DUPLICATE, photoSha256 as backendSha256 } from "../backend/src/domain/photo-hash.ts";

test("questionnaire: the backend accepts exactly the options the frontend shows", () => {
  const frontend = Object.fromEntries(QUESTIONS.map((q) => [q.id, q.options.map((o) => o.id)]));
  assert.deepEqual(frontend, QUESTION_OPTIONS);
});

test("questionnaire: single-choice questions are the same on both sides", () => {
  const frontend = QUESTIONS.filter((q) => !q.multiple).map((q) => q.id);
  assert.deepEqual(frontend, [...SINGLE_CHOICE_QUESTIONS]);
});

test("onboarding order is the same on both sides", () => {
  assert.deepEqual([...FRONTEND_ORDER], [...BACKEND_ORDER]);
});

test("the frontend forwards the client IP in the header the backend reads", () => {
  const src = readFileSync(new URL("../frontend/src/lib/api/backend.ts", import.meta.url), "utf8");
  assert.match(src, new RegExp(`CLIENT_IP_HEADER = "${CLIENT_IP_HEADER}"`));
});

test("the frontend's session cookie names match the backend's cookie prefix", () => {
  const src = readFileSync(new URL("../backend/src/auth.ts", import.meta.url), "utf8");
  const prefix = src.match(/cookiePrefix: "([^"]+)"/)?.[1];
  assert.deepEqual([...SESSION_COOKIE_NAMES], [`${prefix}.session_token`, `__Secure-${prefix}.session_token`]);
});

test("wardrobe: types and colors are the same on both sides", () => {
  assert.deepEqual([...FRONTEND_CATEGORIES], [...BACKEND_CATEGORIES]);
  const src = readFileSync(new URL("../frontend/src/lib/wardrobe/options.ts", import.meta.url), "utf8");
  const block = src.slice(src.indexOf("COLOR_SWATCHES = {"), src.indexOf("} as const;"));
  const frontendColors = [...block.matchAll(/^\s+([a-z]+):/gm)].map((m) => m[1]);
  assert.deepEqual(frontendColors, [...BACKEND_COLORS]);
});

test("wardrobe: duplicate photos have the same code and the same SHA-256 on both sides", async () => {
  assert.equal(FRONTEND_DUPLICATE, BACKEND_DUPLICATE);
  const bytes = new Uint8Array(Array.from({ length: 4096 }, (_, i) => (i * 31 + 7) % 256));
  assert.equal(await frontendSha256(new Blob([bytes])), backendSha256(bytes));
});
