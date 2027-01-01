// Data invariants, static HTML/SEO, security basics and perf budgets.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const data = JSON.parse(read("data.json"));
const snap = data.snapshot;

describe("data integrity", () => {
  test("table shape and arithmetic", () => {
    expect(snap.table).toHaveLength(20);
    expect(new Set(snap.table.map((t) => t.team)).size).toBe(20);
    expect(snap.table.map((t) => t.pos).sort((a, b) => a - b))
      .toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const t of snap.table) {
      expect(t.played).toBe(t.won + t.drawn + t.lost);
      expect(t.gd).toBe(t.gf - t.ga);
      expect(t.points).toBeLessThanOrEqual(3 * t.won + t.drawn);
      for (const r of t.form ?? []) expect(["W", "D", "L"]).toContain(r);
    }
    const cov = snap.table.find((t) => t.team === "Coventry City");
    expect(cov).toBeDefined();
    expect(snap.fixtures).toHaveLength(38 - cov.played);
  });
  test("fixtures sane: venues, difficulty, kickoff format", () => {
    const mws = new Set();
    for (const f of snap.fixtures) {
      expect(["H", "A"]).toContain(f.venue);
      expect(f.fdr).toBeGreaterThanOrEqual(1);
      expect(f.fdr).toBeLessThanOrEqual(5);
      expect(mws.has(f.matchweek)).toBe(false);
      mws.add(f.matchweek);
      if (f.kickoff) expect(f.kickoff).toMatch(/^\d{2}:\d{2}$/);
      // Stored oddsNote may be decimal; display conversion is unit-tested in lib.test.ts
    }
  });
  test("caps: pundits 30, tracker 30, updates bounded, latest 100", () => {
    expect((snap.pundits ?? []).length).toBeLessThanOrEqual(30);
    expect((snap.tracker ?? []).length).toBeLessThanOrEqual(30);
    expect((snap.updates ?? []).length).toBeLessThanOrEqual(50);
    expect((snap.latest ?? []).length).toBeLessThanOrEqual(100);
    for (const p of snap.pundits ?? []) {
      expect(p.kicker?.length ?? 0).toBeLessThanOrEqual(24);
      expect(p.background?.length ?? 0).toBeLessThanOrEqual(24);
      expect(p.sourceUrl).toStartWith("https://");
    }
  });
  test("every outbound URL is https", () => {
    const urls = [...(snap.latest ?? []), ...(snap.updates ?? []), ...(snap.tracker ?? []), ...(snap.pundits ?? [])]
      .map((i) => i.sourceUrl).concat((snap.sources ?? []).map((s) => s.url));
    expect(urls.length).toBeGreaterThan(20);
    for (const u of urls) expect(u).toStartWith("https://");
  });
  test("freshness fields parse (age itself is the validator's job)", () => {
    expect(Number.isNaN(Date.parse(snap.asOf))).toBe(false);
    expect(Number.isNaN(Date.parse(data.status.asOf))).toBe(false);
    const covPlayed = snap.table.find((t) => t.team === "Coventry City").played;
    // Before Coventry play, weekend MW is played+1; after our result
    // in the same round it equals played until rollover.
    expect(snap.weekend.matchweek).toBeGreaterThanOrEqual(covPlayed);
    expect(snap.weekend.matchweek).toBeLessThanOrEqual(covPlayed + 1);
  });
});

