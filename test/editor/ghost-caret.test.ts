/**
 * **No ghost carets** (Noah, 2026-12-07 and 2026-12-08): holding Down left
 * still, unblinking copies of the caret along its path.
 *
 * WebKit paints over the caret's old place only when the caret's box on screen
 * changed since it was last drawn (`FrameSelection::recomputeCaretRect`). So a
 * move that the paper scrolls by exactly as far, leaving the caret where it was
 * on screen, leaves the old caret painted in the paper. jsdom paints nothing,
 * so what is held here is the trigger: no scroll the caret makes is within a
 * pixel of a whole number of lines, which a caret moving up or down its text
 * always moves by, so none can leave it where it was drawn, whenever the
 * webview draws. And, as a consequence, after each frame, wherever the caret has
 * moved in the text, it is not back within a pixel of where it was.
 *
 * The paper is a real ProseMirror view, one line to a paragraph, with the
 * window's geometry given as WebKit gives it: the caret measured in the
 * window's pixels, and a scroll position that is a whole number of pixels.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Schema } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
  caretScrolling,
  glideTo,
  keepCaretRoom,
  landClear,
  scrollCaretIntoView,
  stopGlide,
} from "../../app/src/workspaces/editor/caret-margin.ts";

const schema = new Schema({
  nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*", toDOM: () => ["p", 0] }, text: {} },
});

/** The window the paper scrolls in, in pixels. */
const VISIBLE = 768;
const FADE = 72;

let frames: FrameRequestCallback[] = [];
const views: EditorView[] = [];

beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
});

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** One frame: its callbacks, then the webview draws. */
function frame(): void {
  const now = frames.splice(0);
  for (const callback of now) callback(0);
}

/** A script of `lines` one-line paragraphs, `line` pixels apart, in a window that scrolls. */
function paper(lines: number, line: number) {
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  document.body.append(scroller);
  let top = 0;
  Object.defineProperties(scroller, {
    clientHeight: { value: VISIBLE },
    // The webview keeps a scroll position in whole pixels, dropping the
    // fraction: 133009.9 is kept as 133009 (WebKitGTK, 2026-12-08).
    scrollTop: { get: () => top, set: (value: number) => (top = Math.max(0, Math.trunc(value))) },
  });
  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, VISIBLE);
  const doc = schema.node("doc", null, Array.from({ length: lines }, () => schema.node("paragraph", null, [schema.text("A line of invented prose.")])));
  const view = new EditorView(scroller, { state: EditorState.create({ doc }) });
  views.push(view);
  // As the Editor sets it up: the margins, and the line the scrolls keep clear of.
  keepCaretRoom(view, { fade: FADE, line, visible: VISIBLE });
  // The paragraph a position is in is the line it is drawn on, from the paper's top.
  const lineOf = (pos: number): number => view.state.doc.resolve(pos).index(0);
  view.coordsAtPos = (pos: number) => {
    const y = lineOf(pos) * line - top;
    return { top: y, bottom: y + line, left: 100, right: 101 };
  };
  /**
   * Put the caret on `index`'s line, as an arrow key does, and let the paper
   * keep it in view, as the Editor's `handleScrollToSelection` does (ProseMirror
   * asks that only of a view with the page's focus, which jsdom does not give).
   */
  const scrolls: number[] = [];
  const caretTo = (index: number): void => {
    const pos = view.state.doc.child(0).nodeSize * index + 5;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
    const from = top;
    scrollCaretIntoView(view);
    if (top !== from) scrolls.push(top - from);
  };
  const caretTop = (): number => view.coordsAtPos(view.state.selection.head).top;
  return { caretTo, caretTop, lineOf: () => lineOf(view.state.selection.head), scrolls, scroller, view };
}

/**
 * Move the caret down `step` lines a press, `perFrame` presses a frame, for
 * `frameCount` frames, and answer where it was on screen after each frame.
 */
function hold(line: number, step: number, perFrame: number, frameCount: number) {
  const { caretTo, caretTop, lineOf, scrolls } = paper(2000, line);
  // Down from the top of the script; Up from far down it, the caret near the window's foot.
  caretTo(step > 0 ? 1 : 1800);
  frame();
  const drawn: { line: number; top: number }[] = [];
  for (let at = 0; at < frameCount; at++) {
    for (let press = 0; press < perFrame; press++) caretTo(lineOf() + step);
    frame();
    drawn.push({ line: lineOf(), top: caretTop() });
  }
  return Object.assign(drawn, { scrolls });
}

