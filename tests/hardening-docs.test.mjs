// Hardening docs/config batch (22 Dec 2026): Dependabot + CodeQL config,
// docs/HARDENING.md / docs/ROLLBACK.md runbooks, GoatCounter error-alert script.
// These files are local-only until Kevin publishes / pastes via the UI;
// the tests pin the contract so a careless edit cannot silently weaken
// them (e.g. dropping security-events: write, or checkout back to v4).
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluate, extractErrorRows, parseArgs, parseInput, run,
} from "../scripts/error-alert-check.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

// Real YAML parse when the runtime offers it (Bun >= 1.2-ish); structural
// assertions below run either way so the test never silently passes.
function parseYaml(text) {
  if (typeof Bun !== "undefined" && Bun.YAML?.parse) return Bun.YAML.parse(text);
  return null;
}

describe(".github/dependabot.yml", () => {
  const text = read(".github/dependabot.yml");

  test("exists, no tabs, parses, version 2", () => {
    expect(text).not.toContain("\t");
    const parsed = parseYaml(text);
    if (parsed) {
      expect(parsed.version).toBe(2);
      expect(Array.isArray(parsed.updates)).toBe(true);
    }
    expect(text).toMatch(/^version:\s*2\s*$/m);
  });

  test("covers bun (bun.lock) and github-actions, weekly, capped", () => {
    const parsed = parseYaml(text);
    if (parsed) {
      const ecosystems = parsed.updates.map((u) => u["package-ecosystem"]);
      expect(ecosystems).toContain("bun");
      expect(ecosystems).toContain("github-actions");
      for (const u of parsed.updates) {
        expect(u.directory).toBe("/");
        expect(u.schedule.interval).toBe("weekly");
        expect(u["open-pull-requests-limit"]).toBeGreaterThan(0);
        expect(u["open-pull-requests-limit"]).toBeLessThanOrEqual(10);
      }
      const bun = parsed.updates.find((u) => u["package-ecosystem"] === "bun");
      expect(bun.groups.react.patterns).toContain("react-dom");
      expect(bun.groups.patch["update-types"]).toEqual(["patch"]);
      expect(bun.groups.minor["update-types"]).toEqual(["minor"]);
    }
    // The checkout v4 -> v5 rationale must stay documented in-file.
    expect(text).toContain("actions/checkout@v4");
    expect(text).toContain("Node 20");
  });
});

