#!/usr/bin/env node
// Deploy-stage guard (v1.5.8): the Pages artifact must contain every
// public page. whats-new.html + analytics-opt-out.html were missing
// from deploy.yml's stage list, so both 404ed live while the repo
// (and every local check) looked fine. Run in the publish gate
// (test-all) and CI; fails closed naming the missing page(s).
// Note: .github/workflows/ is pasted by Kevin via the GitHub UI
// (agent has no workflow scope), so this reads the local copy that
// he pastes — if it fails, the paste is stale.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REQUIRED_PAGES = [
  "index.html",
  "whats-new.html",
  "analytics-opt-out.html",
  "coventry-relegation-odds.html",
  "will-coventry-stay-up.html",
  "premier-league-relegation-predictor.html",
  "data.json",
  "robots.txt",
  "sitemap.xml",
  "site.webmanifest",
];

export function missingFromStage(deployYml) {
  const stage = deployYml.split("Stage site")[1] ?? "";
  return REQUIRED_PAGES.filter((p) => !stage.includes(p));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const yml = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8");
  const missing = missingFromStage(yml);
  if (missing.length) {
    console.error(`FAIL: deploy stage list missing ${missing.join(", ")} — those pages would 404 live.`);
    process.exit(1);
  }
  console.log(`Deploy stage list OK (${REQUIRED_PAGES.length} required files).`);
}
