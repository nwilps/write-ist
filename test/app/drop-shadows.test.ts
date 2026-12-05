/**
 * The drop shadows that lift the paper, the side panels and the pills off the
 * desk and the background moving behind it, read back from the stylesheets.
 *
 * What the writer sees is a shadow that is whole: not cut off by a box that
 * clips, rounded or square with the corner settings, falling into the gap
 * between two sheets without filling it, and fading out with the paper at the
 * window's edges when the paper itself fades.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
const sheet = (name: string): string =>
  readFileSync(join(style, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = sheet("tokens.css");

/** The declarations of every rule with exactly this selector, joined. */
function rule(file: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = [...sheet(file).matchAll(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "gm"))];
  if (found.length === 0) throw new Error(`no rule for ${selector}`);
  return found.map((match) => match[1]).join("\n");
}

/** A token's value, whitespace folded. */
function token(name: string): string {
  const found = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens);
  if (found === null) throw new Error(`no ${name}`);
  return found[1]!.replace(/\s+/g, " ").trim();
}

describe("the shadow tokens", () => {
  it("are made of the desk's own colour taken towards black", () => {
    expect(token("--colour-shadow")).toBe("color-mix(in srgb, var(--colour-base) 30%, black)");
  });

  it.each(["--shadow-float", "--shadow-paper"])(
    "%s is two quiet layers, falling downward, from the shadow colour",
    (name) => {
      const layers = token(name).split(/,\s*(?=0 )/);
      expect(layers).toHaveLength(2);
      for (const layer of layers) {
        // No sideways offset, a downward one, a blur, and no spread or inset.
        expect(layer).toMatch(/^0 \d+px \d+px color-mix\(in srgb, var\(--colour-shadow\) \d+%, transparent\)$/);
      }
    },
  );

  it("gives the paper a little more lift than what floats beside it", () => {
    // The soft, outer layer's blur: the second layer's.
    const blur = (name: string): number =>
      Number([...token(name).matchAll(/(?:^|, )0 \d+px (\d+)px /g)][1]![1]);
    expect(blur("--shadow-paper")).toBeGreaterThan(blur("--shadow-float"));
  });
});

describe("nothing clips a shadow", () => {
  it.each([
    ["editor.css", ".page"],
    ["editor.css", ".workspace"],
    ["editor.css", ".pills"],
    ["panels.css", ".desk"],
    ["panels.css", ".desk__column"],
    ["panels.css", ".panel"],
  ])("%s leaves %s's overflow visible", (file, selector) => {
    expect(rule(file, selector)).not.toMatch(/overflow|clip-path|contain:/);
  });

  it("keeps the workspace's padding beside the paper, so its shadow has room", () => {
    expect(rule("editor.css", ".workspace")).toContain("padding: 0 var(--space-roomy)");
  });
});

describe("the corners", () => {
  it("round the paper's shadow with the paper, and the floating ones with the interface", () => {
    expect(rule("editor.css", ".page")).toContain("border-radius: var(--radius-paper)");
    expect(rule("panels.css", ".panel")).toContain("border-radius: var(--radius-float)");
    expect(rule("editor.css", ".pill")).toContain("border-radius: var(--radius-float)");
  });

  it("go square with the settings, and the shadow with them", () => {
    expect(rule("tokens.css", ':root[data-interface-corners="sharp"]')).toContain("--radius-float: 0px");
    expect(rule("tokens.css", ':root[data-paper-corners="sharp"]')).toContain("--radius-paper: 0px");
  });
});

