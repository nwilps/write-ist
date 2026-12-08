/**
 * Up Five Lines and Down Five Lines (Ctrl+Up, Ctrl+Down; `caret-lines.ts`,
 * 2026-12-05): the caret goes where five presses of Up or Down would put it —
 * in wrapped text, across elements of every kind and a forced page break, and
 * stopping at either end of the script. jsdom lays nothing out, so the
 * webview's Down is played (`test/support/webview-lines.ts`): a line is a
 * drawn line, a long element wrapping onto more than one. The real paper was
 * checked by hand on WebKitGTK (the pull request says how).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { CARET_LINES, moveCaretLines, moveViewCaretLines, type LinedCaret } from "../../app/src/screens/caret-lines.ts";
import { COMMANDS, commandById, commandForKey, isRebindable, keyTakenAway } from "../../app/src/workspaces/editor/commands.ts";
import { notesWorkspace } from "../../app/src/workspaces/notes/notes.ts";
import { editorStateFor } from "../../src/screenplay/editing.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { startOfElement } from "../support/editor-positions.ts";
import { playWebviewLines, putCaret } from "../support/webview-lines.ts";

// An invented script: a heading, a long action line that wraps, a cue, dialogue, a forced page break, more.
const FOUNTAIN = [
  "INT. LIGHTHOUSE - NIGHT",
  "",
  "The lamp turns over the black water, again and again, and the keeper counts the turns aloud to keep awake.",
  "",
  "MARGO",
  "(quietly)",
  "Forty-one. Forty-two.",
  "",
  "===",
  "",
  "EXT. JETTY - DAWN",
  "",
  "Gulls.",
  "",
].join("\n");

let views: EditorView[] = [];
afterEach(() => {
  for (const view of views) view.destroy();
  views = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function paper(): EditorView {
  const view = new EditorView(document.body.appendChild(document.createElement("div")), {
    state: editorStateFor(parse(FOUNTAIN)),
    // jsdom draws nothing to scroll to.
    handleScrollToSelection: () => true,
  });
  views.push(view);
  return view;
}

/** Where five presses of Down (or Up) take the caret from `at`, on a paper of its own. */
function fivePresses(at: number, direction: 1 | -1): number {
  const view = paper();
  putCaret(view, at);
  const played = playWebviewLines(view);
  for (let press = 0; press < CARET_LINES; press += 1) played.press(direction);
  const head = view.state.selection.head;
  vi.restoreAllMocks();
  return head;
}

/** Where one Ctrl+Down (or Ctrl+Up) takes the caret from `at`. */
function oneMove(at: number, direction: 1 | -1): { head: number; scrolled: boolean; textBefore: string; textAfter: string } {
  const view = paper();
  putCaret(view, at);
  playWebviewLines(view);
  const textBefore = view.state.doc.textContent;
  let scrolled = false;
  const dispatch = view.dispatch.bind(view);
  view.dispatch = (transaction) => {
    scrolled ||= transaction.scrolledIntoView;
    dispatch(transaction);
  };
  moveViewCaretLines(view, direction);
  const head = view.state.selection.head;
  vi.restoreAllMocks();
  return { head, scrolled, textBefore, textAfter: view.state.doc.textContent };
}

