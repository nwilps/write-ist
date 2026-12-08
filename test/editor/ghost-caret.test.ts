/**
 * **No ghost carets** (Noah, 2026-12-07): holding an arrow key left still,
 * unblinking copies of the caret along its path.
 *
 * WebKit paints over the caret's old place only when the caret's box on screen
 * changed since it was last drawn (`FrameSelection::recomputeCaretRect`). So a
 * move that the paper scrolls by exactly as far, leaving the caret where it was
 * on screen, leaves the old caret painted in the paper. jsdom paints nothing,
 * so what is held here is the trigger: after each frame, wherever the caret has
 * moved in the text, it is not back within a pixel of where it was last drawn.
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
import { caretScrolling, scrollCaretIntoView } from "../../app/src/workspaces/editor/caret-margin.ts";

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
    // The webview keeps a scroll position in whole pixels.
    scrollTop: { get: () => top, set: (value: number) => (top = Math.max(0, Math.round(value))) },
  });
  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, VISIBLE);
  const doc = schema.node("doc", null, Array.from({ length: lines }, () => schema.node("paragraph", null, [schema.text("A line of invented prose.")])));
  const view = new EditorView(scroller, {
    state: EditorState.create({ doc }),
    ...caretScrolling({ fade: FADE, line, visible: VISIBLE }),
  });
  views.push(view);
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
  const caretTo = (index: number): void => {
    const pos = view.state.doc.child(0).nodeSize * index + 5;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
    scrollCaretIntoView(view);
  };
  const caretTop = (): number => view.coordsAtPos(view.state.selection.head).top;
  return { caretTo, caretTop, lineOf: () => lineOf(view.state.selection.head) };
}

/**
 * Move the caret down `step` lines a press, `perFrame` presses a frame, for
 * `frameCount` frames, and answer where it was on screen after each frame.
 */
function hold(line: number, step: number, perFrame: number, frameCount: number) {
  const { caretTo, caretTop, lineOf } = paper(2000, line);
  // Down from the top of the script; Up from far down it, the caret near the window's foot.
  caretTo(step > 0 ? 1 : 1800);
  frame();
  const drawn: { line: number; top: number }[] = [];
  for (let at = 0; at < frameCount; at++) {
    for (let press = 0; press < perFrame; press++) caretTo(lineOf() + step);
    frame();
    drawn.push({ line: lineOf(), top: caretTop() });
  }
  return drawn;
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

describe("the room kept below the caret", () => {
  it("is a whole line or more past the trigger at any zoom, so the next line's move does not scroll again", () => {
    for (const zoom of [0.8, 1, 1.1, 1.27, 1.3, 1.6446]) {
      const line = 16 * zoom;
      const { scrollMargin, scrollThreshold } = caretScrolling({ fade: FADE, line, visible: VISIBLE });
      expect(scrollMargin.bottom - scrollThreshold.bottom, `at ${zoom}`).toBeGreaterThanOrEqual(line);
    }
  });
});
