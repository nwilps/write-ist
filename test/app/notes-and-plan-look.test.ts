/**
 * How Notes and Plan are drawn, read from their stylesheets.
 *
 * Notes is a window floating on the desk, shaped like a laptop's screen: seven
 * tenths of the workspace's width, 16:9, centred, scrolling inside itself with
 * no scrollbar, and on a short window shrunk, still 16:9, to stay clear of the
 * bar and the pills. Its bar of pills is never wider than the window: the
 * folder, tabs all of one width, and + beside the last, the bottom pills' gap
 * between each and under the bar, the tabs scrolling sideways on a window too
 * narrow for them. It is not the Editor's paper.
 *
 * Plan's grid is a dot at each corner of its squares, opaque and quiet, a
 * column of them on every edge, under the lines and under every card. A beat
 * line and the end of the target span exactly a column of dots, so each sits
 * dead centre on one at any display scale; the cards sit over all of it.
 * (That nothing is drawn again mid-drag is `notes-and-plan.test.ts`.)
 *
 * Plan's grid panel is as far below the workspace bar as it is from the
 * window's sides; under it, the Structure button and up to three open cards beside
 * it, the card growing down to the bottom pills' margin and no further, with
 * its colours in a three-by-three picker of nine.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MOST_OPEN_NOTES } from "../../src/notes/tabs.ts";
import { MOST_OPEN_CARDS } from "../../src/plan/open-cards.ts";
import { CARD_COLOURS } from "../../src/plan/plan.ts";
import { contrast, distance, mixHex, type Vision } from "../support/colour.ts";

const app = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src");

function sheet(path: string): string {
  return readFileSync(join(app, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

function rule(path: string, selector: string): string {
  // A selector list may be written over several lines.
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/, /g, ",\\s*");
  const found = [...sheet(path).matchAll(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "gm"))];
  if (found.length === 0) throw new Error(`no rule for ${selector}`);
  return found.map((match) => match[1]).join("\n").replace(/\s+/g, " ");
}

const tokens = sheet("style/tokens.css");
function token(name: string): string {
  const found = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens);
  if (found === null) throw new Error(`no token ${name}`);
  return found[1]!.replace(/\s+/g, " ").trim();
}
/** A token's value in pixels, following `var()`s to a number. */
function pixels(name: string): number {
  const value = token(name);
  const named = /^var\((--[\w-]+)\)$/.exec(value);
  if (named !== null) return pixels(named[1]!);
  const found = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (found === null) throw new Error(`${name} is not a length: ${value}`);
  return Number(found[1]);
}

