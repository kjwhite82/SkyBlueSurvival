// Build the static site into the repo root layout GitHub Pages serves:
//   index.html          (asset refs cache-busted + hero prerendered here)
//   assets/app.js|css   (React bundle + Tailwind, minified)
//   assets/sim-worker.js (Monte Carlo Web Worker, minified)
//   assets/badge.png    (copied from src/assets; share card only)
//   assets/badge-*.webp (responsive hero badge, decoded from
//                        src/assets/badge-responsive.json — the
//                        publish helper refuses binaries, so the
//                        WebP bytes travel as base64 text)
//   data.json           (checked through the day, republished on change)
//   staging/            (noindex mirror for real-device checks, £0)
// Run: bun install && bun run build
import tailwind from "bun-plugin-tailwind";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync("./assets", { recursive: true });

const hash = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 10);

// Worker first: its content hash is baked into the app bundle so the
// page can never run a stale cached worker against fresh sim logic.
// The page falls back to chunked main-thread sims if the worker file
// is missing, so publishing without it degrades, never breaks.
const workerResult = await Bun.build({
  entrypoints: ["./src/sim-worker.ts"],
  outdir: "./assets",
  naming: { entry: "sim-worker.[ext]" },
  minify: true,
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});

if (!workerResult.success) {
  for (const log of workerResult.logs) console.error(log);
  process.exit(1);
}
const workerHash = hash("./assets/sim-worker.js");

