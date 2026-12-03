/**
 * What the counts pill says (the desk design, §2.3): `p. ~3 / 112 | w. 18,402`.
 *
 * The page is the one `layout()` placed the caret on, and the tilde is honest —
 * the count is Write-ist's own, measured against Final Draft's, and ADR-0024
 * allows it a line of drift. The words are the ledger's (`wordCount`, ADR-0017),
 * read here from the editing engine's document so a keystroke does not rebuild
 * the whole manuscript to count it.
 */
import type { Node as EditorNode } from "prosemirror-model";

const WITH_COMMAS = new Intl.NumberFormat("en-US");

/**
 * With words selected, the words say how many of the whole they are:
 * `w. 123 of 18,402` (pre-MVP polish, 2026-12-03). Without, as before.
 */
export function countsText(page: number, totalPages: number, words: number, selected?: number): string {
  const here = totalPages <= 0 ? 0 : page;
  const counted = selected === undefined ? WITH_COMMAS.format(words) : `${WITH_COMMAS.format(selected)} of ${WITH_COMMAS.format(words)}`;
  return `p. ~${WITH_COMMAS.format(here)} / ${WITH_COMMAS.format(totalPages)} | w. ${counted}`;
}

/**
 * Words in the editor's document, by the ledger's rule: each element's text
 * split on whitespace, skipping cut material (`omitted`) and blank elements.
 * The title page's lines are in the document but are not elements, and the
 * ledger does not count them (ADR-0018) — so neither does this, which is also
 * what keeps editing the title page from being "words written" (ADR-0040).
 */
export function wordsIn(doc: EditorNode): number {
  let total = 0;
  doc.forEach((node) => {
    total += wordsOfLine(node);
  });
  return total;
}

/**
 * Words in a selection, `from` to `to`, by the same rule: a line wholly
 * inside it counts as `wordsIn` counts it (remembered, so selecting the whole
 * script costs no more than its count), and a line it cuts counts the words of
 * its part, a word cut in two by the edge being one. Cut material and the
 * title page count nothing. Only the lines the selection touches are visited:
 * it is asked when the selection changes, never on a keystroke that leaves it
 * empty (pre-MVP polish, 2026-12-03).
 */
export function wordsBetween(doc: EditorNode, from: number, to: number): number {
  if (to <= from) return 0;
  let total = 0;
  doc.nodesBetween(from, to, (node, at) => {
    if (at >= from && at + node.nodeSize <= to) total += wordsOfLine(node);
    else if (node.type.name !== "title_line" && node.attrs["omitted"] !== true) {
      const start = at + 1;
      const text = node.textBetween(Math.max(from, start) - start, Math.min(to, start + node.content.size) - start).trim();
      if (text !== "") total += text.split(/\s+/).length;
    }
    // Top-level lines only, as `wordsIn` counts them.
    return false;
  });
  return total;
}

/**
 * One line's words, remembered by the line: nodes never change, so a line a
 * keystroke did not touch is the same node and its count is looked up, not
 * counted again — the whole script was split into words on every keystroke
 * (2026-12-02; `docs/STANDARDS.md`, *Measure the measurer*).
 */
const counted = new WeakMap<EditorNode, number>();

function wordsOfLine(node: EditorNode): number {
  const kept = counted.get(node);
  if (kept !== undefined) return kept;
  let words = 0;
  if (node.type.name !== "title_line" && node.attrs["omitted"] !== true) {
    const text = node.textContent.trim();
    if (text !== "") words = text.split(/\s+/).length;
  }
  counted.set(node, words);
  return words;
}
