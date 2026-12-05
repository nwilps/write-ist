/**
 * **Down Five Lines and Up Five Lines** (Ctrl+Down, Ctrl+Up; polish pass 2,
 * 2026-12-05): the caret goes down, or up, five lines, **exactly as five
 * presses of Down would take it**. It replaces #179's Scroll Down and Scroll
 * Up, which moved the paper a line and brought the caret along.
 *
 * Each of the five steps is the webview's own Down — the same move the key
 * makes, so a wrapped line counts as a line, the caret keeps to the same
 * place across as it goes, and the gaps between elements and the seams
 * between sheets are crossed as Down crosses them. The steps stop at the
 * start or the end of the text, where Down would stop. Then the editor is
 * told where the caret is, and brings it into view as it does after Down: the
 * paper follows the caret, never the other way round.
 *
 * Only the caret moves, never a word, so it works on a locked draft too. A
 * selection is dropped, as Down drops it; Shift with the key is left to the
 * webview (its own selection keys), as it was for Scroll Down.
 *
 * The rule reads a small port, so it is tested on a stand-in
 * (`test/app/caret-lines.test.ts`); `webviewCaret` is the real one, the
 * Editor's paper or a note.
 */
import { Selection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

/** How many lines the keys move: five presses of Down or Up. */
export const CARET_LINES = 5;

/** What the rule moves: the caret, a line at a time, as Down and Up move it. */
export interface LinedCaret {
  /** One press of Down (`1`) or Up (`-1`): answers whether the caret moved. */
  readonly step: (direction: 1 | -1) => boolean;
  /** Tell the editor where the caret now is, and bring it into view as Down does. */
  readonly settle: () => void;
}

/** Move the caret `lines` lines down (`1`) or up (`-1`), stopping at either end. Answers how many it moved. */
export function moveCaretLines(caret: LinedCaret, direction: 1 | -1, lines = CARET_LINES): number {
  let moved = 0;
  while (moved < lines && caret.step(direction)) moved += 1;
  if (moved > 0) caret.settle();
  return moved;
}

/** The webview's selection, if it can be moved a line (`Selection.modify`, WebKit's own Down). */
interface Movable {
  readonly focusNode: Node | null;
  readonly focusOffset: number;
  readonly modify?: (alter: string, direction: string, granularity: string) => void;
}

/** The caret of a ProseMirror view, moved as the webview moves it for Down and Up. */
export function webviewCaret(view: EditorView): LinedCaret | undefined {
  const selection = (view.root as Document).getSelection?.() as Movable | null | undefined;
  if (selection?.modify === undefined || selection.focusNode === null || !view.dom.contains(selection.focusNode)) return undefined;
  const modify = selection.modify.bind(selection);
  return {
    step: (direction) => {
      const node = selection.focusNode;
      const offset = selection.focusOffset;
      modify("move", direction === 1 ? "forward" : "backward", "line");
      return selection.focusNode !== node || selection.focusOffset !== offset;
    },
    settle: () => {
      const node = selection.focusNode;
      if (node === null || !view.dom.contains(node)) return;
      const at = view.posAtDOM(node, selection.focusOffset);
      const caret = Selection.near(view.state.doc.resolve(at));
      // As ProseMirror takes a move made by the arrow keys: the selection, and into view.
      if (!caret.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(caret).scrollIntoView());
    },
  };
}

/** Ctrl+Down and Ctrl+Up in a ProseMirror view: five lines, as five presses of Down or Up. */
export function moveViewCaretLines(view: EditorView, direction: 1 | -1): void {
  const caret = webviewCaret(view);
  if (caret !== undefined) moveCaretLines(caret, direction);
}