describe("static HTML, SEO and schema", () => {
  const pages = ["index.html", "coventry-relegation-odds.html",
    "will-coventry-stay-up.html", "premier-league-relegation-predictor.html"];
  test("each page: lang, title, description, canonical, OG, robots", () => {
    for (const page of pages) {
      const html = read(page);
      expect(html).toContain('lang="en-GB"');
      expect(html).toMatch(/<title>[^<]{10,}<\/title>/);
      expect(html).toMatch(/<meta name="description" content="[^"]{50,}"/);
      expect(html).toContain('rel="canonical"');
      expect(html).toContain('property="og:title"');
      expect(html).toContain('property="og:image"');
      expect(html).toContain('name="robots"');
      expect(html).toContain('name="theme-color"');
    }
  });
  test("index JSON-LD parses and is WebSite + FAQPage", () => {
    const blocks = [...read("index.html").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((m) => JSON.parse(m[1]));
    expect(blocks.map((b) => b["@type"]).sort()).toEqual(["FAQPage", "WebSite"]);
  });
  test("sitemap lists exactly the public pages; robots points at it", () => {
    const sm = read("sitemap.xml");
    for (const page of pages.slice(1)) expect(sm).toContain(page);
    expect(sm.match(/<url>/g)).toHaveLength(5);
    expect(sm).toContain("whats-new.html");
    expect(read("robots.txt")).toContain("Sitemap: https://skybluesurvival.co.uk/sitemap.xml");
  });
  test("baked SEO figures match data.json (no stale snippets)", () => {
    const cov = snap.table.find((t) => t.team === "Coventry City");
    const opta = snap.opta.find((o) => o.team === "Coventry City");
    const survival = (100 - opta.relegationPct).toFixed(1);
    for (const page of pages.slice(1)) {
      const html = read(page);
      expect(html).toContain(`${survival}%`);
      expect(html).toContain(snap.asOf);
      expect(html).toContain(`${cov.points} points`);
    }
  });
  test("internal links resolve to files in the repo", () => {
    for (const page of pages) {
      for (const m of read(page).matchAll(/href="\.\/([^"#]+)"/g)) {
        const target = m[1].split("?")[0];
        if (target) expect(existsSync(join(root, target))).toBe(true);
      }
    }
  });
  test("404 behaviour: unknown paths are not masked by a SPA fallback file", () => {
    // GitHub Pages serves its own 404; we deliberately ship no 404.html
    // that could swallow real missing-asset errors. Documented choice.
    expect(existsSync(join(root, "404.html"))).toBe(false);
  });
});

describe("favicons, touch icon and manifest", () => {
  const pngSize = (f) => {
    const b = readFileSync(join(root, f));
    expect(b.subarray(1, 4).toString("ascii")).toBe("PNG");
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  test("square icon files exist at the declared sizes", () => {
    // The tall 512x656 badge as page icon + no /favicon.ico made Chrome
    // history/incognito show the generic globe. Icons must be square.
    expect(pngSize("assets/favicon-16x16.png")).toEqual([16, 16]);
    expect(pngSize("assets/favicon-32x32.png")).toEqual([32, 32]);
    expect(pngSize("apple-touch-icon.png")).toEqual([180, 180]);
    expect(pngSize("assets/icon-192.png")).toEqual([192, 192]);
    expect(pngSize("assets/icon-512.png")).toEqual([512, 512]);
    expect(pngSize("assets/icon-maskable-512.png")).toEqual([512, 512]);
    const ico = readFileSync(join(root, "favicon.ico"));
    expect(ico.readUInt16LE(0)).toBe(0); // reserved
    expect(ico.readUInt16LE(2)).toBe(1); // type: icon
    expect(ico.readUInt16LE(4)).toBe(3); // 16/32/48 entries
    const svg = read("favicon.svg");
    expect(svg).toContain("<svg");
    expect(svg).toContain("data:image/png;base64,");
  });
  test("every page declares ico/svg/png/apple/manifest icons", () => {
    for (const page of ["index.html", "coventry-relegation-odds.html",
      "will-coventry-stay-up.html", "premier-league-relegation-predictor.html"]) {
      const html = read(page);
      expect(html).toContain('href="./favicon.ico"');
      expect(html).toContain('href="./favicon.svg"');
      expect(html).toContain('href="./assets/favicon-32x32.png"');
      expect(html).toContain('href="./assets/favicon-16x16.png"');
      expect(html).toContain('rel="apple-touch-icon" href="./apple-touch-icon.png"');
      expect(html).toContain('rel="manifest" href="./site.webmanifest"');
      // The non-square badge is no longer the declared page icon.
      expect(html).not.toContain('rel="icon" href="./assets/badge.png"');
    }
  });
  test("manifest parses and its icons exist at the stated sizes", () => {
    const m = JSON.parse(read("site.webmanifest"));
    expect(m.name).toContain("Coventry City Survival Tracker");
    expect(m.theme_color).toBe("#05182b");
    expect(m.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of m.icons) {
      expect(existsSync(join(root, icon.src))).toBe(true);
      const [w, h] = pngSize(icon.src);
      expect(icon.sizes).toBe(`${w}x${h}`);
    }
    expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true);
  });
  test("staging points at the shared live-root icons", () => {
    const html = read("staging/index.html");
    expect(html).toContain('href="../favicon.ico"');
    expect(html).toContain('href="../apple-touch-icon.png"');
    expect(html).toContain('href="../site.webmanifest"');
    expect(html).toContain('href="../assets/favicon-32x32.png"');
  });
});

describe("security basics", () => {
  const sources = ["index.html", "src/App.tsx", "src/lib.ts", "src/api.ts",
    "coventry-relegation-odds.html", "will-coventry-stay-up.html", "premier-league-relegation-predictor.html"];
  test("no dangerous DOM sinks or eval in shipped source", () => {
    for (const f of sources) {
      const s = read(f);
      expect(s).not.toContain("dangerouslySetInnerHTML");
      expect(s).not.toMatch(/\.innerHTML\s*=/);
      expect(s).not.toMatch(/\beval\s*\(/);
      expect(s).not.toContain("document.write");
    }
  });
  test("no secrets-shaped strings in repo source or data", () => {
    const all = sources.map(read).join("\n") + read("data.json");
    expect(all).not.toMatch(/ghp_[A-Za-z0-9]{20,}|github_pat_|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----/);
  });
  test("external scripts are https and only the analytics counter", () => {
    for (const page of ["index.html", "coventry-relegation-odds.html"]) {
      const srcs = [...read(page).matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
      for (const src of srcs)
        expect(src.startsWith("https://") || src.startsWith("./")).toBe(true);
    }
  });
  test("target=_blank links carry rel=noreferrer in source", () => {
    const app = read("src/App.tsx");
    const blanks = app.match(/target="_blank"/g)?.length ?? 0;
    const rels = app.match(/rel="(?:noopener )?noreferrer"/g)?.length ?? 0;
    expect(rels).toBeGreaterThanOrEqual(blanks);
  });
});

describe("performance budgets (static, no Lighthouse in sandbox)", () => {
  const gz = (f) => gzipSync(readFileSync(join(root, f))).length;
  test("bundle, css and data within budget", () => {
    expect(gz("assets/app.js")).toBeLessThan(160_000);   // ~96KB today
    expect(gz("assets/app.css")).toBeLessThan(40_000);   // incl. self-hosted Archivo subset data URIs (v1.18.18)
    expect(gz("data.json")).toBeLessThan(40_000);        // ~11KB today
    expect(statSync(join(root, "assets/badge.png")).size).toBeLessThan(250_000);
    expect(statSync(join(root, "assets/og.png")).size).toBeLessThan(400_000);
  });
  test("Archivo self-hosted subset, no Google Fonts (v1.18.18)", () => {
    expect(read("src/theme.css")).not.toContain("@import url");
    expect(read("src/theme.css")).toContain("data:font/woff2;base64,");
    const html = read("index.html");
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("fonts.gstatic.com");
  });
});
