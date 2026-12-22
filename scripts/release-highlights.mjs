#!/usr/bin/env node
// Release highlights pack for social/forum posts.
//   node scripts/release-highlights.mjs "Fixture filter fix" "highlight one" "highlight two" ...
// Creates ~/workspace/sky-blue-survival-releases/<date>-<slug>/ with
// highlights.md (paste-ready X/Reddit/forum drafts) plus PC + mobile
// screenshots copied from visual-check-output/ (run visual check first).
// Then: add the same highlights to CHANGELOG.md and publish as usual.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [title, ...highlights] = process.argv.slice(2);
if (!title || !highlights.length) {
  console.error('Usage: node scripts/release-highlights.mjs "Title" "highlight" ["highlight" ...]');
  process.exit(2);
}
const date = new Date().toISOString().slice(0, 10);
const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
const dir = join(homedir(), "workspace", "sky-blue-survival-releases", `${date}-${slug}`);
mkdirSync(dir, { recursive: true });
const shots = [];
for (const [src, dest] of [["pc-1440-top.png", "pc.png"], ["mobile-390-top.png", "mobile.png"],
                           ["pc-1440-fixtures.png", "pc-fixtures.png"], ["mobile-390-fixtures.png", "mobile-fixtures.png"]]) {
  const from = join(root, "visual-check-output", src);
  if (existsSync(from)) { copyFileSync(from, join(dir, dest)); shots.push(dest); }
}
const bullets = highlights.map((h) => `- ${h}`).join("\n");
const xPost = `Sky Blue Survival update: ${title}\n${highlights.map((h) => `• ${h}`).join("\n")}\nskybluesurvival.co.uk/?utm_source=x&utm_medium=social #PUSB`;
writeFileSync(join(dir, "highlights.md"), `# ${title} — ${date}

## Highlights
${bullets}

## X post (paste-ready)
${xPost}

## Reddit / forum (paste-ready)
Update to Sky Blue Survival (unofficial Coventry survival tracker):

${bullets}

[skybluesurvival.co.uk](https://skybluesurvival.co.uk/?utm_source=reddit&utm_medium=social) — Opta, the bookies and our own model. PUSB.

## Screenshots
${shots.length ? shots.map((s) => `- ${s}`).join("\n") : "- none (run `bun run visual` first, then re-run this)"}

## Checklist
- [ ] CHANGELOG.md entry added
- [ ] bun run test:all passed
- [ ] Kevin approved the GitHub push
- [ ] Post only where rules allow; no cross-promotion spam
`);
console.log(`Release pack: ${dir} (${shots.length} screenshots)`);