const result = await Bun.build({
  entrypoints: ["./src/main.tsx"],
  outdir: "./assets",
  naming: { entry: "app.[ext]", asset: "[name].[ext]" },
  minify: true,
  target: "browser",
  define: {
    "process.env.NODE_ENV": '"production"',
    __SIM_WORKER_PATH__: JSON.stringify(`./assets/sim-worker.js?v=${workerHash}`),
  },
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

copyFileSync("./src/assets/badge.png", "./assets/badge.png");
for (const v of JSON.parse(readFileSync("./src/assets/badge-responsive.json", "utf8")).variants)
  writeFileSync(`./assets/${v.file}`, Buffer.from(v.base64, "base64"));
// OG share image likewise travels as base64 text (src/assets/og.json)
// so its wording can change without a binary publish.
writeFileSync("./assets/og.png", Buffer.from(JSON.parse(readFileSync("./src/assets/og.json", "utf8")).base64, "base64"));

// --- Cache-busting: content hash in asset URLs so a publish can never
// serve a stale bundle against fresh data (GitHub Pages caching). ---
const jsHash = hash("./assets/app.js");
const cssHash = hash("./assets/app.css");

// --- Prerender hero: bake the headline facts into index.html so search
// engines, social scrapers and no-JS visitors see real content, and the
// page is meaningful before the bundle runs. React replaces it on load.
// Figures come from data.json at build/publish time; the SEO bake in the
// publish pipeline keeps them fresh. Escaped — data is editorial input. ---
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

const SHORT_TEAM_NAMES = { "Aston Villa": "Villa", "AFC Bournemouth": "Bournemouth", "Crystal Palace": "Palace", "Hull City": "Hull", "Ipswich Town": "Ipswich", "Leeds United": "Leeds", "Manchester City": "Man City", "Manchester United": "Man Utd", "Newcastle United": "Newcastle", "Nottingham Forest": "Forest", "Tottenham Hotspur": "Spurs", "Coventry City": "Coventry" };
const shortTeam = (name) => SHORT_TEAM_NAMES[name] ?? name;
function prerenderHero() {
  try {
    const snap = JSON.parse(readFileSync("./data.json", "utf8")).snapshot;
    const cov = snap.table.find((t) => t.team === "Coventry City");
    const opta = snap.opta?.find((o) => o.team === "Coventry City");
    const next = snap.fixtures?.[0];
    const survival = opta ? (100 - opta.relegationPct).toFixed(1) : null;
    const bits = [
      `<h1 style="font-family: Archivo,'Arial Narrow',system-ui,sans-serif; font-weight: 900; text-transform: uppercase; letter-spacing: -0.02em;">Coventry City Survival Tracker — will we stay up?</h1>`,
      cov ? `<p>Coventry City are ${ordinal(cov.pos)} in the ${esc(snap.season)} on ${cov.points} points from ${cov.played} games (as of ${esc(snap.asOf)}).</p>` : "",
      survival ? `<p>Opta gives us a ${survival}% survival chance${snap.odds?.coventry ? `; the bookmakers price us at ${esc(snap.odds.coventry)} to go down` : ""}.</p>` : "",
      cov && next ? `<p>${esc((() => { const fp = (cov.form ?? []).slice(-5).reduce((a, r) => a + (r === "W" ? 3 : r === "D" ? 1 : 0), 0); const poor = (cov.form?.length ?? 0) >= 3 && fp <= 2; const gap = cov.points - (snap.table.find((x) => x.pos === 18)?.points ?? cov.points); if (poor) return cov.pos >= 18 ? `In the drop, form alarming — ${shortTeam(next.opponent)} ${next.venue === "H" ? "at home" : "away"} next.` : gap === 0 ? `Level with the drop, form alarming — ${shortTeam(next.opponent)} ${next.venue === "H" ? "at home" : "away"} next.` : `Cushion intact, form alarming — ${shortTeam(next.opponent)} ${next.venue === "H" ? "at home" : "away"} next.`; return `${["No points","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten"][Math.max(0, gap)] ?? gap} clear, doubters rattled — ${shortTeam(next.opponent)}, you're next!`; })())}</p>` : "",
      next ? `<p>Next up: ${esc(shortTeam(next.opponent))} (${next.venue === "H" ? "home" : "away"}), ${esc(next.date)}${next.kickoff ? `, kick-off ${esc(next.kickoff)}` : ""}.</p>` : "",
    ].filter(Boolean).join("\n        ");
    return `<!-- prerender:start -->\n      <main data-prerendered-hero style="font-family: system-ui,-apple-system,'Segoe UI',Roboto,sans-serif; font-weight: 500; color: #fff; background: #05182b; padding: 2rem 1rem; text-align: center;">\n        ${bits}\n      </main>\n      <!-- prerender:end -->`;
  } catch {
    return "<!-- prerender:start --><!-- prerender:end -->";
  }
}

let index = readFileSync("./index.html", "utf8");
index = index
  .replace(/\.\/assets\/app\.css(\?v=[a-f0-9]+)?/g, `./assets/app.css?v=${cssHash}`)
  .replace(/\.\/assets\/app\.js(\?v=[a-f0-9]+)?/g, `./assets/app.js?v=${jsHash}`);
if (/<!-- prerender:start -->[\s\S]*?<!-- prerender:end -->/.test(index)) {
  index = index.replace(/<!-- prerender:start -->[\s\S]*?<!-- prerender:end -->/, prerenderHero());
} else {
  index = index.replace(/<div data-app-root><\/div>/, `<div data-app-root>${prerenderHero()}</div>`);
}
writeFileSync("./index.html", index);

// --- Staging mirror: skybluesurvival.co.uk/staging/ — same build, noindex,
// no analytics, for checking on a real phone before/after publish. Only
// text files (badge/OG referenced from live root, never re-pushed). ---
mkdirSync("./staging/assets", { recursive: true });
const stagingIndex = index
  .replace(/<title>([^<]*)<\/title>/, "<title>$1 (staging)</title>")
  .replace(/<meta name="robots" content="[^"]*" \/>/, '<meta name="robots" content="noindex,nofollow" />')
  .replace(/<link rel="canonical" href="[^"]*" \/>/, '<link rel="canonical" href="https://skybluesurvival.co.uk/staging/" />')
  .replace(/<script data-goatcounter=[\s\S]*?<\/script>/, "")
  // Staging is analytics-free, CSP included: drop the GoatCounter
  // origins the live CSP allows (v1.5.7).
  .replaceAll(" https://gc.zgo.at", "")
  .replaceAll(" https://skybluesurvival.goatcounter.com", "")
  .replaceAll("./assets/badge-", "../assets/badge-")
  .replaceAll("./assets/badge.png", "../assets/badge.png")
  // Icons/manifest live at the live root / assets, shared with staging.
  .replaceAll('href="./favicon', 'href="../favicon')
  .replaceAll('href="./apple-touch-icon.png"', 'href="../apple-touch-icon.png"')
  .replaceAll('href="./site.webmanifest"', 'href="../site.webmanifest"')
  .replaceAll('href="./assets/favicon-', 'href="../assets/favicon-')
  .replaceAll('href="./analytics-opt-out.html"', 'href="../analytics-opt-out.html"')
  .replaceAll('href="./whats-new.html"', 'href="../whats-new.html"')
  .replaceAll('href="./coventry-relegation-odds.html"', 'href="../coventry-relegation-odds.html"')
  .replaceAll('href="./will-coventry-stay-up.html"', 'href="../will-coventry-stay-up.html"')
  .replaceAll('href="./premier-league-relegation-predictor.html"', 'href="../premier-league-relegation-predictor.html"');
writeFileSync("./staging/index.html", stagingIndex);
copyFileSync("./assets/app.js", "./staging/assets/app.js");
copyFileSync("./assets/app.css", "./staging/assets/app.css");
copyFileSync("./assets/sim-worker.js", "./staging/assets/sim-worker.js");
copyFileSync("./data.json", "./staging/data.json");

console.log("Built:", [...workerResult.outputs, ...result.outputs].map((o) => o.path).join(", "),
  `+ badge, cache-bust js=${jsHash} css=${cssHash} worker=${workerHash}, prerendered hero, staging/`);
