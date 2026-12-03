/**
 * **A change to the document's own attributes does not draw the paper again**
 * (pre-MVP trust fixes, 2026-12-02).
 *
 * The comments are held on the document node, as each one's two ends by
 * element and offset (ADR-0018, `src/screenplay/comment-editing.ts`), and kept
 * up to date after every edit that moves them: typing inside a comment's
 * words, or before them on its line, and splitting or joining any element
 * before one, which renumbers the elements after. ProseMirror can bring a node
 * up to date in place only while its attributes are the same, and the
 * document's view is no exception: so each of those keystrokes threw away the
 * whole paper and drew every element again — some 5,400 nodes on an invented
 * 1,700-element script, four tenths of a second in WebKitGTK, for one key.
 * Held, they queued, and ran on after the key was let go (Noah's Backspace).
 *
 * Nothing of the document's attributes is drawn: the paper is its elements.
 * So when only they have changed, the document's view is told it is the same
 * node with new attributes, and goes on to bring its elements up to date as it
 * does for any edit — those that did not change are kept. What ProseMirror
 * holds as the document is the new one, attributes and all; only the drawing
 * is spared.
 *
 * ProseMirror has no option for this, so it is done on its view of the
 * document (`docView`, which it does not publish). `test/editor/
 * document-attributes.test.ts` holds it to the behaviour, so an update of
 * ProseMirror that changes the inside of the view is caught there.
 */
import { Mark, type Node as EditorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

/** ProseMirror's view of a node, as much of it as this needs. */
interface NodeDescription {
  node: EditorNode;
  readonly parent: unknown;
  update(node: EditorNode, ...rest: unknown[]): boolean;
}

const changed = new WeakSet<object>();

/**
 * Let `view` bring its document up to date in place when only the document's
 * attributes changed. Once is enough for every view: what it changes is
 * shared by them all, and touches only a document's view (the one with no
 * parent).
 */
export function drawAttributesInPlace(view: EditorView): void {
  const top = (view as unknown as { docView?: NodeDescription }).docView;
  if (top === undefined || top.parent !== undefined) return;
  const shared = Object.getPrototypeOf(top) as NodeDescription;
  if (changed.has(shared) || typeof shared.update !== "function") return;
  changed.add(shared);
  const update = shared.update;
  shared.update = function (this: NodeDescription, node: EditorNode, ...rest: unknown[]): boolean {
    if (
      this.parent === undefined &&
      node.type === this.node.type &&
      Mark.sameSet(node.marks, this.node.marks) &&
      !node.sameMarkup(this.node)
    ) {
      // The same document with other attributes: its elements are compared as for any edit.
      this.node = node.type.create(node.attrs, this.node.content, this.node.marks);
    }
    return update.call(this, node, ...rest);
  };
}
