#!/usr/bin/env node
/**
 * Decides which deployed SOLA sites the Smoke checks workflow checks (.github/workflows/smoke.yml).
 * Prints `targets=<json>` and `any=<true|false>` for $GITHUB_OUTPUT.
 *
 * - after a successful Railway deploy: the environment that was deployed (dev or production)
 * - daily schedule and pull requests that change the checks: both sites
 * - manual run: the site chosen (both by default), or any https URL typed in
 *
 * The checks themselves (scripts/smoke.mjs) are read-only: no accounts, no uploads, no AI calls.
 */
import { pathToFileURL } from "node:url";

export const SITES = {
  dev: "https://frontend-dev-34b96cab.up.railway.app",
  production: "https://sola-outfits.up.railway.app",
};

/** Railway reports deploys to GitHub as "<project> / <environment>". */
export const RAILWAY_ENVIRONMENTS = { "sola / dev": "dev", "sola / production": "production" };

const site = (name) => ({ name, url: SITES[name] });
const both = () => [site("dev"), site("production")];

/** Returns the list of { name, url } to check. Unknown or failed deploys give an empty list. */
export function smokeTargets({ event, deployEnvironment, deployState, target, url } = {}) {
  switch (event) {
    case "deployment_status": {
      const name = RAILWAY_ENVIRONMENTS[deployEnvironment ?? ""];
      return deployState === "success" && name ? [site(name)] : [];
    }
    case "schedule":
    case "pull_request":
      return both();
    case "workflow_dispatch": {
      const custom = (url ?? "").trim();
      if (custom) return [{ name: "custom URL", url: custom }];
      if (target === "dev" || target === "production") return [site(target)];
      return both();
    }
    default:
      return [];
  }
}

function main() {
  const targets = smokeTargets({
    event: process.env.EVENT,
    deployEnvironment: process.env.DEPLOY_ENVIRONMENT,
    deployState: process.env.DEPLOY_STATE,
    target: process.env.INPUT_TARGET,
    url: process.env.INPUT_URL,
  });
  console.log(`targets=${JSON.stringify(targets)}`);
  console.log(`any=${targets.length > 0}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