describe(".github/workflows/codeql.yml", () => {
  // Workflow files cannot be pushed by the agent integration; Kevin
  // pastes via UI. Until then CI must stay green: assert the paste
  // step is documented, and validate the file strictly once present.
  const present = existsSync(join(root, ".github/workflows/codeql.yml"));
  const text = present ? read(".github/workflows/codeql.yml") : "";
  test("absent only with documented Kevin paste step", () => {
    if (!present) expect(read("docs/HARDENING.md")).toContain(".github/workflows/codeql.yml");
  });

  test("exists, no tabs, parses with triggers and least-privilege permissions", () => {
    if (!present) return;
    expect(text).not.toContain("\t");
    const parsed = parseYaml(text);
    if (parsed) {
      expect(parsed.name).toBe("CodeQL");
      const on = parsed.on ?? parsed[true]; // YAML 1.1 parsers read `on` as true
      expect(on.push.branches).toContain("main");
      expect(on.pull_request.branches).toContain("main");
      expect(on.schedule[0].cron).toMatch(/^\S+ \S+ \S+ \S+ \S+$/);
      expect(parsed.permissions).toEqual({
        contents: "read", "security-events": "write", actions: "read",
      });
      const job = parsed.jobs.analyze;
      expect(job["runs-on"]).toBe("ubuntu-latest");
      const langs = job.strategy.matrix.include.map((i) => i.language);
      expect(langs).toContain("javascript-typescript");
      expect(langs).toContain("actions");
      for (const i of job.strategy.matrix.include) expect(i["build-mode"]).toBe("none");
    }
  });

  test("checkout is v5+ (not deprecated Node 20 v4); codeql init+analyze present", () => {
    if (!present) return;
    expect(text).toMatch(/actions\/checkout@([0-9a-f]{40} # v[5-9]|v[5-9]\b)/);
    expect(text).not.toMatch(/uses:\s*actions\/checkout@v4\b/);
    expect(text).toMatch(/github\/codeql-action\/init@([0-9a-f]{40} # v\d+|v\d+\b)/);
    expect(text).toMatch(/github\/codeql-action\/analyze@([0-9a-f]{40} # v\d+|v\d+\b)/);
    expect(text).toContain("security-events: write");
    // Note: Kevin pasted a comment-free version via UI on 22 Dec 2026;
    // do not require in-file documentation comments here.
  });
});

describe(".github/workflows/dependabot-auto-merge.yml", () => {
  // Kevin pastes via UI (no workflow scope here). Until then assert the
  // paste step is documented; once present, pin the safety contract:
  // patch-only, waits for the `test` check, never bare --auto (no
  // required checks on main, so --auto would merge before tests run).
  const present = existsSync(join(root, ".github/workflows/dependabot-auto-merge.yml"));
  const text = present ? read(".github/workflows/dependabot-auto-merge.yml") : "";
  test("absent only with documented Kevin paste step", () => {
    if (!present) expect(read("docs/HARDENING.md")).toContain("dependabot-auto-merge.yml");
  });
  test("patch-only, waits for test check, no bare --auto", () => {
    if (!present) return;
    expect(text).not.toContain("\t");
    expect(text).toContain("dependabot[bot]");
    expect(text).toContain("version-update:semver-patch");
    expect(text).toContain('select(.name=="test")');
    expect(text).toContain("completed success");
    expect(text).not.toMatch(/gh pr merge --auto/);
  });
});

describe("docs/HARDENING.md", () => {
  const doc = read("docs/HARDENING.md");

  test("covers every required topic with exact UI settings", () => {
    for (const needle of [
      "Dependabot alerts", "Dependabot security updates",
      "Private vulnerability reporting", "Push protection",
      "codeql.yml", "default setup",
      "actions/checkout@v4", "Node 20", "actions/checkout@v5",
      "main-protection", "Restrict deletions", "Block force pushes",
      "Require linear history", "Require a pull request before merging",
      "error-alert-check.mjs", "GOATCOUNTER_API_TOKEN", "05:45",
      "visual-baseline.json", "--update-baseline",
      "provenance", "snapshot.sources", "bun.lock",
      "kjwhite82/SkyBlueSurvival",
    ]) expect(doc).toContain(needle);
  });

  test("warns that strict branch protection breaks the direct-push pipeline", () => {
    expect(doc).toMatch(/directly to `main` every hour/);
    expect(doc).toMatch(/signed commits/i);
  });

  test("contains no secret-shaped values", () => {
    expect(doc).not.toMatch(/(password|secret|token)\s*[:=]\s*[A-Za-z0-9_\-]{8,}/i);
  });
});

describe("docs/ROLLBACK.md", () => {
  const doc = read("docs/ROLLBACK.md");

  test("runbook + recorded drill with timings and verification", () => {
    for (const needle of [
      "Revert", "never one file", "fix forward",
      "validate-data.mjs", "SHA-256", "12/12",
      "0.47 s", "22 Dec 2026", "approval tap",
    ]) expect(doc).toContain(needle);
    expect(doc).not.toMatch(/(password|secret|token)\s*[:=]\s*[A-Za-z0-9_\-]{8,}/i);
  });
});

describe("scripts/error-alert-check.mjs (pure logic)", () => {
  test("extracts js-error rows from GoatCounter API shape, merges slashes", () => {
    const { errors, scanned } = extractErrorRows({
      hits: [
        { path: "/", count: 500 },
        { path: "js-error-typeerror-x", count: 4, event: true },
        { path: "/js-error-typeerror-x", count: 2 },
        { path: "js-error-referenceerror-y", count: 1 },
        { path: "window-filter-all", count: 99 },
      ],
    });
    expect(scanned).toBe(5);
    expect(errors).toEqual([
      { slug: "js-error-typeerror-x", count: 6 },
      { slug: "js-error-referenceerror-y", count: 1 },
    ]);
  });

  test("accepts array/export variants and CSV", () => {
    expect(parseInput('[{"name":"js-error-a","total":3}]').errors)
      .toEqual([{ slug: "js-error-a", count: 3 }]);
    expect(parseInput('{"events":[{"event":"js-error-b","visitors":2}]}').errors)
      .toEqual([{ slug: "js-error-b", count: 2 }]);
    expect(parseInput("path,count\n/,10\njs-error-c,7\n").errors)
      .toEqual([{ slug: "js-error-c", count: 7 }]);
    expect(() => parseInput("{not json")).toThrow();
    expect(() => parseInput("")).toThrow();
    expect(() => extractErrorRows({ nope: [] })).toThrow();
  });

  test("thresholds: total and per-slug, boundary inclusive", () => {
    expect(evaluate([{ slug: "js-error-a", count: 2 }], { threshold: 5, perSlug: 3 }).alert).toBe(false);
    expect(evaluate([{ slug: "js-error-a", count: 3 }], { threshold: 5, perSlug: 3 }).alert).toBe(true);
    const many = Array.from({ length: 5 }, (_, i) => ({ slug: `js-error-${i}`, count: 1 }));
    const v = evaluate(many, { threshold: 5, perSlug: 3 });
    expect(v.alert).toBe(true);
    expect(v.total).toBe(5);
    expect(evaluate([], {}).alert).toBe(false);
  });

  test("arg parsing: defaults, env, validation, site-code guard", () => {
    const o = parseArgs([], {});
    expect(o).toMatchObject({ threshold: 5, perSlug: 3, days: 2, site: "skybluesurvival" });
    expect(parseArgs(["--threshold", "9"], {}).threshold).toBe(9);
    expect(parseArgs([], { ERROR_ALERT_THRESHOLD: "8" }).threshold).toBe(8);
    expect(() => parseArgs(["--threshold", "0"], {})).toThrow();
    expect(() => parseArgs(["--site", "evil.example.com/x"], {})).toThrow();
    expect(() => parseArgs(["--bogus"], {})).toThrow();
  });

  test("API mode: bearer header, stats/hits URL, token never in report", async () => {
    let seenUrl, seenHeaders;
    const fetchFn = async (url, init) => {
      seenUrl = url; seenHeaders = init.headers;
      return {
        ok: true,
        json: async () => ({ hits: [{ path: "js-error-z", count: 9 }] }),
      };
    };
    const { code, report } = await run(["--json"], {
      env: { GOATCOUNTER_API_TOKEN: "test-token-value" }, fetchFn,
    });
    expect(code).toBe(1);
    expect(seenUrl).toMatch(/^https:\/\/skybluesurvival\.goatcounter\.com\/api\/v0\/stats\/hits\?start=\d{4}-\d{2}-\d{2}&end=\d{4}-\d{2}-\d{2}$/);
    expect(seenHeaders.Authorization).toBe("Bearer test-token-value");
    expect(JSON.stringify(report)).not.toContain("test-token-value");
  });

  test("no input and no token refuses to report all-clear", async () => {
    await expect(run([], { env: {} })).rejects.toThrow(/no input/);
  });
});

describe("scripts/error-alert-check.mjs (CLI exit codes)", () => {
  const script = join(root, "scripts/error-alert-check.mjs");
  const tmp = mkdtempSync(join(tmpdir(), "error-alert-"));
  const fixture = (name, body) => {
    const p = join(tmp, name);
    writeFileSync(p, body);
    return p;
  };
  const cli = (args, input) =>
    spawnSync("node", [script, ...args], { input, encoding: "utf8", env: { ...process.env, GOATCOUNTER_API_TOKEN: "" } });

  test("exit 0 below threshold, 1 on alert, 2 on missing input", () => {
    const quiet = fixture("quiet.json", '{"hits":[{"path":"js-error-a","count":1}]}');
    expect(cli(["--file", quiet]).status).toBe(0);

    const loud = fixture("loud.json", '{"hits":[{"path":"js-error-a","count":6}]}');
    const loudRun = cli(["--file", loud, "--json"]);
    expect(loudRun.status).toBe(1);
    expect(JSON.parse(loudRun.stdout).alert).toBe(true);

    const noInput = cli(["--json"], "");
    expect(noInput.status).toBe(2);
    expect(JSON.parse(noInput.stdout).error).toContain("no input");

    expect(cli(["--file", join(tmp, "does-not-exist.json")]).status).toBe(2);
  });

  test("stdin mode and --help", () => {
    const viaStdin = cli(["--stdin"], '{"hits":[{"path":"js-error-a","count":4}]}');
    expect(viaStdin.status).toBe(1);
    const help = cli(["--help"]);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("Exit codes");
    expect(existsSync(script)).toBe(true);
  });
});

describe("deploy gate (live only replaced on green)", () => {
  test("deploy workflow: test job gates deploy job, least privilege", () => {
    if (!existsSync(join(root, ".github/workflows/deploy.yml"))) {
      expect(readFileSync(join(root, "docs/HARDENING.md"), "utf8")).toContain(".github/workflows/deploy.yml");
      return;
    }
    const y = readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8");
    const doc = Bun.YAML.parse(y);
    expect(doc.jobs.deploy.needs).toBe("test");
    expect(doc.jobs.deploy.permissions.pages).toBe("write");
    expect(doc.jobs.deploy.permissions["id-token"]).toBe("write");
    expect(doc.permissions.contents).toBe("read");
    expect(y).toMatch(/actions\/configure-pages@([0-9a-f]{40} # v6|v6\b)/);
    expect(y).toMatch(/actions\/upload-pages-artifact@([0-9a-f]{40} # v5|v5\b)/);
    expect(y).toMatch(/actions\/deploy-pages@([0-9a-f]{40} # v5|v5\b)/);
    expect(y).toContain("e2e-check.mjs");
    expect(y).toContain("sim-worker.js");
    // Deploy must rebuild from src and stage only the site tree.
    expect(y).toContain("bun run build");
    expect(y).toContain("_site");
  });
  test("publish script refuses binaries, workflows, missing message", () => {
    const script = join(root, "scripts/publish.mjs");
    const run = (a) => spawnSync("node", [script, ...a], { encoding: "utf8" });
    expect(run(["--message", "x", "--paths", "assets/badge.png"]).status).toBe(2);
    expect(run(["--message", "x", "--paths", ".github/workflows/deploy.yml"]).status).toBe(2);
    expect(run(["--paths", "index.html"]).status).toBe(2);
    const src = readFileSync(script, "utf8");
    expect(src).toContain("GATE FAILED");
    expect(src).not.toContain("--force\"");
  });
});
