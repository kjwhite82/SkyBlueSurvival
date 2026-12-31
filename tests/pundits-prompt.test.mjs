// v1.18.4 pundit extraction fix (Kevin, 31 Dec 2026): Stephen
// Warnock's post-match MOTD verdict on our defending after
// Brentford was missed because extraction only counted explicit
// survival predictions. Prompt must mandate post-match capture.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const prompt = readFileSync(join(root, "docs/LATEST-PANEL-REFRESH-PROMPT.md"), "utf8");

describe("post-match pundit capture rule", () => {
  test("MOTD/Sky post-match search mandated after Coventry matches", () => {
    expect(prompt).toContain("Post-match pundits (Kevin, 31 Dec 2026");
    expect(prompt).toContain("Stephen Warnock");
    expect(prompt).toContain("Match of the Day");
    expect(prompt).toContain("Sky Sports pundits");
    expect(prompt).toContain("after every\n> Coventry match");
  });
  test("performance verdict counts without survival prediction", () => {
    expect(prompt).toContain("even without\n> an explicit stay-up/go-down prediction");
    expect(prompt).toContain("is `worried`, not `writing-off`");
  });
  test("quote/source verified, aggregator-only banned", () => {
    expect(prompt).toContain("never an aggregator");
    expect(prompt).toContain("never an invented or strengthened quote");
    expect(prompt).toContain("never \"pundits ok\"");
  });
});