/** The scrolls that were within a pixel of a whole number of `line`s. */
function wholeLines(scrolls: readonly number[], line: number): number[] {
  return scrolls.filter((scroll) => {
    const lines = Math.round(Math.abs(scroll) / line);
    return lines >= 1 && Math.abs(Math.abs(scroll) - lines * line) < 1;
  });
}

/**
 * The caret never went into the fade it was travelling towards, though it
 * travelled further than the window is tall: the paper moved to keep it.
 */
function keptInView(drawn: readonly { line: number; top: number }[], line: number, step: number): void {
  expect(Math.abs(drawn.at(-1)!.line - drawn[0]!.line) * line).toBeGreaterThan(VISIBLE);
  for (const { top } of drawn) {
    if (step > 0) expect(top + line).toBeLessThanOrEqual(VISIBLE - FADE);
    else expect(top).toBeGreaterThanOrEqual(FADE);
  }
}

/** The frames where the caret moved in the text and is drawn within a pixel of where it was. */
function ghosts(drawn: readonly { line: number; top: number }[]): number[] {
  return drawn.flatMap((now, at) => {
    const before = drawn[at - 1];
    return before !== undefined && before.line !== now.line && Math.abs(before.top - now.top) < 1 ? [at] : [];
  });
}

describe("the paper never scrolls the caret back where it was drawn", () => {
  it("holding Down on paper zoomed to 127%, where a line is not a whole number of pixels", () => {
    // The zoom the ghosts were first seen at in the real window: View ▸ Zoom's
    // widest step on an 1100px window. Every press moved the paper by exactly
    // the caret's line, so the caret stood still on screen.
    const line = 16 * 1.27;
    const drawn = hold(line, 1, 1, 120);
    keptInView(drawn, line, 1);
    expect(ghosts(drawn)).toEqual([]);
  });

  it("holding Down at 100%, with two presses in one frame", () => {
    // A held key on a busy webview: two presses before it draws.
    const drawn = hold(16, 1, 2, 120);
    keptInView(drawn, 16, 1);
    expect(ghosts(drawn)).toEqual([]);
  });

  it("Down Five Lines at 100%", () => {
    const drawn = hold(16, 5, 1, 60);
    keptInView(drawn, 16, 1);
    expect(ghosts(drawn)).toEqual([]);
  });

  it("holding Up at 127%, and Up Five Lines at 100%", () => {
    for (const [line, step] of [
      [16 * 1.27, -1],
      [16, -5],
    ] as const) {
      const drawn = hold(line, step, 1, 80);
      keptInView(drawn, line, step);
      expect(ghosts(drawn)).toEqual([]);
    }
  });
});

describe("no scroll the caret makes is a whole number of lines", () => {
  // Noah's laptop (Hyprland, Wayland) still had ghosts after the paper was kept
  // from putting the caret back where the webview was guessed to have drawn it.
  // Most scrolls were exactly two to five lines, and a frame with that many
  // presses in it left the caret where it was. Whatever the webview's timing,
  // a scroll that is no whole number of lines cannot.
  const zooms = [0.83, 0.91, 1, 1.12, 1.27, 1.3186, 1.6446, 1.7353, 1.9314];
  for (const [step, perFrame] of [
    [1, 1],
    [1, 2],
    [5, 1],
    [-1, 1],
    [-1, 2],
    [-5, 1],
  ] as const) {
    it(`${step > 0 ? "Down" : "Up"}${Math.abs(step) === 5 ? " Five Lines" : ""}, ${perFrame} a frame, at every zoom`, () => {
      for (const zoom of zooms) {
        const line = 16 * zoom;
        const held = hold(line, step, perFrame, 100);
        keptInView(held, line, step);
        expect(held.scrolls.length, `at ${zoom}`).toBeGreaterThan(10);
        expect(wholeLines(held.scrolls, line), `at ${zoom}`).toEqual([]);
        expect(ghosts(held), `at ${zoom}`).toEqual([]);
        for (const view of views.splice(0)) view.destroy();
        document.body.replaceChildren();
      }
    });
  }
});

