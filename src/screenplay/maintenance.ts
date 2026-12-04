/**
 * Capitals and `(CONT'D)` look after themselves (#44).
 *
 * Two things the writer would otherwise do by hand, both done as the document
 * changes so that the editing tests and the window run the same rules.
 *
 * ## Capitals (ADR-0020)
 *
 * A scene heading, a character cue and a transition are capitals. The capitals
 * are **in the text**, not a stylesheet's `text-transform`: what is saved is
 * what is shown, and the cue the serialiser writes is the cue the writer sees.
 * They are made when the writer *edits* — types, or tabs a line into one of the
 * three types — and never at import, so an imported cue written `@edward` is
 * left alone until somebody touches it.
 *
 * **Cycling a line's type never changes the writing** (2026-12-02). The
 * capitals are the editor's, so the writer's own casing is kept beside them,
 * on the element (`casing`), for as long as the line is one of the three
 * types: what they typed, letter for letter, in the case they typed it. When
 * the line leaves the capitals it is given back — `Mary makes toast.` tabbed
 * to a cue reads `MARY MAKES TOAST.`, and tabbed on to action reads `Mary
 * makes toast.` again. Only the casing is given back, and only while it
 * still spells the same letters; it lives while the project is open and is
 * never saved, so a line that comes off the disk in capitals stays in them.
 * Before this, a line tabbed through a cue stayed in capitals for good.
 *
 * ## `(CONT'D)` (ADR-0026)
 *
 * Written when the writer **moves from a cue to its dialogue**, not while the
 * cue is typed: a writer beginning a cue may be about to type `(V.O.)`. So a
 * cue is only maintained once it is committed — a dialogue or parenthetical
 * follows it — and never while the caret is still inside it. Leaving it (Enter,
 * Tab, a click elsewhere) is what commits. The rule is `continuations.ts`'s:
 * add only, after any extension already there, `(V.O.)` and `(O.S.)` untouched.
 *
 * ## Cost
 *
 * Only the elements an edit touched are looked at — the changed ranges, the
 * element before them, the next cue after them, and the one the caret left —
 * so a keystroke costs the length of a scene's walk at worst, never the
 * manuscript's (`docs/STANDARDS.md`, *Measure the measurer*).
 */
import { isHistoryTransaction } from "prosemirror-history";
import { Plugin, type EditorState, type Transaction } from "prosemirror-state";
import type { Node as EditorNode } from "prosemirror-model";
import { appendContinuation, characterName, cueResumes, hasContinuation } from "./continuations.ts";
import type { ElementType } from "./document.ts";
import { screenplaySchema } from "./schema.ts";

/** The types the writer types in capitals. */
const CAPITALS: ReadonlySet<ElementType> = new Set(["scene-heading", "character", "transition"]);

export const maintainElements = new Plugin({
  appendTransaction: (transactions, oldState, state) => {
    // Undo and redo put back what the writer had, as they had it: a `(CONT'D)`
    // undone and written again at once could never be undone, and the history
    // behind it would no longer fit the text (2026-12-04).
    if (transactions.some(isHistoryTransaction)) return null;
    const changed = transactions.some((transaction) => transaction.docChanged);
    const head = state.selection.$head;
    const left = leftElement(transactions, oldState, state);
    if (!changed && left === undefined) return null;

    const touched = new Set<number>();
    for (const transaction of transactions) {
      transaction.mapping.maps.forEach((map, at) => {
        map.forEach((_s, _e, from, to) => {
          const rest = transaction.mapping.slice(at + 1);
          addRange(touched, state.doc, rest.map(from, -1), rest.map(to, 1));
        });
      });
    }
    const tr = state.tr;

    for (const index of touched) keepCasing(tr, state.doc, index);

    const candidates = new Set<number>();
    for (const index of touched) {
      candidates.add(index - 1);
      candidates.add(index);
      const next = nextCue(state.doc, index);
      if (next !== undefined) candidates.add(next);
    }
    if (left !== undefined) candidates.add(left);

    const caret = head.depth >= 1 ? head.index(0) : -1;
    for (const index of [...candidates].sort((a, b) => b - a)) {
      if (index === caret) continue;
      continueCue(tr, state.doc, index);
    }

    return tr.docChanged ? tr : null;
  },
});

/** The element the caret was in and has now left, as an index in the new document. */
function leftElement(
  transactions: readonly Transaction[],
  oldState: EditorState,
  state: EditorState,
): number | undefined {
  const old = oldState.selection.$head;
  if (old.depth < 1) return undefined;
  let position = old.pos;
  for (const transaction of transactions) position = transaction.mapping.map(position);
  position = Math.min(position, state.doc.content.size);
  const now = state.doc.resolve(position);
  if (now.depth < 1) return undefined;
  const index = now.index(0);
  const head = state.selection.$head;
  return head.depth >= 1 && head.index(0) === index ? undefined : index;
}

function addRange(into: Set<number>, doc: EditorNode, from: number, to: number): void {
  const size = doc.content.size;
  const first = doc.resolve(Math.min(from, size)).index(0);
  const last = doc.resolve(Math.min(Math.max(to, from), size)).index(0);
  for (let i = first; i <= last && i < doc.childCount; i++) into.add(i);
}

function offsetOf(doc: EditorNode, index: number): number {
  let at = 0;
  for (let i = 0; i < index; i++) at += doc.child(i).nodeSize;
  return at;
}

/**
 * Keep a touched element's capitals and the writer's casing beside them: a
 * line of one of the three types is made capitals, its `casing` saying how the
 * writer had it; a line that has left them is given that casing back.
 */
