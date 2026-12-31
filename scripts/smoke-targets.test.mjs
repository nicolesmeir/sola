// Unit tests for which sites the Smoke checks workflow checks. Run: node --test scripts/
import assert from "node:assert/strict";
import { test } from "node:test";
import { SITES, smokeTargets } from "./smoke-targets.mjs";

const dev = { name: "dev", url: SITES.dev };
const production = { name: "production", url: SITES.production };

test("the two sites are SOLA's official https addresses", () => {
  assert.equal(SITES.dev, "https://frontend-dev-34b96cab.up.railway.app");
  assert.equal(SITES.production, "https://sola-outfits.up.railway.app");
});

test("a successful deploy checks the environment that was deployed", () => {
  assert.deepEqual(smokeTargets({ event: "deployment_status", deployEnvironment: "sola / dev", deployState: "success" }), [dev]);
  assert.deepEqual(
    smokeTargets({ event: "deployment_status", deployEnvironment: "sola / production", deployState: "success" }),
    [production],
  );
});

test("failed or in-progress deploys, and other Railway projects, check nothing", () => {
  for (const deployState of ["failure", "error", "in_progress", "queued", undefined]) {
    assert.deepEqual(smokeTargets({ event: "deployment_status", deployEnvironment: "sola / production", deployState }), []);
  }
  for (const deployEnvironment of ["exciting-mercy / production", "sola / staging", "production", "", undefined]) {
    assert.deepEqual(smokeTargets({ event: "deployment_status", deployEnvironment, deployState: "success" }), []);
  }
});

test("the daily run and pull requests check both sites, dev first as before", () => {
  assert.deepEqual(smokeTargets({ event: "schedule" }), [dev, production]);
  assert.deepEqual(smokeTargets({ event: "pull_request" }), [dev, production]);
});

test("a manual run checks the chosen site, both by default", () => {
  assert.deepEqual(smokeTargets({ event: "workflow_dispatch", target: "dev" }), [dev]);
  assert.deepEqual(smokeTargets({ event: "workflow_dispatch", target: "production" }), [production]);
  assert.deepEqual(smokeTargets({ event: "workflow_dispatch", target: "both" }), [dev, production]);
  assert.deepEqual(smokeTargets({ event: "workflow_dispatch" }), [dev, production]);
});

test("a manual run with a URL checks only that URL (smoke.mjs still refuses anything but https)", () => {
  assert.deepEqual(smokeTargets({ event: "workflow_dispatch", target: "production", url: " https://example.test " }), [
    { name: "custom URL", url: "https://example.test" },
  ]);
  assert.deepEqual(smokeTargets({ event: "workflow_dispatch", target: "dev", url: "   " }), [dev]);
});

test("any other event checks nothing", () => {
  for (const event of ["push", "release", "", undefined]) assert.deepEqual(smokeTargets({ event }), []);
});
