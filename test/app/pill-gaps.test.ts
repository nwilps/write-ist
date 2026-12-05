/**
 * One gap between floating things (Noah's retest of polish pass 2,
 * 2026-12-05): pills and panels side by side, stacked one above another, and
 * from them to the window's edge and to the paper are all the same distance.
 *
 * Noah found the stacked gaps different from the side-by-side ones: the draft
 * pill sat 6px over the name where pills along a row are 12px apart. Every
 * stacked gap now names the one token, and this fails if one names another.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
const sheet = (name: string): string =>
  readFileSync(join(style, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = sheet("tokens.css");

/** The declarations of the one rule with exactly this selector. */
function rule(file: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(sheet(file));
  if (found === null) throw new Error(`no rule for ${selector}`);
  return found[1]!;
}

/** A token's value as written. */
const token = (name: string): string => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)![1]!.trim();

describe("the gap between pills and panels", () => {
  it.each([
    ["editor.css", ".pills", "along the foot"],
    ["editor.css", ".pills__row", "along the name's row"],
    ["editor.css", ".pills--left", "between the draft pill and the name's row"],
    ["panels.css", ".desk__column", "between the panels stacked in a side column"],
  ])("%s %s is the one token, %s", (file, selector) => {
    const gaps = [...rule(file, selector).matchAll(/(?:^|;)\s*((?:row-|column-)?gap):\s*([^;]+)/g)];
    expect(gaps.length).toBeGreaterThan(0);
    for (const [, , value] of gaps) expect(value!.trim()).toBe("var(--space-pill-gap)");
  });

  it("has no second token for a stacked gap", () => {
    expect(tokens).not.toMatch(/--space-(?:pill|panel)-stack:/);
    expect(sheet("editor.css") + sheet("panels.css")).not.toMatch(/--space-(?:pill|panel)-stack\b/);
  });

  it("is the same distance as to the window's edge and to the paper", () => {
    // Every one of them is the panels' 12px, by name.
    expect(token("--space-pill-gap")).toBe("var(--space-panel)");
    expect(token("--space-desk-edge")).toBe("var(--space-panel)");
    expect(token("--space-panel-gap")).toBe("var(--space-panel)");
    expect(rule("panels.css", ".desk__column--left")).toContain("margin-right: var(--space-panel-gap)");
    expect(rule("panels.css", ".desk__column--right")).toContain("margin-left: var(--space-panel-gap)");
    expect(rule("editor.css", ".pills")).toContain("bottom: var(--space-desk-edge)");
    expect(rule("editor.css", ".pills--left")).toContain("left: var(--space-desk-edge)");
    expect(rule("editor.css", ".pills--right")).toContain("right: var(--space-desk-edge)");
  });
});
