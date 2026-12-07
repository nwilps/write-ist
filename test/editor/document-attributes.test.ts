/**
 * @vitest-environment jsdom
 *
 * **A change to the document's own attributes does not draw the paper again**
 * (pre-MVP trust fixes, 2026-12-02; `src/editing/document-attributes.ts`).
 *
 * The comments' ends are kept on the document node, so typing inside a
 * comment's words, or joining or splitting any element before one, changes
 * the document's attributes. ProseMirror drew every element of the paper again
 * for each such keystroke — measured in WebKitGTK at four tenths of a second on
 * a large script, which a held Backspace queued behind and ran on after. Here:
 * the paper is brought up to date in place, only what changed is drawn, and
 * what is drawn is exactly what drawing the new state from nothing gives.
 */
import { joinBackward, splitBlock } from "prosemirror-commands";
import { TextSelection, type EditorState, type Transaction } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it } from "vitest";
import { drawAttributesInPlace } from "../../src/editing/document-attributes.ts";
import { editorStateFor } from "../../src/screenplay/editing.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { hiddenTitlePage } from "../../src/screenplay/title-page-editing.ts";
import { startOfElement } from "../support/editor-positions.ts";

/** An invented script of two hundred scenes, a comment on every fourth scene's action. */
function script(): string {
  const out: string[] = [];
  for (let scene = 0; scene < 200; scene++) {
    out.push(`INT. HALL ${scene} - NIGHT`);
    const action = "The lamps gutter one by one along the corridor.";
    out.push(scene % 4 === 1 ? `[[c:n${scene} look again]]${action}[[/c:n${scene}]]` : action);
    out.push(`WARDEN\nNobody leaves before the bell.`);
  }
  return out.join("\n\n") + "\n";
}

afterEach(() => {
  document.body.replaceChildren();
});

function mounted(fix: boolean) {
  let state = editorStateFor(parse(script()));
  const view = new EditorView(document.body.appendChild(document.createElement("div")), {
    state,
    nodeViews: hiddenTitlePage,
    dispatchTransaction: (tr) => {
      state = state.apply(tr);
      view.updateState(state);
    },
  });
  if (fix) drawAttributesInPlace(view);
  /** Run `edit` and count the nodes put into the paper and taken out of it. */
  const drawn = (edit: (state: EditorState, dispatch: (tr: Transaction) => void) => unknown): number => {
    const watching = new MutationObserver(() => {});
    watching.observe(view.dom, { childList: true, subtree: true });
    edit(state, view.dispatch);
    const changed = watching.takeRecords().reduce((sum, record) => sum + record.addedNodes.length + record.removedNodes.length, 0);
    watching.disconnect();
    return changed;
  };
  const caretAt = (element: number, offset = 0): void => {
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, startOfElement(state, element) + offset)));
  };
  /** The paper drawn from nothing, for the state as it is now. */
  const fresh = (): string => new EditorView(document.createElement("div"), { state, nodeViews: hiddenTitlePage }).dom.innerHTML;
  return { view, drawn, caretAt, fresh, state: () => state };
}

const ends = (state: EditorState): string => JSON.stringify(state.doc.attrs["comments"]);

describe("an edit that moves a comment's ends", () => {
  // First: once given to one view, the change is every view's (it is ProseMirror's own, shared).
  it("drew the whole paper again without it — the defect, measured", () => {
    const paper = mounted(false);
    paper.caretAt(5, 10);
    expect(paper.drawn((s, d) => d(s.tr.insertText("x")))).toBeGreaterThan(1000);
  });

  const edits = [
    { name: "typing inside a comment's words", at: [5, 10], edit: (s: EditorState, d: (tr: Transaction) => void) => d(s.tr.insertText("x")) },
    { name: "Backspace joining two elements before a comment", at: [3, 0], edit: joinBackward },
    { name: "Enter splitting an element before a comment", at: [0, 4], edit: splitBlock },
  ];

  for (const { name, at, edit } of edits) {
    it(`${name}: draws only what changed, and draws it right`, () => {
      const paper = mounted(true);
      paper.caretAt(at[0]!, at[1]);
      const before = ends(paper.state());
      const changed = paper.drawn(edit);
      // The comments' ends did move: the document's attributes changed.
      expect(ends(paper.state())).not.toBe(before);
      // A handful of nodes, not the paper's thousands.
      expect(changed).toBeLessThan(20);
      expect(paper.view.dom.innerHTML).toBe(paper.fresh());
    });
  }
});
