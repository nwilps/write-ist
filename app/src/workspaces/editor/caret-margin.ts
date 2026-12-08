/**
 * How far in from the window's top and bottom the caret is kept while the
 * writer types or moves with the arrows.
 *
 * ProseMirror's own default is a few pixels, which leaves the caret against the edge —
 * and here the edge is not the edge: the paper fades out over its last
 * `--size-paper-fade`, under the workspace bar at the top and the pills at the
 * foot. So the caret is kept clear of the fade and then seven lines further in,
 * the way other editors keep a margin of text around the line being written.
 * Not a typewriter: inside the margin, the paper does not move.
 *
 * In a window too short for that, the margin gives way to a third of what is
 * visible, so the caret always has the middle of the window to sit in.
 *
 * ## The runway at the end of the manuscript
 *
 * On the manuscript's last line the margin below is larger (Noah, 2026-12-07:
 * at the end the line sat low, with "no runway"). The line is kept no lower
 * than two-thirds of the way down the window above the bottom fade, so a third
 * of that is blank paper below it (`endRunway`), and the paper's foot is made
 * long enough to scroll that far (the Editor's `--paper-runway`). Still not a
 * typewriter: the paper moves only when the line is lower than that, and away
 * from the last line the usual margin is all there is. The room is always
 * there rather than grown while the caret is at the end, so leaving the last
 * line changes nothing on the paper and the window never jumps back.
 *
 * ## Why the caret is measured here and not by ProseMirror
 *
 * ProseMirror measures the far side of the caret. Where a line wraps, that is
 * the start of the next line while the caret is still drawn at the end of this
 * one, so the paper moved for a line the writer had not reached. This measures
 * the side the caret is on, and moves the paper at most once for it. *
 * ## Why the paper never puts the caret back where it was drawn
 *
 * Ghost carets (Noah, 2026-12-07): holding an arrow key left still, unblinking
 * copies of the caret along the path it had travelled, there until they were
 * scrolled away or the caret went back through them. WebKit draws the caret
 * into the paper and, when it moves, paints over where it was, but it skips
 * that when the caret is still in the same run of text and its box on screen
 * is the same as when last drawn (`FrameSelection::recomputeCaretRect`). A move
 * that the paper scrolls by exactly as far, the caret going down a line as the
 * paper goes up one, looks to it like no move, and the old caret is left
 * behind in the paper. That happened on every Down at a zoom whose line is not
 * a whole number of pixels, on Down Five Lines at any zoom, and whenever two
 * presses of a held key came in one frame. So a scroll here never leaves the
 * caret within a pixel of where the webview last drew it (`landClear`).
 */