/** One declaration's value in a rule as `rule` gives it. */
function declared(body: string, property: string): string {
  const found = new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+);`).exec(body);
  if (found === null) throw new Error(`no ${property} in ${body}`);
  return found[1]!.trim();
}

/** What no token says: set from code (the place, the drag), or the window's own width (the room). */
const GIVEN: Record<string, keyof Lengths> = { "--plan-position": "position", "--plan-drag-x": "drag", "--size-plan-room-width": "room" };

/** A value with every `var()` followed — first to the rule's own custom properties, then to the tokens — but the given ones. */
function expanded(value: string, local = ""): string {
  const followable = (text: string): boolean => [...text.matchAll(/var\((--[\w-]+)\)/g)].some((found) => !(found[1]! in GIVEN));
  let out = value;
  for (let depth = 0; followable(out); depth++) {
    if (depth > 20) throw new Error(`var()s that never end: ${value}`);
    out = out.replace(/var\((--[\w-]+)\)/g, (all, name: string) => {
      if (name in GIVEN) return all;
      return local.includes(`${name}:`) ? declared(local, name) : token(name);
    });
  }
  return out;
}

interface Lengths {
  /** What 100% is: the containing block's width. */
  readonly percent: number;
  readonly ch: number;
  /** The rule whose own custom properties the value may use. */
  readonly local?: string;
  readonly position?: number;
  readonly drag?: number;
  readonly room?: number;
}

/** A length as the stylesheet writes it, worked out in pixels: `calc()`, `min()`, px, %, ch and plain numbers. */
function cssLength(value: string, lengths: Lengths): number {
  const sum = expanded(value, lengths.local)
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => `(${lengths[GIVEN[name]!] ?? 0})`)
    .replace(/(\d+(?:\.\d+)?)px\b/g, "$1")
    .replace(/(\d+(?:\.\d+)?)%/g, `($1*${lengths.percent}/100)`)
    .replace(/(\d+(?:\.\d+)?)ch\b/g, `($1*${lengths.ch})`)
    .replace(/\bcalc\(/g, "(")
    .replace(/\bmin\(/g, "Math.min(");
  if (!/^(?:[\d.\s+\-*/(),]|Math\.min)*$/.test(sum)) throw new Error(`not a length this can work out: ${sum}`);
  return Number(new Function(`return ${sum};`)());
}

const NOTES = "workspaces/notes/notes.css";
const PLAN = "workspaces/plan/plan.css";

describe("Notes, a floating window", () => {
  const notes = rule(NOTES, ".notes");
  const window = rule(NOTES, ".notes-window");

  it("is seven tenths of the workspace's width and 16:9, measured against the Notes desk, the bar above it counted", () => {
    expect(token("--fraction-notes-width")).toBe("0.7");
    expect(token("--ratio-notes")).toBe("16 / 9");
    expect(token("--size-notes-room-width")).toBe("100cqw");
    expect(token("--size-notes-room-height")).toBe("100cqh");
    expect(rule(NOTES, ".notes-desk")).toContain("container-type: size");
    expect(rule(NOTES, ".notes-desk")).toMatch(/align-items: center;.*justify-content: center/);
    expect(window).toContain("width: var(--size-notes-window-width)");
    expect(token("--size-notes-window-width")).toBe(
      "min( calc(var(--size-notes-room-width) * var(--fraction-notes-width)), " +
        "calc( (var(--size-notes-room-height) - var(--space-notes-inset) * 2 - var(--size-notes-bar) - var(--space-pill-gap)) * var(--ratio-notes) ) )",
    );
    expect(notes).toContain("width: 100%");
    expect(notes).toContain("aspect-ratio: var(--ratio-notes)");
  });

  // The width rule above, worked through for a wide workspace and a short one.
  const drawn = (roomWidth: number, roomHeight: number) => {
    const inset = pixels("--space-notes-inset");
    const bar = pixels("--size-notes-bar") + pixels("--space-pill-gap");
    const width = Math.min(roomWidth * 0.7, (roomHeight - inset * 2 - bar) * (16 / 9));
    const height = width / (16 / 9);
    return { width, height, above: (roomHeight - height - bar) / 2 };
  };

  it("with room, is 70% wide and 16:9", () => {
    const { width, height } = drawn(1200, 900);
    expect(width).toBe(840);
    expect(height).toBeCloseTo(472.5);
  });

  it("on a short window, keeps 16:9 by narrowing, and with its bar stays clear of the workspace bar and the pills", () => {
    // The smallest window Write-ist opens (560 × 420), less the workspace's sides.
    for (const [roomWidth, roomHeight] of [[1200, 400], [528, 420]] as const) {
      const { width, height, above } = drawn(roomWidth, roomHeight);
      expect(width).toBeLessThanOrEqual(roomWidth * 0.7);
      expect(width / height).toBeCloseTo(16 / 9);
      expect(above).toBeGreaterThanOrEqual(pixels("--space-notes-inset") - 0.001);
    }
    expect(drawn(1200, 400).width).toBeLessThan(840);
    expect(pixels("--space-notes-inset")).toBeGreaterThanOrEqual(pixels("--space-desk-foot"));
  });

  it("scrolls inside itself, never growing with the note, and draws no scrollbar", () => {
    expect(notes).toContain("overflow-y: auto");
    expect(notes).toContain("overflow-x: hidden");
    expect(notes).toContain("scrollbar-width: none");
    expect(rule(NOTES, ".notes::-webkit-scrollbar")).toContain("display: none");
    expect(window).toContain("flex: none");
    expect(notes).not.toMatch(/(?:^|[\s;])height:|min-height|flex: 1/);
    expect(rule(NOTES, ".notes-desk")).not.toContain("overflow");
  });

  it("wears what floating surfaces wear, not the paper's width, corners or shadow", () => {
    expect(notes).toContain("background: var(--colour-raised)");
    expect(notes).toContain("border: var(--rule-thin) solid var(--colour-border)");
    expect(notes).toContain("border-radius: var(--radius-float)");
    expect(notes).toContain("box-shadow: var(--shadow-float)");
    expect(sheet(NOTES)).not.toMatch(/--page-width|--paper-zoom|--radius-paper|--shadow-paper|--colour-page/);
  });

  it("says, quietly, when no note is open", () => {
    const empty = rule(NOTES, ".notes__empty");
    expect(empty).toContain("color: var(--colour-faint)");
    expect(empty).not.toMatch(/alarm|accent/);
    expect(rule(NOTES, ".notes__empty[hidden]")).toContain("display: none");
  });
});

describe("Notes' bar of pills", () => {
  const bar = rule(NOTES, ".notes-bar");
  const strip = rule(NOTES, ".notes-tabs");
  const tab = rule(NOTES, ".notes-tab");
  const pill = rule(NOTES, ".notes-bar__pill");

  it("is never wider than the window, and can never be pushed wider by its tabs", () => {
    expect(bar).toContain("width: 100%");
    expect(bar).toContain("min-width: 0");
    expect(bar).toContain("box-sizing: border-box");
    expect(rule(NOTES, ".notes-window")).toContain("min-width: 0");
    // The folder and + keep their size; the tabs give way, and scroll, only when there is no room.
    expect(pill).toContain("flex: none");
    expect(strip).toContain("flex: 0 1 auto");
    expect(strip).toContain("min-width: 0");
  });

  it("puts + right beside the last tab, and beside the folder when no tab is open", () => {
    // In the bar's order: folder, the strip of tabs, +. The strip is as wide as
    // its tabs (it does not grow), so + follows the last one.
    expect(strip).not.toMatch(/flex: 1|flex-grow: [1-9]/);
    expect(bar).not.toContain("justify-content: space-between");
    expect(pill).not.toMatch(/margin-left: auto|margin-inline-start: auto/);
    // Empty, it is not drawn, so there is one gap between the folder and +, not two.
    expect(rule(NOTES, ".notes-tabs:empty")).toContain("display: none");
  });

  it("keeps the bottom pills' gap between every pill, and between the bar and the window", () => {
    expect(token("--space-pill-gap")).toBe("var(--space-panel)");
    expect(bar).toContain("gap: var(--space-pill-gap)");
    expect(strip).toContain("gap: var(--space-pill-gap)");
    expect(rule(NOTES, ".notes-window")).toContain("gap: var(--space-pill-gap)");
    // The foot's own pills use the same token, so the two can never drift apart.
    expect(rule("style/editor.css", ".pills")).toContain("gap: var(--space-pill-gap)");
    // No gap of Notes' own is left to drift.
    expect(tokens).not.toMatch(/--space-notes-(bar|tab)-gap/);
    expect(sheet(NOTES)).not.toMatch(/--space-notes-(bar|tab)-gap/);
  });

  it("draws every tab the same width, its name centred on the whole tab and cut short with …, the × at its right", () => {
    expect(tab).toContain("width: var(--measure-notes-tab)");
    expect(tab).not.toMatch(/(?:^|[\s;])(max|min)-width/);
    expect(tab).toContain("flex: none");
    const name = rule(NOTES, ".notes-tab__name");
    expect(name).toContain("text-align: center");
    expect(name).toContain("flex: 1 1 auto");
    expect(name).toContain("text-overflow: ellipsis");
    expect(name).toContain("overflow: hidden");
    expect(tab).toContain("white-space: nowrap");
    // The left padding is the ×, and the gaps either side of it, so the name sits in the middle of the tab.
    expect(tab).toContain("gap: var(--space-hair)");
    expect(tab).toContain("padding: 0 var(--space-hair) 0 calc(var(--space-hair) * 2 + var(--size-notes-tab-close))");
    expect(rule(NOTES, ".notes-tab__rename")).toContain("text-align: center");
  });

  it("measures the tabs so six of them, the folder, + and their gaps are exactly the window's width, at any window", () => {
    // Six, as many as may be open, in the stylesheet and in the code.
    expect(token("--count-notes-tabs")).toBe(String(MOST_OPEN_NOTES));
    expect(MOST_OPEN_NOTES).toBe(6);
    // From the window's own width token, the one the window is drawn at, so the two cannot drift.
    expect(token("--measure-notes-tab-fit")).toBe(
      "calc( (var(--size-notes-window-width) - var(--size-notes-bar) * 2 - var(--space-pill-gap) * (var(--count-notes-tabs) + 1)) / var(--count-notes-tabs) )",
    );
    expect(token("--measure-notes-tab")).toBe("max(var(--measure-notes-tab-least), var(--measure-notes-tab-fit))");
    expect(rule(NOTES, ".notes-tab")).toContain("font-size: var(--size-label)");
    // Worked through: the window as drawn, the tab as measured from it, and the bar they make.
    const gap = pixels("--space-pill-gap");
    const pill = pixels("--size-notes-bar");
    const least = 12 * 0.6 * pixels("--size-label");
    expect(token("--measure-notes-tab-least")).toBe("12ch");
    const windowAt = (width: number, height: number) => {
      const room = { width: width - pixels("--space-roomy") * 2, height };
      return Math.min(room.width * 0.7, (room.height - pixels("--space-notes-inset") * 2 - pill - gap) * (16 / 9));
    };
    const tabAt = (window: number) => Math.max(least, (window - pill * 2 - gap * 7) / 6);
    const barAt = (window: number, tabs: number) => pill * 2 + tabs * tabAt(window) + (tabs + 1) * gap;
    // 1920 × 1080, 1440 × 900, 1280 × 800 and a short 1600 × 600: six tabs fill the window to the pixel.
    for (const [width, height] of [[1920, 1040], [1440, 860], [1280, 760], [1600, 600]] as const) {
      const window = windowAt(width, height);
      expect(barAt(window, 6)).toBeCloseTo(window, 9);
      expect(tabAt(window)).toBeGreaterThan(least);
    }
    // Fewer open: the same width each, + beside the last, short of the window's edge.
    expect(tabAt(windowAt(1920, 1040))).toBeCloseTo((windowAt(1920, 1040) - pill * 2 - gap * 7) / 6, 9);
    expect(barAt(windowAt(1920, 1040), 3)).toBeLessThan(windowAt(1920, 1040));
    // The smallest window Write-ist opens: the tabs stop at their least width, and the strip scrolls inside the window.
    const smallest = windowAt(560, 420);
    expect(tabAt(smallest)).toBe(least);
    expect(barAt(smallest, 6)).toBeGreaterThan(smallest);
    expect(strip).toContain("overflow-x: auto");
    expect(rule(NOTES, ".notes-tab")).toContain("flex: none");
  });

  it("scrolls its tabs sideways with no scrollbar, and never wraps them", () => {
    expect(strip).toContain("overflow-x: auto");
    expect(strip).toContain("overflow-y: hidden");
    expect(strip).toContain("scrollbar-width: none");
    expect(rule(NOTES, ".notes-tabs::-webkit-scrollbar")).toContain("display: none");
    expect(strip).not.toContain("flex-wrap");
    expect(tab).toContain("flex: none");
    // Room for the pills' shadows, taken back so the bar keeps its height.
    expect(strip).toContain("padding: var(--space-notes-tab-shadow) 0");
    expect(strip).toContain("margin: calc(var(--space-notes-tab-shadow) * -1) 0");
  });

  it("draws the folder, the tabs and + as the app's pills, the note in front in the accent", () => {
    for (const each of [pill, tab]) {
      expect(each).toContain("background: var(--colour-raised)");
      expect(each).toContain("border: var(--rule-thin) solid var(--colour-border-strong)");
      expect(each).toContain("border-radius: var(--radius-float)");
      expect(each).toContain("box-shadow: var(--shadow-float)");
      expect(each).toContain("height: var(--size-notes-bar)");
    }
    expect(token("--size-notes-bar")).toBe("var(--size-pill)");
    expect(rule(NOTES, '.notes-tab[aria-selected="true"]')).toContain("color: var(--colour-accent)");
  });

  it("dims every tab but the note in front, and brings one back while the pointer or the keys are on it (pre-MVP polish, 2026-12-03)", () => {
    const behind = rule(NOTES, '.notes-tab:not([aria-selected="true"])');
    expect(behind).toContain("color: var(--colour-notes-tab-behind)");
    expect(behind).toContain("background: var(--colour-notes-tab-behind-fill)");
    expect(behind).toContain("border-color: var(--colour-border)");
    // Only a colour: the tab keeps its size and place.
    expect(behind).not.toMatch(/width|height|padding|margin|opacity/);
    const lit = rule(NOTES, '.notes-tab:not([aria-selected="true"]):hover, .notes-tab:not([aria-selected="true"]):focus-visible');
    expect(lit).toContain("color: var(--colour-text)");
    expect(lit).toContain("background: var(--colour-raised)");
    // The note in front is as it was.
    expect(rule(NOTES, '.notes-tab[aria-selected="true"]')).toContain("color: var(--colour-accent)");
    expect(token("--colour-notes-tab-behind")).toMatch(/^color-mix\(in srgb, var\(--colour-faint\) \d+%, var\(--colour-base\)\)$/);
    expect(token("--colour-notes-tab-behind-fill")).toMatch(/^color-mix\(in srgb, var\(--colour-raised\) \d+%, var\(--colour-base\)\)$/);
  });

  /**
   * Dimmed **noticeably more** (Noah, after trying #180, 2026-12-03), and then
   * further still the same evening ("clearly receding"): a tab behind is for
   * finding, not for reading, so its name sits between 2.2 and 2.5 to 1
   * against its fill — below the 3:1 WCAG asks of the parts of a control, by
   * the owner's choice, because the pointer or the keys on a tab bring it back
   * to a pill's full look. It was 4.9:1, then 3.2:1. In every theme the tokens
   * set (each `:root` block with a desk colour), the dark one's values
   * standing in for any a theme leaves out.
   */
  it("dims a tab behind to between 2.2 and 2.5 to 1 against its fill, and hover or the keys bring it back to full, in every theme", () => {
    const share = (name: string): number => Number(/(\d+)%/.exec(token(name))![1]) / 100;
    const blocks = [...tokens.matchAll(/(:root[^{]*)\{([^}]*--colour-base:[^}]*)\}/g)];
    expect(blocks.length).toBeGreaterThan(0);
    // What hover and the keys put on a tab behind: a pill's own ink and fill.
    const lit = rule(NOTES, '.notes-tab:not([aria-selected="true"]):hover, .notes-tab:not([aria-selected="true"]):focus-visible');
    expect(lit).toContain("color: var(--colour-text)");
    expect(lit).toContain("background: var(--colour-raised)");
    for (const block of blocks) {
      const hex = (name: string): string => {
        const own = new RegExp(`${name}:\\s*(#[0-9a-f]{6});`, "i").exec(block[2]!);
        if (own !== null) return own[1]!;
        const value = token(name);
        const named = /^var\((--[\w-]+)\)$/.exec(value);
        return named === null ? value : hex(named[1]!);
      };
      const fill = mixHex(hex("--colour-raised"), hex("--colour-base"), share("--colour-notes-tab-behind-fill"));
      const ink = mixHex(hex("--colour-faint"), hex("--colour-base"), share("--colour-notes-tab-behind"));
      const theme = block[1]!.trim();
      expect(contrast(ink, fill), theme).toBeGreaterThanOrEqual(2.2);
      expect(contrast(ink, fill), theme).toBeLessThanOrEqual(2.5);
      // Hover and the keys bring it back to a pill's full text: 4.5:1 and more.
      expect(contrast(hex("--colour-text"), hex("--colour-raised")), theme).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("greys + while six tabs are open, as an unavailable button is greyed elsewhere", () => {
    expect(rule(NOTES, ".notes-bar__pill:disabled")).toContain("opacity: var(--opacity-unavailable)");
    expect(rule(NOTES, ".notes-bar__pill:hover:not(:disabled), .notes-bar__pill:focus-visible, .notes-bar__pill[aria-expanded=\"true\"]")).toContain(
      "color: var(--colour-text)",
    );
  });
});

