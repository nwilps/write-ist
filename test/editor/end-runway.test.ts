/**
 * **The runway at the end of the manuscript** (Noah, 2026-12-07): on the
 * manuscript's last line the line is kept no lower than two-thirds of the way
 * down the window above the bottom fade, with blank paper below it; anywhere
 * else the usual seven-line margin is all there is, and leaving the last line
 * moves nothing.
 *
 * The rule's numbers, and then the rule on a real ProseMirror view, one line
 * to a paragraph, with the window's geometry given as WebKit gives it.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Schema } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
  caretScrolling,
  END_OF_MANUSCRIPT_SHARE,
  endRunway,
  keepCaretRoom,
  scrollCaretIntoView,
  scrollFor,
} from "../../app/src/workspaces/editor/caret-margin.ts";

const FADE = 72;
const LINE = 16;

describe("the runway's numbers", () => {
  it("keeps the last line two-thirds of the way down", () => {
    expect(END_OF_MANUSCRIPT_SHARE).toBe(2 / 3);
  });

  it("is the fade and a third of the window above it, on a laptop's window and a television's", () => {
    // 820 tall: two-thirds of the 748 above the fade is 498.67, so 321.33 below, up to a whole pixel.
    expect(endRunway({ fade: FADE, line: LINE, visible: 820 })).toBe(322);
    // 2160 tall: two-thirds of 2088 is 1392, so 768 below.
    expect(endRunway({ fade: FADE, line: LINE, visible: 2160 })).toBe(768);
    // The same share of any window: the line's foot two-thirds of the way down what is above the fade.
    for (const visible of [600, 820, 1080, 1440, 2160]) {
      const foot = visible - endRunway({ fade: FADE, line: LINE, visible });
      expect(Math.abs(foot - (2 / 3) * (visible - FADE))).toBeLessThan(1);
    }
  });

  it("is more room than the usual margin on any window but a tiny one", () => {
    for (const visible of [400, 600, 820, 1080, 2160]) {
      const usual = caretScrolling({ fade: FADE, line: LINE, visible }).scrollMargin.bottom;
      expect(endRunway({ fade: FADE, line: LINE, visible })).toBeGreaterThan(usual);
    }
  });
});

describe("how far the paper moves on the last line", () => {
  const window = { start: 0, end: 820 };
  const runway = endRunway({ fade: FADE, line: LINE, visible: 820 });
  const usual = caretScrolling({ fade: FADE, line: LINE, visible: 820 });
  const end = { threshold: runway, margin: runway };
  const lineAt = (start: number) => ({ start, end: start + LINE });
  const move = (start: number, foot?: typeof end) =>
    scrollFor(lineAt(start), window, usual.scrollThreshold.top, usual.scrollMargin.top, foot ?? { threshold: usual.scrollThreshold.bottom, margin: usual.scrollMargin.bottom });

  it("moves the last line up to two-thirds of the way down, and only that far", () => {
    // The line's foot at 600, low on the window but inside the usual margin.
    expect(move(584)).toBe(0);
    expect(move(584, end)).toBe(600 - (820 - runway));
    // Its foot ends at 498, two-thirds of the way down the 748 above the fade.
    expect(600 - move(584, end)).toBe(498);
  });

  it("leaves a last line above two-thirds of the way down where it is: a jump that centred it is not undone", () => {
    expect(move(402, end)).toBe(0);
    expect(move(300, end)).toBe(0);
  });

  it("does not move again once the line is there, nor for the line above it when the caret leaves the last line", () => {
    const landed = 820 - runway - LINE;
    expect(move(landed, end)).toBe(0);
    expect(move(landed - LINE)).toBe(0);
    // And back down onto it: nothing to do.
    expect(move(landed, end)).toBe(0);
  });

  it("on a short window stops at the middle: the line is never pushed off the top", () => {
    for (const visible of [120, 200, 300]) {
      const short = { start: 0, end: visible };
      const room = endRunway({ fade: FADE, line: LINE, visible });
      const { scrollThreshold, scrollMargin } = caretScrolling({ fade: FADE, line: LINE, visible });
      const low = { start: visible - LINE, end: visible };
      const moved = scrollFor(low, short, scrollThreshold.top, scrollMargin.top, { threshold: room, margin: room });
      // At most to the middle of the window, and never above its top.
      expect(low.start - moved).toBeGreaterThanOrEqual((visible - LINE) / 2 - 0.5);
      expect(low.start - moved).toBeGreaterThan(0);
    }
  });
});

const schema = new Schema({
  nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*", toDOM: () => ["p", 0] }, text: {} },
});
const TEXT = "A line of invented prose.";

describe("on the paper", () => {
  const views: EditorView[] = [];
  beforeEach(() => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 0);
  });
  afterEach(() => {
    for (const view of views.splice(0)) view.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  /** A script of `lines` one-line paragraphs in a window 820 tall, the caret's room kept as the Editor keeps it. */
  function paper(lines: number) {
    const scroller = document.createElement("div");
    scroller.style.overflowY = "auto";
    document.body.append(scroller);
    let top = 0;
    const height = 1000 + lines * LINE;
    Object.defineProperties(scroller, {
      clientHeight: { value: 820 },
      scrollTop: { get: () => top, set: (value: number) => (top = Math.min(height - 820, Math.max(0, Math.round(value)))) },
    });
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 820);
    const doc = schema.node("doc", null, Array.from({ length: lines }, () => schema.node("paragraph", null, [schema.text(TEXT)])));
    const view = new EditorView(scroller, { state: EditorState.create({ doc }) });
    views.push(view);
    keepCaretRoom(view, { fade: FADE, line: LINE, visible: 820 });
    const lineOf = (pos: number): number => view.state.doc.resolve(pos).index(0);
    view.coordsAtPos = (pos: number) => {
      const y = 96 + lineOf(pos) * LINE - top;
      return { top: y, bottom: y + LINE, left: 100, right: 101 };
    };
    /** The caret on `index`'s line, and the paper keeping it in view as the Editor does. */
    const caretTo = (index: number, offset = 5): void => {
      const pos = (TEXT.length + 2) * index + 1 + offset;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
      scrollCaretIntoView(view);
    };
    return { caretTo, foot: () => view.coordsAtPos(view.state.selection.head).bottom, scrollTop: () => top, scrollTo: (to: number) => (top = to) };
  }

  it("arrowing down onto the last line lifts it to two-thirds of the way down; the lines before keep the usual margin", () => {
    const { caretTo, foot } = paper(300);
    for (let line = 1; line < 299; line++) {
      caretTo(line);
      // The usual rule: seven lines and the fade clear of the foot, 820 - 72 - 7 × 16.
      expect(foot()).toBeLessThanOrEqual(820 - 72 - 7 * LINE);
    }
    expect(foot()).toBeGreaterThan(498);
    caretTo(299);
    expect(foot()).toBe(498);
  });

  it("typing at the very end keeps the last line there", () => {
    const { caretTo, foot } = paper(300);
    caretTo(299, TEXT.length);
    expect(foot()).toBe(498);
  });

  it("leaving the last line, and coming back to it, moves nothing", () => {
    const { caretTo, scrollTop } = paper(300);
    caretTo(299);
    const there = scrollTop();
    for (const line of [298, 297, 298, 299, 298, 299]) {
      caretTo(line);
      expect(scrollTop()).toBe(there);
    }
  });

  it("does not undo a jump that centred the last line", () => {
    const { caretTo, scrollTop, scrollTo, foot } = paper(300);
    caretTo(299);
    // Centred, as a scene chosen in the panel leaves it: its middle at 410.
    scrollTo(scrollTop() + (foot() - LINE / 2 - 410));
    const centred = scrollTop();
    caretTo(299, 9);
    expect(scrollTop()).toBe(centred);
  });

  it("moves nothing on a short script whose last line is already above two-thirds of the way down", () => {
    const { caretTo, scrollTop } = paper(20);
    caretTo(19);
    expect(scrollTop()).toBe(0);
  });
});
