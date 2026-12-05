/**
 * Where the paper breaks into sheets (ADR-0033, ADR-0024, ADR-0026).
 *
 * The layout says what is on each page; this says where, in the editor's
 * document, one sheet ends and the next begins, and what is drawn across the
 * seam: the rows of the sheet left empty, `(MORE)`, the next page's number and
 * `CHARACTER (CONT'D)`. The seam is a **decoration** — a widget the view draws
 * between two spots, never a character of the document — so copy, cut and
 * Select All cannot take it and the serialiser never sees it.
 *
 * Nothing here touches the DOM. How a seam looks is the app's: it hands in
 * `draw`, and this file decides only where each one goes.
 */
import type { Node as EditorNode } from "prosemirror-model";
import { Decoration, DecorationSet } from "prosemirror-view";
import { PAGE } from "./geometry.ts";
import { dualDecorations } from "./dual-columns.ts";
import type { Layout } from "./layout.ts";
import { manuscriptIndex, startOfManuscriptElement } from "./numbering.ts";

/** One seam: the foot of one sheet, and the head of the next. */
export interface SheetBreak {
  /** The 1-based page that begins after the seam; 0 for a sheet of front matter, which has no number. */
  readonly page: number;
  /** The manuscript element the seam falls in, or before. Blank lines are not counted. */
  readonly elementIndex: number;
  /** Offset into that element's text where the next sheet's text begins; 0 between elements. */
  readonly offset: number;
  /** Rows of the sheet below its last line — what the seam fills to reach the sheet's foot. */
  readonly rowsLeft: number;
  /** The speech is closed with `(MORE)` at the foot. */
  readonly more: boolean;
  /** `CHARACTER (CONT'D)` reopening the speech, when the next sheet begins mid-speech. */
  readonly contd?: string;
}

/**
 * The seams of a layout, one before each sheet after the first: the front
 * matter's sheets, if there are any, and then the numbered pages.
 */
export function sheetBreaks(laid: Layout): SheetBreak[] {
  const breaks: SheetBreak[] = [];
  const sheets = [...laid.frontMatter, ...laid.pages];
  for (let n = 1; n < sheets.length; n++) {
    const before = sheets[n - 1]!.lines;
    const after = sheets[n]!.lines;
    const first = after.find((line) => line.kind === "text");
    if (first === undefined) continue;
    const contd = after.find((line) => line.kind === "contd");
    const last = before[before.length - 1];
    breaks.push({
      page: sheets[n]!.number,
      elementIndex: first.elementIndex,
      offset: first.start ?? 0,
      rowsLeft: Math.max(0, PAGE.linesPerPage - (last === undefined ? 0 : last.row + 1)),
      more: last?.kind === "more",
      ...(contd === undefined ? {} : { contd: contd.text }),
    });
  }
  return breaks;
}

/**
 * The seams as decorations. `draw` makes the seam's DOM when the view first
 * needs it; a seam that has not changed keeps the DOM it had, by its key.
 */
export function sheetDecorations(
  doc: EditorNode,
  laid: Layout,
  draw: (seam: SheetBreak) => HTMLElement,
): DecorationSet {
  const widgets = sheetWidgets(doc, laid, draw);
  return widgets.length === 0 ? DecorationSet.empty : DecorationSet.create(doc, widgets);
}

/** The seams' widgets, one before each sheet after the first. */
function sheetWidgets(
  doc: EditorNode,
  laid: Layout,
  draw: (seam: SheetBreak) => HTMLElement,
): Decoration[] {
  const breaks = sheetBreaks(laid);
  if (breaks.length === 0) return [];
  const widgets: Decoration[] = [];
  for (const seam of breaks) {
    const start = startOfManuscriptElement(doc, manuscriptIndex(seam.elementIndex));
    if (start === undefined) continue;
    // Between elements the seam is before the node; inside one it is that far
    // into its text (the node's own opening takes one position).
    const position = seam.offset === 0 ? start : start + 1 + seam.offset;
    widgets.push(
      Decoration.widget(position, () => draw(seam), {
        side: -1,
        // So the paper can tell a seam from the other things drawn on it
        // (`app/src/workspaces/editor/seam-caret.ts`).
        seam: true,
        key: `${seam.page}|${seam.rowsLeft}|${seam.more}|${seam.contd ?? ""}|${seam.offset === 0}`,
        ignoreSelection: true,
        stopEvent: () => true,
      }),
    );
  }
  return widgets;
}

/**
 * Everything the paper is drawn with that is not the document: the seams
 * between sheets, and the pairs of dual dialogue set in their columns.
 *
 * **`previous`, already moved through the edit, is answered back when it says
 * the same** (2026-12-02): a keystroke that moves no seam leaves the set the
 * view already drew, so the view compares nothing and redraws nothing. Built
 * afresh, the ~180 seams of a long script were laid out again on every key.
 */
export function paperDecorations(
  doc: EditorNode,
  laid: Layout,
  draw: (seam: SheetBreak) => HTMLElement,
  previous?: DecorationSet,
): DecorationSet {
  const all = [...sheetWidgets(doc, laid, draw), ...dualDecorations(doc, laid)];
  if (previous !== undefined && sameDecorations(previous, all)) return previous;
  return all.length === 0 ? DecorationSet.empty : DecorationSet.create(doc, all);
}

/** Whether a set holds just these decorations: the same places, each saying the same (its `key`). */
function sameDecorations(set: DecorationSet, decorations: readonly Decoration[]): boolean {
  const held = set.find();
  if (held.length !== decorations.length) return false;
  const said = (decoration: Decoration): string =>
    `${decoration.from}:${decoration.to}:${String((decoration.spec as { key?: unknown }).key)}`;
  const one = held.map(said).sort();
  const other = decorations.map(said).sort();
  return one.every((each, index) => each === other[index]);
}
