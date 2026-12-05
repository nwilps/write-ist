/**
 * Everything that floats over the app wears one shadow, the workspace bar's:
 * the bottom pills, the side panels, the menus, the dialogs, the search panel
 * and the autocomplete list. The paper wears its own, a step deeper. The veil
 * behind a dialog does not, and no rule brings a shadow of its own.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");

function sheet(name: string): string {
  return readFileSync(join(style, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

function rule(file: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = [...sheet(file).matchAll(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "gm"))];
  if (found.length === 0) throw new Error(`no rule for ${selector}`);
  return found.map((match) => match[1]).join("\n");
}

describe("the shadow on floating surfaces", () => {
  it.each([
    ["menus.css", ".drop-menu"],
    ["home.css", ".new-project-dialog"],
    ["search.css", ".search__panel"],
    ["editor.css", ".workspace-bar__pill"],
    ["editor.css", ".pills .pill"],
    ["panels.css", ".panel"],
    ["drafts.css", ".locked-draft"],
  ])("%s gives %s the shared shadow", (file, selector) => {
    expect(rule(file, selector)).toContain("box-shadow: var(--shadow-float)");
  });

  it("gives the autocomplete list the menus' own, by wearing their class", () => {
    expect(rule("autocomplete.css", ".drop-menu.autocomplete__list")).not.toContain("box-shadow");
    expect(readFileSync(join(style, "..", "workspaces", "editor", "autocomplete-draw.ts"), "utf8")).toContain('"drop-menu autocomplete__list"');
  });

  it("leaves it off the search veil, and the right-click menu inherits it", () => {
    expect(rule("search.css", ".search")).not.toContain("box-shadow");
    expect(rule("menus.css", ".drop-menu--context")).not.toContain("box-shadow");
  });

  it("gives the paper the paper's shadow", () => {
    expect(rule("editor.css", ".page")).toContain("box-shadow: var(--shadow-paper)");
  });

  /**
   * And each sheet's own shadow, all round it (Noah's retests, 2026-12-05):
   * the gap between two sheets is a hole, each sheet shades only its own edge
   * of it, and the column's shadow is dropped once the sheets are drawn
   * (`drop-shadows.test.ts`).
   */
  it("gives each sheet its own shadow", () => {
    expect(rule("editor.css", ".page__sheet")).toContain("box-shadow: var(--shadow-sheet)");
  });

  it("are the only shadows in the styles", () => {
    // `none` takes a shadow away, and is not one.
    const shadows = readdirSync(style)
      .filter((name) => name.endsWith(".css"))
      .flatMap((name) => [...sheet(name).matchAll(/box-shadow:\s*([^;]+);/g)].map((match) => match[1]))
      .filter((shadow) => shadow !== "none");
    expect(new Set(shadows)).toEqual(new Set(["var(--shadow-float)", "var(--shadow-paper)", "var(--shadow-sheet)"]));
  });
});