describe("Plan's grid, a steady field of dots", () => {
  const grid = rule(PLAN, ".plan__grid");
  const dots = rule(PLAN, ".plan__dots");
  const column = rule(PLAN, ".plan__dot-column");

  it("is drawn as dots at the squares' corners, a column of them on every edge, not as lines", () => {
    expect(grid).not.toContain("gradient");
    expect(dots).toContain("z-index: var(--layer-plan-dots)");
    expect(dots).toContain("pointer-events: none");
    expect(column).toContain("left: calc(var(--dot-cell) * var(--size-plan-cell) - var(--size-plan-dot) / 2)");
    expect(column).toContain("width: var(--size-plan-dot)");
    expect(column).toContain("background-image: var(--image-plan-dot)");
    expect(column).toContain("background-size: 100% var(--size-plan-cell)");
    expect(column).toContain("background-position: 0 calc(var(--size-plan-dot) / -2)");
    expect(token("--image-plan-dot")).toBe(
      "linear-gradient( to bottom, var(--colour-plan-dot) var(--size-plan-dot), transparent var(--size-plan-dot) )",
    );
    expect(tokens).not.toContain("--colour-plan-line");
  });

  it("draws every dot the same: a whole number of pixels, centred by a whole one, in an opaque colour", () => {
    const size = pixels("--size-plan-dot");
    expect(Number.isInteger(size)).toBe(true);
    expect(Number.isInteger(size / 2)).toBe(true);
    expect(Number.isInteger(pixels("--size-plan-cell"))).toBe(true);
    // Mixed with the board's own colour, never with transparent.
    expect(token("--colour-plan-dot")).toMatch(/^color-mix\(in srgb, var\(--colour-[\w-]+\) \d+%, var\(--colour-raised\)\)$/);
  });

  it("is quieter than the beat lines and the end of the target (Noah, 2026-11-23)", () => {
    const share = (name: string) => Number(/ (\d+)%, var\(--colour-raised\)\)$/.exec(token(name))![1]);
    expect(share("--colour-plan-dot")).toBeLessThanOrEqual(25);
    expect(share("--colour-plan-dot")).toBeLessThan(share("--colour-plan-beat"));
    expect(token("--colour-plan-end")).toBe("var(--colour-faint)");
  });

  it("puts every card over the dots and the lines, so nothing of the grid is drawn on one", () => {
    const layer = (name: string) => Number(token(name));
    expect(layer("--layer-plan-dots")).toBeLessThan(layer("--layer-plan-lines"));
    expect(layer("--layer-plan-lines")).toBeLessThan(layer("--layer-plan-cards"));
    expect(layer("--layer-plan-cards")).toBeLessThan(layer("--layer-plan-drag"));
    expect(rule(PLAN, ".plan__card")).toContain("z-index: var(--layer-plan-cards)");
    expect(rule(PLAN, '.plan__card[data-dragging="true"]')).toContain("z-index: var(--layer-plan-drag)");
    // The layers are the board's own, so they share one stacking context: the
    // grid is not one, or the lines beside it could not go between its dots and its cards.
    expect(rule(PLAN, ".plan__surface")).toContain("isolation: isolate");
    expect(grid).not.toMatch(/isolation|z-index/);
    // Opaque: a card's face and edge are mixed from opaque colours only.
    expect(rule(PLAN, ".plan__card")).not.toMatch(/transparent|opacity/);
  });

  it("does not see-through a dragged card, so the grid under it never shows", () => {
    expect(rule(PLAN, '.plan__card[data-dragging="true"]')).not.toContain("opacity");
    expect(tokens).not.toContain("--opacity-plan-drag");
  });

  it("draws the beats and the end of the target over exactly the span of a column of dots, so each is dead centre on it", () => {
    // The one rule that makes it so: a line is a dot wide, and starts half a dot before the edge, as the column does.
    expect(token("--size-plan-line")).toBe("var(--size-plan-dot)");
    const beat = rule(PLAN, ".plan__beat");
    expect(beat).toContain("left: calc(var(--beat-cell) * var(--size-plan-cell) - var(--size-plan-line) / 2)");
    expect(beat).toContain("border-left: var(--size-plan-line) dashed var(--colour-plan-beat)");
    expect(beat).toContain("width: 0");
    expect(beat).toContain("z-index: var(--layer-plan-lines)");
    const end = rule(PLAN, ".plan__end");
    expect(end).toContain("left: calc(var(--plan-length) * var(--size-plan-cell) - var(--size-plan-line) / 2)");
    expect(end).toContain("width: var(--size-plan-line)");
    expect(end).toContain("background: var(--colour-plan-end)");
    expect(end).toContain("z-index: var(--layer-plan-lines)");
    expect(end).not.toContain("border");
    expect(token("--colour-plan-beat")).toContain("var(--colour-raised)");
    expect(token("--colour-plan-beat")).not.toContain("transparent");
  });
});

