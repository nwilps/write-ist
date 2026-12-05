/**
 * **The webview's Down and Up, played** for a ProseMirror view in jsdom, which
 * lays nothing out and has no `Selection.modify`. Each textblock is drawn as
 * lines of `width` characters — a longer one wraps — and Down and Up move the
 * caret a line, keeping to the column it started from (the goal), as WebKit's
 * do; at the first line Up does nothing, and at the last Down does nothing.
 *
 * `press` is one press of Down or Up, as the webview and ProseMirror take it:
 * the selection moved a line, then read back into the editor. Ctrl+Down's
 * `webviewCaret` reads the same played selection.
 */
import { Selection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { vi } from "vitest";

interface Line {
  /** The document position of the line's first character. */
  readonly from: number;
  /** How many characters it holds. */
  readonly length: number;
}

/** The view's textblocks as drawn lines of `width` characters. */
function linesOf(view: EditorView, width: number): Line[] {
  const lines: Line[] = [];
  view.state.doc.descendants((node, at) => {
    if (!node.isTextblock) return true;
    const size = node.content.size;
    for (let start = 0; start === 0 || start < size; start += width) lines.push({ from: at + 1 + start, length: Math.min(width, size - start) });
    return false;
  });
  return lines;
}

export interface PlayedLines {
  /** One press of Down (`1`) or Up (`-1`), as the webview and ProseMirror take it. */
  readonly press: (direction: 1 | -1) => void;
  /** How many characters a drawn line holds. */
  readonly width: number;
}

/** Play the webview's Down and Up for `view`, lines `width` characters wide. Undone by `vi.restoreAllMocks`. */
export function playWebviewLines(view: EditorView, width = 20): PlayedLines {
  let focus = view.state.selection.head;
  /** The column Down and Up keep to while nothing else moves the caret. */
  let goal: number | undefined;
  /** The editor's selection when the caret was last moved here. */
  let seen = view.state.selection;
  const selection = {
    get focusNode(): Node {
      return view.domAtPos(focus).node;
    },
    get focusOffset(): number {
      return view.domAtPos(focus).offset;
    },
    modify: (_alter: string, direction: string, _granularity: string) => {
      // The editor's selection changed since: start from it, with a new column — unless it is
      // only the caret this left, read back. A selection is dropped, from its end going down.
      const now = view.state.selection;
      if (now !== seen && (!now.empty || now.head !== focus)) {
        focus = now.empty ? now.head : direction === "forward" ? now.to : now.from;
        goal = undefined;
      }
      seen = now;
      const lines = linesOf(view, width);
      const index = Math.max(0, lines.findLastIndex((line) => line.from <= focus));
      const column = goal ?? focus - lines[index]!.from;
      const next = lines[index + (direction === "forward" ? 1 : -1)];
      // A selection dropped at the first or last line still leaves a caret.
      if (next === undefined) return;
      focus = next.from + Math.min(column, next.length);
      goal = column;
    },
  };
  // The rest of the selection is jsdom's own, which ProseMirror goes on writing to.
  const real = document.getSelection.bind(document);
  vi.spyOn(document, "getSelection").mockImplementation(() => {
    const own = real();
    return new Proxy(own ?? {}, {
      get: (target, key) => {
        if (key in selection) return selection[key as keyof typeof selection];
        const value = Reflect.get(target, key, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as globalThis.Selection;
  });
  return {
    width,
    press: (direction) => {
      selection.modify("move", direction === 1 ? "forward" : "backward", "line");
      // ProseMirror reads the moved selection back.
      if (view.state.selection.head !== focus || !view.state.selection.empty) {
        view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(focus))));
      }
    },
  };
}

/** A caret at `at`, put there as a click puts it: Down and Up keep to its column from then. */
export function putCaret(view: EditorView, at: number): void {
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
}