describe("Down steps the way Up does", () => {
  // On `main`, at 144% (a line of 23.06 pixels), held Down moved the paper 23
  // pixels on every press and held Up 46 every other press (Noah's laptop's
  // window, 2026-12-08). The margin was rounded to a pixel below the line, and
  // the webview drops a scroll's fraction, which shortens one down and
  // lengthens one up: Down came a fraction short of its free press.
  const zooms = [0.83, 1, 1.12, 1.27, 1.3186, 1.4412, 1.6446, 1.9314];

  /** One press at a time, `step` lines each: the caret's move and the paper's for each press. */
  function presses(line: number, step: number, count: number): { caret: number; paper: number }[] {
    const { caretTo, caretTop, lineOf, scroller } = paper(2000, line);
    caretTo(step > 0 ? 1 : 1800);
    const moves: { caret: number; paper: number }[] = [];
    for (let press = 0; press < count; press++) {
      const from = { line: lineOf(), top: scroller.scrollTop };
      caretTo(lineOf() + step);
      moves.push({ caret: (lineOf() - from.line) * line, paper: scroller.scrollTop - from.top });
    }
    return moves;
  }

  for (const step of [1, -1]) {
    it(`after the paper moves for ${step > 0 ? "Down" : "Up"}, the next press is free, at every zoom`, () => {
      for (const zoom of zooms) {
        const line = 16 * zoom;
        const moves = presses(line, step, 120);
        const moved = moves.flatMap(({ paper }, at) => (paper !== 0 && at + 1 < moves.length ? [at] : []));
        expect(moved.length, `at ${zoom}`).toBeGreaterThan(20);
        for (const at of moved) expect(moves[at + 1]!.paper, `press ${at + 1} at ${zoom}`).toBe(0);
        // And the paper never moves as far as the caret did, so it never stands still on screen.
        for (const { caret, paper } of moves) if (paper !== 0) expect(Math.abs(paper - caret), `at ${zoom}`).toBeGreaterThanOrEqual(1);
        for (const view of views.splice(0)) view.destroy();
        document.body.replaceChildren();
      }
    });
  }

  it("as often as Up, and as far", () => {
    for (const zoom of zooms) {
      const line = 16 * zoom;
      // Counted from the first scroll, for the same number of presses each way.
      const [down, up] = [1, -1].map((step) => {
        const moves = presses(line, step, 200);
        const first = moves.findIndex(({ paper }) => paper !== 0);
        return moves.slice(first, first + 100).filter(({ paper }) => paper !== 0);
      });
      expect(Math.abs(down!.length - up!.length), `at ${zoom}`).toBeLessThanOrEqual(1);
      const mean = (moves: { paper: number }[]): number => moves.reduce((sum, { paper }) => sum + Math.abs(paper), 0) / moves.length;
      // Two lines a time, give or take the pixel kept off whole lines.
      for (const moves of [down!, up!]) expect(Math.abs(mean(moves) - 2 * line), `at ${zoom}`).toBeLessThan(2);
      for (const view of views.splice(0)) view.destroy();
      document.body.replaceChildren();
    }
  });
});

describe("the paper is painted again after the caret scrolls it", () => {
  /** How often the manuscript has been asked to paint again. */
  function repaints(view: EditorView): () => number {
    const toggle = vi.spyOn(view.dom, "toggleAttribute");
    return () => toggle.mock.calls.filter(([name]) => name === "data-repaint").length;
  }

  it("once, when an arrow moves the paper", () => {
    const { caretTo, view, scroller } = paper(2000, 16);
    const asked = repaints(view);
    // Down to the threshold: the paper has not moved, and nothing is painted.
    for (let line = 1; line < 100 && scroller.scrollTop === 0; line++) caretTo(line);
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(asked()).toBe(1);
    expect(view.dom.hasAttribute("data-repaint")).toBe(true);
  });

  it("not when the caret moves and the paper does not, as in typing mid-window", () => {
    const { caretTo, view, scroller } = paper(2000, 16);
    const asked = repaints(view);
    for (const line of [1, 2, 3, 4, 3, 2]) caretTo(line);
    expect(scroller.scrollTop).toBe(0);
    expect(asked()).toBe(0);
    expect(view.dom.hasAttribute("data-repaint")).toBe(false);
  });

  it("at most once a frame, however many scrolls came in it", () => {
    const { caretTo, lineOf, view, scroller } = paper(2000, 16);
    const asked = repaints(view);
    caretTo(60);
    caretTo(120);
    caretTo(180);
    expect(asked()).toBe(1);
    frame();
    const at = scroller.scrollTop;
    caretTo(lineOf() + 60);
    expect(scroller.scrollTop).not.toBe(at);
    expect(asked()).toBe(2);
    // Turned on and back off: each change of the outline is a paint.
    expect(view.dom.hasAttribute("data-repaint")).toBe(false);
  });

  it("not while a jump glides, which the caret leaves to it", () => {
    const { caretTo, view, scroller } = paper(2000, 16);
    scroller.scrollTo = () => {};
    const asked = repaints(view);
    glideTo(scroller, 5000);
    caretTo(300);
    expect(scroller.scrollTop).toBe(0);
    expect(asked()).toBe(0);
    stopGlide(scroller);
  });
});

