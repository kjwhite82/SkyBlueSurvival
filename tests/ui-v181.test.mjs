// v1.8.1 (Kevin, 24 Dec 2026): remove the lone shirt from the
// Weekend Coventry card — it looked odd as the only shirt in that
// section beside bare rival cards. Hero next-fixture tile keeps
// the opponent shirt (looked right there). E2E asserts rendered
// shirt contexts and zero shirts inside the Weekend panel.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.8.1 no Weekend shirt", () => {
  test("Weekend cards carry no shirt; hero tile keeps opponent shirt", () => {
    const app = read("src/App.tsx");
    expect(app).not.toContain('ours ? <ShirtIcon');
    expect(app).toContain("shirtTeam: focus.phase === \"season-complete\" ? undefined : nextFixture?.opponent");
    expect(app).toContain('<ShirtIcon team={stat.shirtTeam} context="next-fixture" />');
    // Fixtures/Simulator/Rival shirts untouched.
    expect(app).toContain('<ShirtIcon team={f.opponent} context="fixture" />');
    expect(app).toContain('<ShirtIcon team={f.opponent} context="simulator" />');
    expect(app).toContain("<ShirtIcon team={o.team} />");
  });

  test("what's new no longer claims a Weekend shirt, no new card", () => {
    const whatsNew = read("whats-new.html");
    expect(whatsNew).not.toContain("Weekend card");
    expect(whatsNew).not.toContain("v1.8.1");
  });
});