describe("Plan's grid panel, placed", () => {
  it("is as far below the workspace bar as it is from the window's left and right, by one token", () => {
    // The sides: Plan's host is held to the room, and nothing inside adds to it.
    expect(rule(PLAN, '.workspace[data-workspace="plan"]')).toContain("padding: 0 var(--space-plan-edge)");
    expect(rule(PLAN, ".plan__board")).not.toMatch(/margin/);
    // The top: the bar's top margin, the bar, then the same room.
    expect(rule(PLAN, ".plan-desk")).toContain("padding: var(--space-plan-top) 0 var(--space-desk-edge)");
    expect(token("--space-plan-top")).toBe("calc(var(--space-desk-edge) + var(--size-pill) + var(--space-plan-edge))");
    expect(rule("style/editor.css", ".workspace-bar")).toContain("top: var(--space-desk-edge)");
    expect(rule("style/editor.css", ".workspace-bar__pill")).toContain("height: var(--size-pill)");
    // Worked through: the bar's foot is at 44px, the panel's top at 60px; 16px, as at each side.
    const barFoot = pixels("--space-desk-edge") + pixels("--size-pill");
    const top = barFoot + pixels("--space-plan-edge");
    expect(top - barFoot).toBe(pixels("--space-plan-edge"));
    expect(pixels("--space-plan-edge")).toBe(16);
  });
});