describe("between two sheets", () => {
  /**
   * Noah's retest (2026-12-05): the gap was a flat band of the desk's colour,
   * exactly as wide as the paper, and the background never showed in it. It is
   * a hole now: the strip paints nothing, and each sheet is a box of its own.
   */
  it("the strip of desk paints nothing: no fill, no shade, no corner pieces", () => {
    const desk = rule("sheets.css", ".sheet-break__desk");
    expect(desk.trim()).toBe("height: var(--sheet-gap);");
    expect(sheet("sheets.css")).not.toMatch(/\.sheet-break__desk::/);
    expect(tokens).not.toContain("--shade-paper-seam");
  });

  /**
   * Noah's third look (2026-12-05): the column's own shadow ran down both
   * sides of the whole script as one strip, straight past every gap. Once the
   * sheets are drawn the column paints nothing at all, shadow included.
   */
  it("the column stops painting once its sheets are drawn, shadow and all, and each sheet paints itself", () => {
    const column = rule("editor.css", ".page--sheets");
    expect(column).toContain("background: none");
    expect(column).toContain("box-shadow: none");
    const one = rule("editor.css", ".page__sheet");
    expect(one).toContain("background: var(--colour-page)");
    expect(one).toContain("border-radius: var(--radius-paper)");
    expect(one).toContain("box-shadow: var(--shadow-sheet)");
    expect(rule("editor.css", ".page__sheets")).toContain("z-index: var(--layer-sheets)");
    expect(token("--layer-sheets")).toBe("-1");
  });

  it("nothing on the paper but a sheet casts a shadow or paints across a gap", () => {
    // The layer the sheets are drawn in, and the strip between two sheets.
    expect(rule("editor.css", ".page__sheets")).not.toMatch(/background|box-shadow|filter|border/);
    expect(sheet("sheets.css")).not.toMatch(/box-shadow|filter:|background-image|--shadow-/);
    // No shadow drawn as a filter anywhere: it would be the box's whole height.
    for (const name of readdirSync(style).filter((file) => file.endsWith(".css"))) {
      expect(sheet(name), name).not.toMatch(/drop-shadow\(/);
    }
    // In the paper's own styles, the only shadows are the column's, which is
    // dropped once the sheets are drawn (above), and each sheet's.
    const paperShadows = [...sheet("editor.css").matchAll(/([^{}]*)\{[^}]*box-shadow:\s*([^;]+);/g)]
      .map(([, selector, value]) => [selector!.trim(), value!.trim()])
      .filter(([selector]) => /\.page(?![-\w]*-fade)/.test(selector!));
    expect(paperShadows).toEqual([
      [".page", "var(--shadow-paper)"],
      [".page--sheets", "none"],
      [".page__sheet", "var(--shadow-sheet)"],
    ]);
  });

  /**
   * Each sheet's shadow is the whole of it, all four sides, and ends at it:
   * it reaches out beside the sheet, but above and below it only so far that
   * the shadows of two sheets 12px apart never meet, and the middle of the gap
   * between them is left clear for the background.
   */
  describe("a sheet's own shadow", () => {
    const layers = token("--shadow-sheet")
      .split(/,\s*(?=-?\d)/)
      .map((layer) => {
        const found = /^(-?\d+)(?:px)? (-?\d+)(?:px)? (\d+)px(?: (-?\d+)px)? (color-mix\(in srgb, var\(--colour-shadow\) \d+%, transparent\))$/.exec(layer);
        if (found === null) throw new Error(`not a plain shadow layer: ${layer}`);
        const [, x, y, blur, spread = "0"] = found;
        return { x: Number(x), y: Number(y), blur: Number(blur), spread: Number(spread) };
      });
    // How far past each edge of the sheet any layer paints: its blur and
    // spread, pushed out or pulled in by its offset.
    const reach = {
      below: Math.max(...layers.map((l) => l.y + l.blur + l.spread)),
      above: Math.max(...layers.map((l) => l.blur + l.spread - l.y)),
      right: Math.max(...layers.map((l) => l.x + l.blur + l.spread)),
      left: Math.max(...layers.map((l) => l.blur + l.spread - l.x)),
    };
    const gap = Number(/--space-panel:\s*(\d+)px/.exec(tokens)![1]);

    it("is in the shadow colour, never inset", () => {
      expect(layers.length).toBeGreaterThan(0);
      expect(token("--shadow-sheet")).not.toContain("inset");
    });

    it("falls on all four sides of the sheet", () => {
      for (const [side, px] of Object.entries(reach)) expect(px, side).toBeGreaterThan(0);
    });

    it("never meets the next sheet's across the gap, and leaves the middle half of it clear", () => {
      expect(token("--sheet-gap")).toBe("var(--space-panel)");
      // Below the sheet above, and above the sheet below.
      expect(reach.below).toBeLessThanOrEqual(gap / 3);
      expect(reach.above).toBeLessThanOrEqual(gap / 3);
      expect(reach.below + reach.above).toBeLessThan(gap);
      expect(gap - reach.below - reach.above).toBeGreaterThanOrEqual(gap / 2);
    });

    it("reaches beside the sheet no further than the paper's fade at the window's edges covers", () => {
      expect(token("--size-paper-shadow-reach")).toBe("var(--space-panel-gap)");
      expect(token("--space-panel-gap")).toBe("var(--space-panel)");
      expect(reach.left).toBeLessThanOrEqual(gap);
      expect(reach.right).toBeLessThanOrEqual(gap);
    });

    it("reaches further beside the sheet than into the gap, so it still lifts the sheet as the column's did", () => {
      expect(Math.min(reach.left, reach.right)).toBeGreaterThan(Math.max(reach.below, reach.above));
    });
  });
});

describe("at the window's top and bottom edges", () => {
  it("fades the paper's shadow out with the paper while the background is off", () => {
    expect(rule("editor.css", ':root:not([data-background-animation="on"]) .paper-fade')).toContain(
      "calc(var(--page-width) * var(--paper-zoom) + 2 * var(--size-paper-shadow-reach))",
    );
  });

  it("reaches no further than the gap to the panels, so it never paints over them", () => {
    expect(token("--size-paper-shadow-reach")).toBe("var(--space-panel-gap)");
  });

  it("keeps to the paper's own width while the background is on", () => {
    expect(rule("editor.css", ".paper-fade")).toContain(
      "width: min(calc(var(--page-width) * var(--paper-zoom)), 100%)",
    );
    expect(rule("editor.css", ':root[data-background-animation="on"] .paper-fade')).not.toContain("width");
  });
});