import { Selection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

/** Lines of paper kept clear between the caret and the fade. */
export const COMFORT_LINES = 7;

/** Lines further in that the caret is left after the paper has moved. */
export const SETTLE_LINES = 1;

/**
 * How far down the window the manuscript's last line may sit: its foot no lower
 * than this share of the way from the window's top to where the bottom fade
 * begins.
 */
export const END_OF_MANUSCRIPT_SHARE = 2 / 3;

/** ProseMirror's own margin at the sides, which this leaves as it was. */
const SIDE_MARGIN = 5;

export interface Measures {
  /** The height of the paper fade, in pixels. */
  readonly fade: number;
  /** One line of the manuscript, in pixels. */
  readonly line: number;
  /** The height of the window the paper scrolls in, in pixels. */
  readonly visible: number;
}

/** The distance from the window's edge at which the paper starts to move, in pixels. */
export function caretMargin({ fade, line, visible }: Measures): number {
  const wanted = fade + COMFORT_LINES * line;
  return Math.round(Math.min(wanted, Math.max(fade, visible / 3)));
}

/**
 * The room kept below the manuscript's last line, from its foot to the
 * window's, in pixels: the fade and a third of the window above it
 * (`END_OF_MANUSCRIPT_SHARE`). Never less than the usual margin, and like it
 * stopped at the middle of a short window (`scrollFor`).
 */
export function endRunway({ fade, visible }: Measures): number {
  return Math.ceil(visible - END_OF_MANUSCRIPT_SHARE * Math.max(0, visible - fade));
}

/**
 * The view's `scrollThreshold`, `scrollMargin` and the room at the end of the
 * manuscript, for `measures`: set on the view, and the runway answered, which
 * the paper's foot must be at least as long as.
 */
export function keepCaretRoom(view: EditorView, measures: Measures): number {
  const scrolling = caretScrolling(measures);
  view.setProps(scrolling);
  const runway = Math.max(scrolling.scrollMargin.bottom, endRunway(measures));
  runways.set(view, runway);
  return runway;
}

const runways = new WeakMap<EditorView, number>();

/**
 * The view's `scrollThreshold` and `scrollMargin`. The threshold is where the
 * paper starts to move; the margin, a line further in, is where that leaves the
 * caret, so the next keystroke is not already on the trigger. The sides are left
 * alone.
 */
export function caretScrolling(measures: Measures): {
  readonly scrollMargin: { top: number; bottom: number; left: number; right: number };
  readonly scrollThreshold: { top: number; bottom: number; left: number; right: number };
} {
  const threshold = caretMargin(measures);
  // Up to the next whole pixel, never down: a margin that rounded down to less
  // than a line put the next line move back on the trigger, so at most zooms
  // every press moved the paper and the caret stood still on screen.
  const margin = threshold + Math.ceil(SETTLE_LINES * measures.line);
  return {
    scrollMargin: { top: margin, bottom: margin, left: SIDE_MARGIN, right: SIDE_MARGIN },
    scrollThreshold: { top: threshold, bottom: threshold, left: 0, right: 0 },
  };
}

/** A stretch of the window along one axis, in pixels. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** A threshold and the margin it leaves the caret at, at one edge of the window. */
export interface Edge {
  readonly threshold: number;
  readonly margin: number;
}

/**
 * How far the paper should move for a caret, along one axis: nothing while the
 * caret is inside the threshold, and otherwise enough to leave it at the margin.
 * `foot`, when given, is the edge at the end of the axis instead (the runway on
 * the manuscript's last line).
 *
 * Every distance stops at the middle of the window, so where a move leaves the
 * caret is never past the opposite threshold. That is what keeps a short window
 * from answering one scroll with another the other way.
 */
export function scrollFor(caret: Span, visible: Span, threshold: number, margin: number, foot: Edge = { threshold, margin }): number {
  const middle = Math.max(0, (visible.end - visible.start - (caret.end - caret.start)) / 2);
  const trigger = Math.min(threshold, middle);
  const landing = Math.min(margin, middle);
  let move = 0;
  if (caret.start < visible.start + trigger) move = caret.start - (visible.start + landing);
  else if (caret.end > visible.end - Math.min(foot.threshold, middle)) move = caret.end - (visible.end - Math.min(foot.margin, middle));
  // Less than a pixel is rounding in the measurement, not a caret that moved.
  return Math.abs(move) < 1 ? 0 : move;
}

/**
 * The view's `handleScrollToSelection`, and what puts the caret on screen when a
 * project opens. Answers whether it dealt with the selection; a selection that
 * is not text is left to ProseMirror.
 */
export function scrollCaretIntoView(view: EditorView): boolean {
  if (!(view.state.selection instanceof TextSelection)) return false;
  const scroller = scrollerOf(view.dom);
  if (scroller === undefined) return true;
  // A jump is already taking the caret's line to the middle of the window, well
  // clear of these margins; a move from here would stop it on the way.
  if (glides.has(scroller)) return true;
  const threshold = view.someProp("scrollThreshold");
  const margin = view.someProp("scrollMargin");
  if (typeof threshold !== "object" || typeof margin !== "object") return false;

  const caret = caretRect(view);
  const box = scroller.getBoundingClientRect();
  const runway = runways.get(view);
  const down = scrollFor(
    { start: caret.top, end: caret.bottom },
    { start: box.top, end: box.top + scroller.clientHeight },
    threshold.top,
    margin.top,
    runway !== undefined && onLastLine(view, caret) ? { threshold: runway, margin: runway } : { threshold: threshold.bottom, margin: margin.bottom },
  );
  // Up and down only: the paper never scrolls sideways (`centrePaper`).
  landClear(scroller, caret.top, down);
  return true;
}

/** Where the caret's top is: on screen, and in the paper (wherever it is scrolled). */
interface CaretPlace {
  readonly screen: number;
  readonly paper: number;
}

/**
 * Where the caret was when the webview last drew it, for each page (the
 * webview has one caret a page), and where it is now, to be drawn there in the
 * coming frame.
 */
const drawnAt = new WeakMap<Document, CaretPlace>();
const landedAt = new WeakMap<Document, CaretPlace>();

/**
 * Scroll `scroller` down by `down` for a caret whose top is at `top` on
 * screen, in whole pixels and away from zero, so the caret ends at its margin
 * or a little inside it, never short of it.
 *
 * And never leave a caret that has moved in the paper within a pixel of where
 * the webview last drew it on screen (the ghost carets, above): when it would
 * be, the paper goes a pixel further the way the caret went. That is checked
 * whether or not this move scrolls, because two moves can come in one frame,
 * the first scrolling and the second bringing the caret back to where it was
 * drawn.
 */
export function landClear(scroller: HTMLElement, top: number, down: number): void {
  const page = scroller.ownerDocument;
  const from = scroller.scrollTop;
  const paper = top + from;
  if (down !== 0) scroller.scrollTop = from + Math.sign(down) * Math.ceil(Math.abs(down));
  const drawn = drawnAt.get(page);
  if (drawn !== undefined && Math.abs(paper - drawn.paper) >= 1 && Math.abs(paper - scroller.scrollTop - drawn.screen) < 1) {
    const step = Math.sign(paper - drawn.paper);
    const at = scroller.scrollTop;
    scroller.scrollTop = at + step;
    // At the very top or foot of the paper there is no further: the pixel goes the other way.
    if (scroller.scrollTop === at) scroller.scrollTop = at - step;
  }
  landedAt.set(page, { screen: paper - scroller.scrollTop, paper });
  drawnNext(page);
}

const asked = new WeakSet<Document>();

/**
 * Take where the caret landed as where it is drawn, once the frame it lands in
 * comes. WebKit settles the caret's box after the frame's callbacks, so a
 * caret moved twice before then is compared with where it was before both.
 */
function drawnNext(page: Document): void {
  const view = page.defaultView;
  const settle = (): void => {
    asked.delete(page);
    const landed = landedAt.get(page);
    if (landed !== undefined) drawnAt.set(page, landed);
  };
  if (view === null || typeof view.requestAnimationFrame !== "function") {
    settle();
    return;
  }
  if (asked.has(page)) return;
  asked.add(page);
  view.requestAnimationFrame(settle);
}

/** The longest a glide is waited for, in milliseconds; webviews take about half this. */
export const GLIDE_LIMIT_MS = 1500;

/** The windows a glide is moving now, each with what ends it. */
const glides = new WeakMap<HTMLElement, () => void>();

/**
 * Scroll `scroller` smoothly to `top`, and keep the caret's own scrolling off it
 * until it gets there (`caret-centre.ts`). Any write to a window's scroll
 * position stops a smooth scroll on it, so while one is on its way the caret is
 * left to it. It is over when the window arrives or says it has stopped, when
 * the writer scrolls it themselves, or after `GLIDE_LIMIT_MS`, whichever is first.
 */
export function glideTo(scroller: HTMLElement, top: number): void {
  stopGlide(scroller);
  if (Math.abs(scroller.scrollTop - top) < 1) return;
  const ended = ["scrollend", "wheel", "touchstart"] as const;
  const arrived = (): void => {
    if (Math.abs(scroller.scrollTop - top) < 1) over();
  };
  const over = (): void => {
    clearTimeout(limit);
    for (const event of ended) scroller.removeEventListener(event, over);
    scroller.removeEventListener("scroll", arrived);
    glides.delete(scroller);
  };
  const limit = setTimeout(over, GLIDE_LIMIT_MS);
  for (const event of ended) scroller.addEventListener(event, over, { passive: true });
  scroller.addEventListener("scroll", arrived, { passive: true });
  glides.set(scroller, over);
  scroller.scrollTo({ top, behavior: "smooth" });
}

/** Forget any glide on `scroller`: one going at once instead, or the Editor leaving. */
export function stopGlide(scroller: HTMLElement): void {
  glides.get(scroller)?.();
}

type CaretRect = ReturnType<EditorView["coordsAtPos"]>;

/**
 * Whether the caret, drawn at `caret`, is on the manuscript's last line: in
 * its last text, and on the line that text ends on.
 */
export function onLastLine(view: EditorView, caret: CaretRect): boolean {
  const { doc, selection } = view.state;
  const end = Selection.atEnd(doc);
  if (selection.$head.end() !== end.$head.end()) return false;
  if (selection.head === end.head) return true;
  const last = view.coordsAtPos(end.head, -1);
  return Math.abs(last.top - caret.top) < (caret.bottom - caret.top) / 2;
}

/**
 * Where the caret is drawn: the side of its position that holds the text it
 * follows, which at a wrap is the line it is still on. A selection dragged
 * backwards has its text on the other side.
 */
export function caretRect(view: EditorView): CaretRect {
  const { head, anchor } = view.state.selection;
  const after = view.coordsAtPos(head, 1);
  if (head < anchor) return after;
  const before = view.coordsAtPos(head, -1);
  // More than a line apart is not a wrap: a sheet seam falls inside this
  // element, and the caret is drawn past it, on the new sheet.
  const line = before.bottom - before.top;
  return after.top - before.top > line * 1.5 ? after : before;
}

/** The nearest element around the manuscript that scrolls, if any does. */
export function scrollerOf(manuscript: HTMLElement): HTMLElement | undefined {
  // Remembered while it still holds the paper: asking every ancestor's
  // computed style on every keystroke was a tenth of a keystroke's cost
  // (2026-12-02).
  const kept = scrollers.get(manuscript);
  if (kept !== undefined && kept.contains(manuscript)) return kept;
  const view = manuscript.ownerDocument.defaultView;
  for (let at = manuscript.parentElement; at !== null && view !== null; at = at.parentElement) {
    if (/auto|scroll/.test(view.getComputedStyle(at).overflowY)) {
      scrollers.set(manuscript, at);
      return at;
    }
  }
  return undefined;
}

const scrollers = new WeakMap<HTMLElement, HTMLElement>();

/**
 * Keep the caret's line where it sits in the window while `change` redraws
 * the paper (a zoom), then keep the usual room around it. The paper grows or
 * shrinks about the caret's line rather than about the top of the script.
 *
 * **Up and down only.** Across, a zoom centres the paper (`centrePaper`), the
 * same way every time, wherever the caret was: following a caret near the
 * right margin slid the sheet off-centre, so that only one panel showed, cut
 * off.
 */
export function holdCaretWhile(view: EditorView, change: () => void): void {
  const scroller = view.state.selection instanceof TextSelection ? scrollerOf(view.dom) : undefined;
  const before = scroller === undefined ? undefined : caretRect(view);
  change();
  if (scroller === undefined || before === undefined) return;
  scroller.scrollTop += caretRect(view).top - before.top;
  scrollCaretIntoView(view);
}

/**
 * Scroll sideways so the paper's middle is the window's middle. Where the
 * window cannot scroll that far, it scrolls as far as it can, which is the
 * same thing: the desk centres the paper itself, so this undoes any sideways
 * scroll there was.
 *
 * **This is the only sideways scroll there is.** The writer cannot scroll the
 * paper across at any zoom (Noah, #157): the stylesheet gives the wheel, the
 * trackpad and the keys nothing to move, and the Editor calls this again on
 * every scroll, so whatever else moves it across (the webview showing the
 * caret or a focused menu item) is put straight back.
 *
 * **It writes only when the paper is off-centre.** Any write to a scroll
 * position, even of the value it already has, stops a smooth scroll running on
 * the same window, in WebKit and in Chromium alike. Called on every scroll, an
 * unconditional write stopped each jump's glide (`caret-centre.ts`) on its first
 * frame, a few pixels from where it started.
 */
export function centrePaper(paper: HTMLElement, scroller: HTMLElement): void {
  const sheet = paper.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  const move = sheet.left + sheet.width / 2 - (box.left + scroller.clientWidth / 2);
  const furthest = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
  const wanted = Math.min(furthest, Math.max(0, scroller.scrollLeft + move));
  if (Math.abs(wanted - scroller.scrollLeft) >= 1) scroller.scrollLeft = wanted;
}

/**
 * The measures as the window has them now. `zoom` is how large the paper is
 * drawn (1 is 100%): the stylesheet's line is the paper's own, and the window
 * sees it that much larger or smaller.
 */
export function measureCaretRoom(manuscript: HTMLElement, zoom = 1): Measures {
  const view = manuscript.ownerDocument.defaultView;
  const fade = pixels(
    view === null ? "" : view.getComputedStyle(manuscript.ownerDocument.documentElement).getPropertyValue("--size-paper-fade"),
  );
  const style = view?.getComputedStyle(manuscript);
  const fontSize = pixels(style?.fontSize ?? "");
  // `normal` is the face's own leading; about 1.2 of the size for Courier Prime.
  const line = pixels(style?.lineHeight ?? "") || fontSize * 1.2;
  return { fade, line: line * zoom, visible: view?.innerHeight ?? 0 };
}

function pixels(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
