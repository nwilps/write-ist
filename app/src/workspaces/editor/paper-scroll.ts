/**
 * Scroll Down and Scroll Up (Ctrl+Down, Ctrl+Up): **the paper moves a line,
 * and the caret comes along** (pre-MVP, keyboard and dialog feel).
 *
 * The view moves one line of the manuscript at a time, as other editors' Ctrl+Down
 * does, and the caret stays where it is in the script for as long as the
 * writer can see it. When the move would take it under a fade — off the top or
 * the foot of what is visible — it is put on the nearest line that is still in
 * sight, as near across as it was. So the caret is always on screen, and the
 * next key lands where the writer is looking.
 *
 * Only the caret moves: never a word. The move is not scrolled into view (the
 * paper has just been put where the writer asked), and at the very top or foot
 * of the script, where the paper cannot move, nothing happens.
 *
 * The measuring is done in the window's pixels through a small port, so the
 * rule is tested on a laid-out stand-in (`test/app/paper-scroll.test.ts`); the
 * Editor hands it the real paper (`paperScrolling`).
 */
import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { caretRect, measureCaretRoom, scrollerOf, stopGlide } from "./caret-margin.ts";

/** What the rule reads and moves, in the window's pixels. */
export interface ScrollingPaper {
  /** Where the caret is drawn: its line's top and bottom, and how far across. */
  readonly caret: () => { readonly top: number; readonly bottom: number; readonly left: number };
  /** The part of the window the paper can be read in: the scroller's box less its fades. */
  readonly band: () => { readonly top: number; readonly bottom: number };
  /** Move the paper by this many pixels, down positive; answers how far it really moved. */
  readonly scrollBy: (pixels: number) => number;
  /** The document position drawn nearest a point of the window, if any. */
  readonly positionAt: (left: number, top: number) => number | undefined;
  /** Put the caret here, and nothing else. */
  readonly putCaret: (position: number) => void;
}

/** How many tries at a line in sight before giving up: a gap between elements may answer the line beyond it. */
const TRIES = 6;

/**
 * Scroll the paper a line (`direction` 1 is down) and bring the caret along
 * when it would leave the band. Answers whether the paper moved.
 */
export function scrollWithCaret(paper: ScrollingPaper, direction: 1 | -1): boolean {
  const before = paper.caret();
  const line = Math.max(1, before.bottom - before.top);
  const moved = paper.scrollBy(direction * line);
  if (moved === 0) return false;
  const band = paper.band();
  const caret = paper.caret();
  const above = caret.top < band.top;
  const below = caret.bottom > band.bottom;
  if (!above && !below) return true;
  // The nearest line in sight, from the edge the caret left by, going inward.
  for (let at = 0; at < TRIES; at += 1) {
    const y = above ? band.top + line * (at + 0.5) : band.bottom - line * (at + 0.5);
    const position = paper.positionAt(caret.left, y);
    if (position === undefined) continue;
    paper.putCaret(position);
    const placed = paper.caret();
    if (placed.top >= band.top && placed.bottom <= band.bottom) return true;
  }
  return true;
}

/** The real paper, as the rule reads it: the Editor's view and the window it scrolls in. */
export function paperScrolling(view: EditorView): ScrollingPaper | undefined {
  const scroller = scrollerOf(view.dom);
  if (scroller === undefined) return undefined;
  return {
    caret: () => {
      const drawn = caretRect(view);
      return { top: drawn.top, bottom: drawn.bottom, left: drawn.left };
    },
    band: () => {
      const box = scroller.getBoundingClientRect();
      const { fade } = measureCaretRoom(view.dom);
      return { top: box.top + fade, bottom: box.top + scroller.clientHeight - fade };
    },
    scrollBy: (pixels) => {
      // A jump's glide still on its way is overtaken, not fought.
      stopGlide(scroller);
      const from = scroller.scrollTop;
      scroller.scrollTop = from + pixels;
      return scroller.scrollTop - from;
    },
    positionAt: (left, top) => view.posAtCoords({ left, top })?.pos,
    putCaret: (position) => {
      const selection = TextSelection.near(view.state.doc.resolve(position));
      // Not scrolled into view: the paper is where the writer just put it.
      view.dispatch(view.state.tr.setSelection(selection));
    },
  };
}

/** Ctrl+Down and Ctrl+Up on the paper: a line, and the caret along with it. */
export function scrollPaper(view: EditorView, direction: 1 | -1): void {
  const paper = paperScrolling(view);
  if (paper !== undefined) scrollWithCaret(paper, direction);
}
