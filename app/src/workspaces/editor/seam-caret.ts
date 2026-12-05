/**
 * **Up and Down beside a seam inside an element** (#92, 2026-12-05). Where an
 * action paragraph or a speech splits across two sheets, the seam is drawn
 * inside it (`sheet-break.ts`), between two of its lines. WebKitGTK's own Up
 * and Down treat those two lines wrongly, which a plain paragraph never does:
 *
 * - Up from the very start of the next sheet's text went up **two** lines, and
 *   to a place across that was not the caret's.
 * - Up from anywhere else on that first line **stayed on it**: the caret only
 *   went to the line's start, and a second Up was needed to cross.
 * - Down from two lines above the seam, further across than the short last
 *   line before it, **skipped** that line, and lost its place across.
 *
 * So the line moves into and out of the lines either side of a seam are made
 * here, by where the lines are drawn: the caret goes to the line above or
 * below at the same place across, as in a plain paragraph, and that place is
 * kept over the next presses, as the webview keeps it. Every other Up and Down
 * is the webview's, as before. Shift with them carries the selection; Up and
 * Down Five Lines (`caret-lines.ts`) step with the webview's line move and are
 * left as they are. Left, Right, Home, End, Backspace and Delete at a seam
 * were right already.
 *
 * **Where the last line before a seam ends.** A split falls after a sentence
 * (ADR-0033), so the text before the seam ends in a space, and the position
 * after that space is the same number as the first one on the next sheet. The
 * caret there is drawn on the next sheet; the end of the line before is the
 * position before the space.
 *
 * Asked only for Up and Down, never for typing.
 */
import { TextSelection } from "prosemirror-state";
import type { DecorationSet, EditorView } from "prosemirror-view";

/** The seams' widgets say so in their spec (`src/screenplay/sheets.ts`). */
const isSeam = (spec: { readonly seam?: unknown }): boolean => spec.seam === true;

interface Line {
  readonly top: number;
  readonly bottom: number;
}

/** The place across the last line move here kept, for the move after it. */
interface Kept {
  readonly selection: unknown;
  readonly x: number;
}

const middle = (line: Line): number => (line.top + line.bottom) / 2;
const sameLine = (a: Line, b: Line): boolean => Math.abs(middle(a) - middle(b)) < (b.bottom - b.top) / 2;

/** The seams inside the element `head` is in: the first position on each next sheet. */
export function seamsAround(view: EditorView, seams: DecorationSet, head: number): number[] {
  const $head = view.state.doc.resolve(head);
  if (!$head.parent.inlineContent) return [];
  const start = $head.start();
  const end = $head.end();
  return seams
    .find(start, end, isSeam)
    .map((seam) => seam.from)
    .filter((at) => at > start && at <= end);
}

/** Up and Down at the lines beside a seam, made by where the lines are drawn. */
export interface SeamCaret {
  /** Up or Down (with Shift, carrying the selection): answers whether it was a move beside a seam, and made. */
  readonly move: (view: EditorView, seams: DecorationSet, event: KeyboardEvent) => boolean;
  /** One line down (`1`) or up (`-1`) if the caret is beside a seam; answers whether it moved. */
  readonly step: (view: EditorView, seams: DecorationSet, direction: 1 | -1, extend?: boolean) => boolean;
}

export function seamCaret(): SeamCaret {
  let kept: Kept | undefined;

  const step = (view: EditorView, seams: DecorationSet, direction: 1 | -1, extend = false): boolean => {
    const down = direction === 1;
    const { state } = view;
    const { anchor, head } = state.selection;
    const around = seamsAround(view, seams, head);
    if (around.length === 0) {
      kept = undefined;
      return false;
    }
    const caret = view.coordsAtPos(head, 1);
    const x = kept !== undefined && kept.selection === state.selection ? kept.x : caret.left;
    const at = (line: Line): number | undefined => view.posAtCoords({ left: x, top: middle(line) })?.pos;

    let target: number | undefined;
    for (const seam of around) {
      // The end of the line before the seam: before the space a split leaves there.
      const lastEnd = /\s/.test(state.doc.textBetween(seam - 1, seam)) ? seam - 1 : seam;
      const last = view.coordsAtPos(lastEnd, -1);
      const first = view.coordsAtPos(seam, 1);
      const height = last.bottom - last.top;
      if (!down && sameLine(caret, first)) {
        // Up from the next sheet's first line: to the last line before the seam.
        const found = at(last);
        target = found === undefined ? lastEnd : Math.min(found, lastEnd);
      } else if (down && sameLine(caret, last)) {
        // Down from the last line before the seam: to the next sheet's first line.
        const found = at(first);
        target = found === undefined ? seam : Math.max(found, seam);
      } else if (down && Math.abs(caret.bottom - last.top) < height / 2) {
        // Down from the line above that: to the last line, however short it is.
        const found = at(last);
        target = found === undefined ? lastEnd : Math.min(found, lastEnd);
      } else if (!down && kept !== undefined && kept.selection === state.selection && sameLine(caret, last)) {
        // Up from the last line, on from a move made here: keep the place across,
        // unless the last line is the element's first, and the line above is not its own.
        if (view.coordsAtPos(state.doc.resolve(head).start(), 1).top < last.top) target = at({ top: last.top - height, bottom: last.top });
      }
      if (target !== undefined) break;
    }
    if (target === undefined || target === head) {
      kept = undefined;
      return false;
    }
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, extend ? anchor : target, target)).scrollIntoView());
    kept = { selection: view.state.selection, x };
    return true;
  };

  return {
    step,
    move: (view, seams, event) => {
      const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (direction === 0 || event.ctrlKey || event.altKey || event.metaKey) return false;
      return step(view, seams, direction, event.shiftKey);
    },
  };
}