describe("landClear", () => {
  /** A window that scrolls, in whole pixels, over `height` pixels of paper. */
  function scroller(at: number, height = 100_000): HTMLElement {
    const element = document.createElement("div");
    let top = at;
    const furthest = height - VISIBLE;
    Object.defineProperty(element, "scrollTop", {
      get: () => top,
      set: (value: number) => (top = Math.min(furthest, Math.max(0, Math.round(value)))),
    });
    return element;
  }

  it("scrolls the whole pixels asked, away from zero, when that is no whole number of lines", () => {
    const window = scroller(1000);
    landClear(window, 23.2, 16);
    expect(window.scrollTop).toBe(1024);
    landClear(window, -40.5, 16);
    expect(window.scrollTop).toBe(983);
  });

  it("goes past a whole number of lines by a pixel or more, either way", () => {
    for (const line of [16, 16 * 1.27, 16 * 1.9314]) {
      for (const lines of [1, 2, 3, 5]) {
        for (const way of [1, -1]) {
          const window = scroller(5000);
          landClear(window, way * lines * line, line);
          const moved = Math.abs(window.scrollTop - 5000);
          expect(Math.abs(moved - lines * line), `${lines} of ${line}, ${way}`).toBeGreaterThanOrEqual(1);
          expect(moved, `${lines} of ${line}, ${way}`).toBeLessThanOrEqual(lines * line + 2);
        }
      }
    }
  });

  it("keeps a screen pixel clear where the screen's pixels are the larger", () => {
    // Drawn at half scale, a page pixel is half a screen pixel: a scroll one
    // page pixel off two lines could still land on the caret's screen pixel.
    vi.spyOn(window, "devicePixelRatio", "get").mockReturnValue(0.5);
    for (const way of [1, -1]) {
      const window = scroller(5000);
      landClear(window, way * 32, 16);
      expect(Math.abs(Math.abs(window.scrollTop - 5000) - 32)).toBeGreaterThanOrEqual(2);
    }
  });

  it("at the paper's foot, where there is no further, stops there rather than short of it", () => {
    // 32 pixels to the foot: two lines of 16, exactly. A pixel short was made
    // up on the next keystroke, a jump of a pixel at the end of the manuscript;
    // the paper is painted again after this scroll instead (`repaintPaper`).
    const window = scroller(100_000 - VISIBLE - 32);
    landClear(window, 32, 16);
    expect(100_000 - VISIBLE - window.scrollTop).toBe(0);
  });

  it("does nothing for no move, or for a line it does not know", () => {
    const window = scroller(400);
    landClear(window, 0, 16);
    expect(window.scrollTop).toBe(400);
    landClear(window, 32, 0);
    expect(window.scrollTop).toBe(432);
  });
});

describe("the room kept below the caret", () => {
  it("is a whole line or more past the trigger at any zoom, so the next line's move does not scroll again", () => {
    for (const zoom of [0.8, 1, 1.1, 1.27, 1.3, 1.6446]) {
      const line = 16 * zoom;
      const { scrollMargin, scrollThreshold } = caretScrolling({ fade: FADE, line, visible: VISIBLE });
      expect(scrollMargin.bottom - scrollThreshold.bottom, `at ${zoom}`).toBeGreaterThanOrEqual(line);
    }
  });
});