function keepCasing(tr: Transaction, doc: EditorNode, index: number): void {
  const node = doc.maybeChild(index);
  if (node === null || node.type.name !== "element") return;
  const text = node.textContent;
  const held = node.attrs["casing"];
  const casing = typeof held === "string" ? held : null;
  const at = offsetOf(doc, index);

  if (CAPITALS.has(node.attrs["type"] as ElementType)) {
    // What the writer has typed: the casing kept, brought up to date with what
    // changed in the line since; or, kept nowhere, the line as it stands.
    const typed = casing === null ? text : typedCasing(casing, text);
    const shown = text.toUpperCase();
    // Capitals the writer typed themselves have nothing to give back; nor has
    // a letter whose capital is longer than it (`ß`, `SS`), which is let go.
    const keep = typed !== null && typed !== shown && typed.length === shown.length ? typed : null;
    if (shown !== text) recase(tr, node, at + 1, (char) => char.toUpperCase());
    if (keep !== casing) tr.setNodeAttribute(tr.mapping.map(at), "casing", keep);
    return;
  }

  if (casing === null) return;
  // Out of the capitals: the writer's casing back, while it spells the same letters.
  if (casing.length === text.length && casing.toUpperCase() === text && casing !== text) {
    let offset = 0;
    recase(tr, node, at + 1, (char) => {
      const back = casing.slice(offset, offset + char.length);
      offset += char.length;
      return back;
    });
  }
  tr.setNodeAttribute(tr.mapping.map(at), "casing", null);
}

/**
 * The writer's casing of `text`, from the casing kept before an edit: what the
 * edit left alone is as the writer had it, and what it put in is as they typed
 * it. The edit is found as the text's common start and end with the capitals
 * the casing was kept for. `null` when the casing cannot be read against them.
 */
function typedCasing(casing: string, text: string): string | null {
  const before = casing.toUpperCase();
  if (before.length !== casing.length) return null;
  let start = 0;
  const shorter = Math.min(before.length, text.length);
  while (start < shorter && before[start] === text[start]) start++;
  let end = 0;
  while (end < shorter - start && before[before.length - 1 - end] === text[text.length - 1 - end]) end++;
  return casing.slice(0, start) + text.slice(start, text.length - end) + casing.slice(casing.length - end);
}

/**
 * Change the case of an element's text, one character at a time and only
 * those that change: a replacement maps a comment end sitting on its edge to
 * the same edge, but a wider one would collapse an end sitting inside it.
 */
function recase(tr: Transaction, node: EditorNode, start: number, to: (char: string) => string): void {
  const edits: { from: number; to: number; text: string; node: EditorNode }[] = [];
  node.forEach((child, offset) => {
    if (!child.isText) return;
    let at = 0;
    for (const char of child.text!) {
      const next = to(char);
      if (next !== char) {
        edits.push({
          from: start + offset + at,
          to: start + offset + at + char.length,
          text: next,
          node: child,
        });
      }
      at += char.length;
    }
  });
  for (const edit of edits.reverse()) {
    tr.replaceWith(
      tr.mapping.map(edit.from, -1),
      tr.mapping.map(edit.to, 1),
      screenplaySchema.text(edit.text, edit.node.marks),
    );
  }
}

/** The index of the first cue after `index` in its scene, if any. */
function nextCue(doc: EditorNode, index: number): number | undefined {
  for (let i = index + 1; i < doc.childCount; i++) {
    const type = typeOf(doc.child(i));
    if (type === "scene-heading") return undefined;
    if (type === "character") return i;
  }
  return undefined;
}

function typeOf(node: EditorNode): ElementType | undefined {
  return node.type.name === "element" ? (node.attrs["type"] as ElementType) : undefined;
}

/** Add `(CONT'D)` to the cue at `index` if it is committed and resumes a speech. */
function continueCue(tr: Transaction, doc: EditorNode, index: number): void {
  const cue = doc.maybeChild(index);
  if (cue === null || typeOf(cue) !== "character") return;
  const text = cue.textContent;
  if (hasContinuation(text) || characterName(text) === "") return;

  // Committed: the writer has moved on to what the character says. The resume
  // itself is `cueResumes` — the same rule an import asks. This only decides
  // when: not while the caret is still inside the cue.
  const following = index + 1 < doc.childCount ? typeOf(doc.child(index + 1)) : undefined;
  if (following !== "dialogue" && following !== "parenthetical") return;
  if (!resumes(doc, index)) return;

  // Deleting `(CONT'D)` a letter at a time leaves the space before it behind;
  // using it keeps the cue from gaining a second.
  if (/\s$/.test(text) && !text.includes("^")) {
    tr.insert(
      tr.mapping.map(offsetOf(doc, index) + 1 + text.length),
      screenplaySchema.text("(CONT'D)"),
    );
    return;
  }

  const next = appendContinuation(text);
  let prefix = 0;
  while (text[prefix] === next[prefix]) prefix++;
  const inserted = next.slice(prefix, prefix + next.length - text.length);
  tr.insert(tr.mapping.map(offsetOf(doc, index) + 1 + prefix), screenplaySchema.text(inserted));
}

/**
 * The elements from this cue back to the title page, asked of `cueResumes`.
 *
 * A title-page line is not an element. Meeting one stops the walk, which is
 * the same answer as there being no earlier cue.
 */
function resumes(doc: EditorNode, index: number): boolean {
  const lines: { type: ElementType; text: string }[] = [];
  for (let i = index; i >= 0; i--) {
    const type = typeOf(doc.child(i));
    if (type === undefined) break;
    lines.push({ type, text: doc.child(i).textContent });
  }
  lines.reverse();
  return cueResumes(lines, lines.length - 1);
}