describe("Down Five Lines and Up Five Lines", () => {
  it("land where five presses of Down land, from every place in the script, wrapped lines counted", () => {
    const { doc } = paper().state;
    let tried = 0;
    for (let at = 1; at < doc.content.size; at += 1) {
      if (!doc.resolve(at).parent.isTextblock) continue;
      expect(oneMove(at, 1).head, `Ctrl+Down from ${at}`).toBe(fivePresses(at, 1));
      expect(oneMove(at, -1).head, `Ctrl+Up from ${at}`).toBe(fivePresses(at, -1));
      tried += 1;
    }
    expect(tried).toBeGreaterThan(150);
  });

  it("count a wrapped line as a line, and cross element kinds and a forced page break", () => {
    const view = paper();
    const heading = startOfElement(view.state, 0);
    // The heading wraps (23 characters: 2 lines), the action is 6 lines: Down five times from the
    // heading's first line is the heading's second, then the action's first four.
    const action = startOfElement(view.state, 1);
    expect(oneMove(heading + 3, 1).head).toBe(action + 3 * 20 + 3);
    // From the cue: the parenthetical, the dialogue (21 characters: 2 lines), `===`, the next heading.
    const cue = startOfElement(view.state, 2);
    const jetty = startOfElement(view.state, 6);
    expect(view.state.doc.resolve(jetty).parent.textContent).toBe("EXT. JETTY - DAWN");
    expect(view.state.doc.resolve(startOfElement(view.state, 5)).parent.attrs["type"]).toBe("page-break");
    expect(oneMove(cue, 1).head).toBe(jetty);
  });

  it("stop at the end of the script going down, and at its start going up", () => {
    const view = paper();
    const end = view.state.doc.content.size - 1;
    const last = startOfElement(view.state, 7);
    expect(view.state.doc.resolve(last).parent.textContent).toBe("Gulls.");
    expect(oneMove(last + 2, 1).head).toBe(last + 2);
    // Three lines from the end (`===`, the heading, "Gulls."): Down goes as far as the last line, and stops there.
    const pageBreak = startOfElement(view.state, 5);
    expect(oneMove(pageBreak, 1).head).toBe(last);
    expect(oneMove(pageBreak, 1).head).toBeLessThanOrEqual(end);
    expect(oneMove(startOfElement(view.state, 0) + 2, -1).head).toBe(startOfElement(view.state, 0) + 2);
  });

  it("move only the caret, never a word, and bring it into view as Down does", () => {
    const view = paper();
    const moved = oneMove(startOfElement(view.state, 0), 1);
    expect(moved.textAfter).toBe(moved.textBefore);
    expect(moved.scrolled).toBe(true);
  });

  it("drop a selection, as Down does, and go on from its end", () => {
    const view = paper();
    const action = startOfElement(view.state, 1);
    playWebviewLines(view);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, action, action + 10)));
    moveViewCaretLines(view, 1);
    expect(view.state.selection.empty).toBe(true);
    // From the selection's end, ten across; the action's sixth line is only six characters long.
    expect(view.state.selection.head).toBe(action + 5 * 20 + 6);
  });
});

describe("the rule, on its own", () => {
  /** A caret on line `at` of `lines`, a step a line. */
  const lined = (lines: number, at: number) => {
    const state = { at, settled: 0 };
    const caret: LinedCaret = {
      step: (direction) => {
        const next = state.at + direction;
        if (next < 0 || next >= lines) return false;
        state.at = next;
        return true;
      },
      settle: () => {
        state.settled += 1;
      },
    };
    return { caret, state };
  };

  it("takes five steps, and tells the editor once", () => {
    const { caret, state } = lined(100, 10);
    expect(moveCaretLines(caret, 1)).toBe(5);
    expect(state).toEqual({ at: 15, settled: 1 });
    expect(moveCaretLines(caret, -1)).toBe(5);
    expect(state.at).toBe(10);
  });

  it("stops at either end, and tells the editor nothing when the caret could not move", () => {
    const near = lined(100, 97);
    expect(moveCaretLines(near.caret, 1)).toBe(2);
    expect(near.state.at).toBe(99);
    const at = lined(100, 0);
    expect(moveCaretLines(at.caret, -1)).toBe(0);
    expect(at.state.settled).toBe(0);
  });
});

describe("their keys", () => {
  const press = (key: string, shiftKey = false) => ({ key, ctrlKey: true, altKey: false, metaKey: false, shiftKey });

  it("are Ctrl+Down and Ctrl+Up on the paper, the writer's to rebind, and no other command's", () => {
    expect(commandForKey(press("ArrowDown"), "editor")?.id).toBe("five-lines-down");
    expect(commandForKey(press("ArrowUp"), "editor")?.id).toBe("five-lines-up");
    expect(commandById("five-lines-down")!.label).toBe("Down Five Lines");
    expect(isRebindable(commandById("five-lines-down")!)).toBe(true);
    expect(isRebindable(commandById("five-lines-up")!)).toBe(true);
    const claims = COMMANDS.filter((command) => commandForKey(press("ArrowDown"), command.keys ?? "editor", [command]) !== undefined);
    expect(claims.map((command) => command.id)).toEqual(["five-lines-down"]);
    // #179's Scroll Down and Up are gone: these replace them.
    expect(commandById("scroll-down")).toBeUndefined();
    expect(commandById("scroll-up")).toBeUndefined();
  });

  it("leave Ctrl+Shift+Down and Ctrl+Shift+Up to the webview, which selects with them", () => {
    expect(commandForKey(press("ArrowDown", true), "editor")).toBeUndefined();
    expect(keyTakenAway(press("ArrowDown", true), "editor")).toBe(false);
    expect(commandForKey(press("ArrowUp", true), "editor")).toBeUndefined();
  });

  it("are declared by Notes too, the same keys, rebindable under Notes", () => {
    const rows = notesWorkspace.hotkeys!.listed().filter((row) => row.id.startsWith("notes-five-lines"));
    expect(rows.map((row) => [row.id, row.label])).toEqual([
      ["notes-five-lines-up", "Up Five Lines"],
      ["notes-five-lines-down", "Down Five Lines"],
    ]);
  });
});