describe("Plan's open cards, beside the Structure button", () => {
  const panel = rule(PLAN, ".plan__panel");
  const under = rule(PLAN, ".plan__under");
  const desk = rule(PLAN, ".plan-desk");

  it("sits right of the Structure button, as far from it as the button is from the window's edge, and as far under the grid", () => {
    // Side by side, the gap between them the window's edge's room.
    expect(under).toContain("display: flex");
    expect(under).toContain("gap: var(--space-plan-edge)");
    expect(rule(PLAN, '.workspace[data-workspace="plan"]')).toContain("padding: 0 var(--space-plan-edge)");
    // Both hang from the top of the row, so both are the desk's gap under the grid.
    expect(desk).toContain("gap: var(--space-plan-edge)");
    expect(rule(PLAN, ".plan__controls")).toContain("align-self: flex-start");
    expect(panel).toContain("top: 0");
    // The first place (0) is the slot's own left edge.
    expect(panel).toMatch(/left: calc\(var\(--plan-position\) \* /);
    expect(rule(PLAN, ".plan__card-slot")).toContain("position: relative");
  });

  it("grows down with its description to the bottom pills' margin and no further, and then scrolls inside, with no scrollbar", () => {
    // The desk fills the workspace and its content never sizes it: its foot is the bottom pills' margin.
    expect(desk).toContain("container-type: size");
    expect(desk).toMatch(/padding: [^;]* var\(--space-desk-edge\)/);
    expect(rule("style/editor.css", ".pills")).toContain("bottom: var(--space-desk-edge)");
    // The row takes what the grid leaves, and the card is at most as tall as the row.
    expect(under).toContain("flex: 1 1 0");
    expect(under).toContain("min-height: 0");
    expect(panel).toContain("max-height: 100%");
    expect(panel).toContain("position: absolute");
    // As tall as what is written: the field and an unseen copy of its text share one cell.
    const box = rule(PLAN, ".plan__description-box");
    expect(box).toContain("display: grid");
    expect(box).toContain("flex: 0 1 auto");
    expect(box).toContain("min-height: 0");
    const shared = rule(PLAN, ".plan__description, .plan__description-box::after");
    expect(shared).toContain("grid-area: 1 / 1");
    expect(shared).toContain("min-height: var(--size-plan-description)");
    expect(shared).toContain("white-space: pre-wrap");
    expect(rule(PLAN, ".plan__description-box::after")).toContain('content: attr(data-value) " "');
    expect(rule(PLAN, ".plan__description-box::after")).toContain("visibility: hidden");
    expect(rule(PLAN, ".plan__description")).toContain("resize: none");
  });

  it("scrolls the description in the field itself, the one scroller the wheel and the caret share, to its start and its end (round 2)", () => {
    // In round 1 the box scrolled, with the field shrunk to the visible height inside it: the wheel
    // slid the field away over blank room, and the caret scrolled the field where the wheel never reached.
    const box = rule(PLAN, ".plan__description-box");
    // The box only clips; its one row gives way to it, so the field is the visible height and holds the rest.
    expect(box).toContain("grid-template-rows: minmax(0, 1fr)");
    expect(box).toContain("overflow: clip");
    expect(box).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/);
    const field = rule(PLAN, ".plan__description");
    expect(field).toContain("height: 100%");
    expect(field).toContain("overflow-y: auto");
    expect(field).not.toMatch(/overflow(-y)?:\s*hidden/);
    // No scrollbar drawn.
    expect(field).toContain("scrollbar-width: none");
    expect(rule(PLAN, ".plan__description::-webkit-scrollbar")).toContain("display: none");
    // Nothing in code scrolls the box behind the field's back.
    expect(readFileSync(join(app, "workspaces", "plan", "plan.ts"), "utf8")).not.toMatch(/descriptionBox\.scroll/);
  });

  it("is compact, and wears the card's own face and edge", () => {
    expect(panel).toContain("padding: var(--space-tight)");
    expect(panel).toContain("background: var(--card-face)");
    expect(panel).toContain("border: var(--rule-thin) solid var(--card-edge)");
    expect(rule(PLAN, '.plan__panel[data-colour="blue"]')).toContain("--card-face: var(--colour-plan-card-blue)");
  });

  it("has three places side by side, each card compact, all three always fitting beside the Structure button", () => {
    expect(token("--count-plan-open-cards")).toBe(String(MOST_OPEN_CARDS));
    expect(MOST_OPEN_CARDS).toBe(3);
    expect(token("--space-plan-panels")).toBe("var(--space-plan-edge)");
    // The slot is three compact cards and their gaps wide, or the room beside the button where that is less.
    expect(rule(PLAN, ".plan__card-slot")).toContain(
      "max-width: calc( var(--measure-plan-panel) * var(--count-plan-open-cards) + var(--space-plan-panels) * (var(--count-plan-open-cards) - 1) )",
    );
    // Each card is a third of it less the gaps.
    expect(panel).toContain(
      "--plan-panel-width: calc((100% - var(--space-plan-panels) * (var(--count-plan-open-cards) - 1)) / var(--count-plan-open-cards))",
    );
    expect(panel).toContain("width: var(--plan-panel-width)");
    // A place is the card's own width and a gap along.
    expect(panel).toContain("left: calc(var(--plan-position) * (var(--plan-panel-width) + var(--space-plan-panels)))");
  });

  it("works each card's place out from the stylesheet itself: side by side, the normal gap between, inside the slot, at every window (round 4)", () => {
    // Worked through from the rules as written: the workspace less its sides, the Structure button and the gap
    // beside it is the room; the slot is that room or three compact cards and their gaps, whichever is less.
    const gap = pixels("--space-plan-edge");
    const ch = 0.6 * pixels("--size-body");
    const compact = 46 * ch;
    const button = 130;
    const slotRule = rule(PLAN, ".plan__card-slot");
    const leaving = rule(PLAN, '.plan__panel[data-leaving="true"]');
    const dragging = rule(PLAN, '.plan__panel[data-dragging="true"]');
    const roomAt = (window: number): number => window - gap * 2 - button - gap;
    for (const window of [1920, 1899, 1637, 1440, 1280, 1024, 882, 800, 560]) {
      const room = roomAt(window);
      const slot = Math.min(room, cssLength(declared(slotRule, "max-width"), { percent: room, ch }));
      const width = cssLength(declared(panel, "width"), { percent: slot, ch, local: panel });
      const lefts = [0, 1, 2].map((at) => cssLength(declared(panel, "left"), { percent: slot, ch, local: panel, position: at }));
      // The first beside the button, each next one its width and the normal gap along: never over another.
      expect(lefts[0]).toBe(0);
      for (const at of [1, 2]) expect(lefts[at]! - (lefts[at - 1]! + width)).toBeCloseTo(gap, 9);
      // All three inside the slot, and so inside the workspace.
      expect(lefts[2]! + width).toBeLessThanOrEqual(slot + 1e-9);
      expect(width).toBeGreaterThan(0);
      // Compact where three of that fit; a third of the room less the gaps where they do not.
      if (room >= compact * 3 + gap * 2) expect(width).toBeCloseTo(compact, 9);
      else expect(width).toBeCloseTo((room - gap * 2) / 3, 9);
      // Dragged, it is its place plus the drag; pushed out, its place plus the room's width.
      expect(cssLength(declared(dragging, "left"), { percent: slot, ch, local: panel, position: 1, drag: -37 })).toBeCloseTo(lefts[1]! - 37, 9);
      expect(cssLength(declared(leaving, "left"), { percent: slot, ch, local: panel, position: 2, room: window })).toBeCloseTo(lefts[2]! + window, 9);
    }
    // At 1920, the compact width: 414px with the body's 15px. At 1440 a third of the room less the gaps, 410px (round 1).
    const slotAt = (window: number): number => Math.min(roomAt(window), compact * 3 + gap * 2);
    expect(cssLength(declared(panel, "width"), { percent: slotAt(1920), ch, local: panel })).toBeCloseTo(414, 9);
    expect(cssLength(declared(panel, "width"), { percent: slotAt(1440), ch, local: panel })).toBeCloseTo(410, 9);
  });

  it("never nests a min() in a calc() for an open card, which WebKitGTK scales twice when the desktop's text is scaled (round 4)", () => {
    // Round 4: with the text scaled (the page zoomed 1.16), the place was `calc(n * (min(…) + gap))` and the
    // width `min(…)`. WebKitGTK scaled the nested min() a second time, so the places drifted from the widths:
    // measured on a 1200px slot, the third place at 940px, not 811px — the cards overlapped or stood apart.
    for (const selector of [".plan__panel", '.plan__panel[data-dragging="true"]', '.plan__panel[data-leaving="true"]']) {
      for (const property of ["left", "width"]) {
        const value = rule(PLAN, selector).includes(`${property}:`) ? expanded(declared(rule(PLAN, selector), property), panel) : "";
        expect(value).not.toMatch(/calc\([^]*\b(min|max|clamp)\(/);
      }
    }
  });

  it("slides a card to its new place, eased, and the pushed-out card off the window to the right, fading", () => {
    expect(panel).toContain(
      "transition: left var(--duration-plan-panel) var(--ease-plan-panel), opacity var(--duration-plan-panel) var(--ease-plan-panel)",
    );
    expect(token("--duration-plan-panel")).toBe("240ms");
    expect(token("--ease-plan-panel")).toMatch(/^cubic-bezier\(/);
    const leaving = rule(PLAN, '.plan__panel[data-leaving="true"]');
    expect(leaving).toContain(
      "left: calc(var(--plan-position) * (var(--plan-panel-width) + var(--space-plan-panels)) + var(--size-plan-room-width))",
    );
    expect(token("--size-plan-room-width")).toBe("100cqw");
    expect(leaving).toContain("opacity: var(--opacity-plan-panel-gone)");
    expect(token("--opacity-plan-panel-gone")).toBe("0");
    expect(leaving).toContain("pointer-events: none");
    // While dragged it follows the pointer at once, over the others; let go, it slides into its place.
    const dragging = rule(PLAN, '.plan__panel[data-dragging="true"]');
    expect(dragging).toContain("left: calc(var(--plan-position) * (var(--plan-panel-width) + var(--space-plan-panels)) + var(--plan-drag-x))");
    // It always has an offset, so that rule is never left without one: nothing at rest (round 2's snap to the first place).
    expect(panel).toContain("--plan-drag-x: var(--size-plan-panel-still)");
    expect(token("--size-plan-panel-still")).toBe("0px");
    expect(dragging).not.toMatch(/transition:[^;]*left/);
    expect(dragging).toContain("z-index: var(--layer-plan-panel-drag)");
    expect(sheet(PLAN)).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.plan__panel \{\s*transition: none;/);
  });

  it("places and slides an open card by left, never by transform, so WebKitGTK never draws it back at its old place", () => {
    // Round 3: slid by a transform, a card was handed to WebKitGTK's compositor, which drew one
    // frame at its old place as the slide ended — it arrived, jumped back, settled. Measured on
    // the screen's pixels: two or three such frames a run with transform, none with left.
    for (const selector of [".plan__panel", '.plan__panel[data-dragging="true"]', '.plan__panel[data-leaving="true"]']) {
      expect(rule(PLAN, selector)).not.toMatch(/(^|[\s;])transform:/);
      expect(rule(PLAN, selector)).not.toMatch(/transition:[^;]*transform/);
      expect(rule(PLAN, selector)).not.toContain("will-change");
    }
  });

  it("has a grip on its top edge, centred and faint, brighter under the pointer", () => {
    const grip = rule(PLAN, ".plan__panel-grip");
    expect(grip).toContain("justify-content: center");
    expect(grip).toContain("margin-top: calc(var(--space-tight) * -1)");
    expect(grip).toContain("color: var(--colour-plan-panel-grip)");
    expect(grip).toContain("cursor: grab");
    expect(token("--colour-plan-panel-grip")).toBe("var(--colour-faint)");
    expect(rule(PLAN, ".plan__panel-grip:hover")).toContain("color: var(--colour-plan-panel-grip-hover)");
    expect(token("--colour-plan-panel-grip-hover")).toBe("var(--colour-muted)");
  });

  it("draws the description a step quieter than the title", () => {
    // The card's own inks, never the theme's (pre-MVP polish, 2026-12-03).
    expect(rule(PLAN, ".plan__panel-title, .plan__description")).toContain("color: var(--colour-plan-card-ink)");
    expect(rule(PLAN, ".plan__description")).toContain("color: var(--colour-plan-description)");
    expect(rule(PLAN, ".plan__panel")).toContain("--colour-plan-description: var(--colour-plan-card-ink-muted)");
    expect(rule(PLAN, ".plan__panel-title::placeholder, .plan__description::placeholder")).toContain("color: var(--colour-plan-card-ink-faint)");
  });

  it("has a title and description with no box at rest, a hairline under the pointer, and a firmer edge while typed in", () => {
    const fields = rule(PLAN, ".plan__panel-title, .plan__description-box");
    expect(fields).toContain("background: transparent");
    expect(fields).toContain("border: var(--rule-thin) solid transparent");
    expect(rule(PLAN, ".plan__panel-title, .plan__description")).toContain("cursor: text");
    expect(rule(PLAN, ".plan__panel-title:hover, .plan__description-box:hover")).toContain("border-color: var(--colour-plan-field-edge)");
    expect(rule(PLAN, ".plan__panel-title:focus, .plan__description-box:focus-within")).toContain("background: var(--colour-plan-field-focus)");
    expect(rule(PLAN, ".plan__panel-title::placeholder, .plan__description::placeholder")).toContain("color: var(--colour-plan-card-ink-faint)");
  });

  it("has along its foot the palette at the left, the pages centred, and the trash at the right", () => {
    const foot = rule(PLAN, ".plan__panel-foot");
    expect(foot).toContain("display: grid");
    expect(foot).toContain("grid-template-columns: 1fr auto 1fr");
    expect(rule(PLAN, ".plan__palette")).toContain("justify-self: start");
    expect(rule(PLAN, ".plan__stepper")).toContain("justify-self: center");
    expect(rule(PLAN, ".plan__delete")).toContain("justify-self: end");
    expect(rule(PLAN, ".plan__delete:hover, .plan__delete:focus-visible")).toContain("color: var(--colour-alarm)");
  });

  it("offers nine colours, three by three, in a picker of Write-ist's own, each a token", () => {
    const menu = rule(PLAN, ".plan__palette-menu");
    expect(menu).toContain("display: grid");
    expect(menu).toContain("grid-template-columns: repeat(var(--count-plan-palette-columns), var(--size-plan-swatch))");
    expect(token("--count-plan-palette-columns")).toBe("3");
    expect(menu).toContain("position: absolute");
    expect(menu).toContain("z-index: var(--layer-menu)");
    // The menus' look: their ground, their edge, the float corner and shadow.
    expect(menu).toContain("background: var(--colour-raised)");
    expect(menu).toContain("border: var(--rule-menu) solid var(--colour-base)");
    expect(menu).toContain("box-shadow: var(--shadow-float)");
    expect(rule(PLAN, ".plan__palette-menu[hidden]")).toContain("display: none");
    // The same round swatch as before.
    const swatch = rule(PLAN, ".plan__swatch");
    expect(swatch).toContain("width: var(--size-plan-swatch)");
    expect(swatch).toContain("height: var(--size-plan-swatch)");
    expect(swatch).toContain("border-radius: var(--radius-round)");
    expect(pixels("--radius-round") * 2).toBeGreaterThanOrEqual(pixels("--size-plan-swatch"));
    // Nine named colours, each a token, each drawn on a card, the card panel and a swatch.
    for (const name of CARD_COLOURS) {
      expect(token(`--colour-plan-card-${name}`)).not.toBe("");
      if (name === "plain") continue;
      for (const kind of ["card", "panel", "swatch"]) {
        expect(rule(PLAN, `.plan__${kind}[data-colour="${name}"]`)).toContain(`--card-face: var(--colour-plan-card-${name})`);
      }
    }
    expect(rule(PLAN, ".plan__swatch")).toContain("background: var(--card-face)");
  });
});

/**
 * Plan's card colours are not the theme's (pre-MVP polish, 2026-12-03, Noah:
 * "Plan Workspace card colors to NOT be theme dependent"). Each card wears
 * one of nine fixed faces and a fixed ink, so it reads the same on any desk.
 */
describe("Plan's card colours, the same in every theme", () => {
  const face = (name: string): string => token(`--colour-plan-card-${name}`);
  const ink = token("--colour-plan-card-ink");
  const faint = token("--colour-plan-card-ink-faint");
  /** Every theme's desk and raised colours: each `:root` block of the tokens that sets them. */
  const themes = [...tokens.matchAll(/(:root[^{]*)\{([^}]*--colour-base:[^}]*)\}/g)].map((block) => ({
    selector: block[1]!.trim(),
    base: /--colour-base:\s*(#[0-9a-f]{6});/i.exec(block[2]!)![1]!,
    raised: /--colour-raised:\s*(#[0-9a-f]{6});/i.exec(block[2]!)![1]!,
  }));
  /** A light desk, gruvbox's own, standing for the light theme Settings says is coming. */
  const LIGHT = { selector: "light (to come)", base: "#fbf1c7", raised: "#f2e5bc" };

  it("is a fixed colour for each of the nine, and a fixed ink: no theme token in any of them", () => {
    for (const name of [...CARD_COLOURS.map((each) => `--colour-plan-card-${each}`), "--colour-plan-card-ink", "--colour-plan-card-ink-muted", "--colour-plan-card-ink-faint", "--colour-plan-card-shade"]) {
      expect(token(name), name).toMatch(/^#[0-9a-f]{6}$/i);
    }
    // The old tints over the theme's grey are gone.
    expect(tokens).not.toMatch(/--mix-plan-card|--colour-plan-(yellow|plain|sand|orange|red|purple|blue|aqua|green):/);
    expect(themes.length).toBeGreaterThan(0);
  });

  it("draws a card, its open panel and a swatch from the face and the ink alone", () => {
    for (const kind of ["card", "panel"]) {
      const drawn = rule(PLAN, `.plan__${kind}`);
      expect(drawn).toContain("--card-face: var(--colour-plan-card-plain)");
      expect(drawn).toContain("background: var(--card-face)");
      expect(drawn).toContain("--card-edge: color-mix(in srgb, var(--card-face) 75%, var(--colour-plan-card-ink))");
      expect(drawn).not.toMatch(/--colour-(overlay|raised|base|border|text|muted|faint)\b/);
    }
    expect(rule(PLAN, ".plan__card")).toContain("color: var(--colour-plan-card-ink)");
    // On the open card, what was the theme's ink is the card's.
    const panel = rule(PLAN, ".plan__panel");
    expect(panel).toContain("color: var(--colour-plan-card-ink)");
    expect(panel).toContain("--colour-plan-description: var(--colour-plan-card-ink-muted)");
    expect(panel).toContain("--colour-plan-panel-grip: var(--colour-plan-card-ink-faint)");
    expect(panel).toContain("--colour-plan-panel-grip-hover: var(--colour-plan-card-ink)");
    expect(rule(PLAN, ".plan__panel-title, .plan__description")).toContain("color: var(--colour-plan-card-ink)");
    expect(rule(PLAN, ".plan__panel-title::placeholder, .plan__description::placeholder")).toContain("color: var(--colour-plan-card-ink-faint)");
  });

  it.each(CARD_COLOURS)("puts its ink and its quieter ink on %s at 4.5:1 or more, and its faint ink (hints) at 3:1 or more", (name) => {
    expect(contrast(ink, face(name))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("--colour-plan-card-ink-muted"), face(name))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("--colour-plan-card-ink-muted"), face(name))).toBeLessThan(contrast(ink, face(name)));
    expect(contrast(faint, face(name))).toBeGreaterThanOrEqual(3);
  });

  it("keeps the nine apart from one another, to any eye, and with the two commonest colour blindnesses", () => {
    const pairs = CARD_COLOURS.flatMap((one, at) => CARD_COLOURS.slice(at + 1).map((other) => [one, other] as const));
    const least = (vision: Vision): number => Math.min(...pairs.map(([one, other]) => distance(face(one), face(other), vision)));
    expect(least("normal")).toBeGreaterThanOrEqual(19);
    expect(least("deuteranopia")).toBeGreaterThanOrEqual(9);
    expect(least("protanopia")).toBeGreaterThanOrEqual(9);
  });

  it("stands out from the desk in every theme, dark and light, where its edge and shadow do the rest", () => {
    for (const theme of [...themes, LIGHT]) {
      for (const name of CARD_COLOURS) {
        const apart = Math.max(contrast(face(name), theme.base), contrast(face(name), theme.raised));
        expect(apart, `${name} on ${theme.selector}`).toBeGreaterThanOrEqual(1.3);
        expect(distance(face(name), theme.base), `${name} on ${theme.selector}`).toBeGreaterThanOrEqual(10);
      }
    }
  });
});
