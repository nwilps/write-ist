/**
 * **Undo and Redo put a removed page break back, every way it can be
 * removed** (pre-MVP trust fixes, 2026-12-02).
 *
 * Through the manuscript session, as the Editor runs it — the same plugins,
 * the same undo (Add to Dictionary's steps among the text's), the same
 * layout and seams — and with the census beside the document: the break's
 * type, the sheets on the paper, and the seams between them.
 */
import { TextSelection, type Command, type EditorState } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { manuscriptSession, type ManuscriptSession } from "../../src/project/manuscript-session.ts";
import { FORMAT_VERSION } from "../../src/project/marker.ts";
import { NOTHING_BY_HAND } from "../../src/project/names-file.ts";
import { joinBackwards, joinForwards, removePageBreak, splitElement } from "../../src/screenplay/element-keys.ts";
import { importScreenplay } from "../../src/screenplay/import.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { layout } from "../../src/screenplay/layout.ts";
import { fakeEngine } from "../support/spell-engine.ts";

const SCRIPT =
  "INT. KITCHEN - DAY\n\nWords above the break.\n\n===\n\nWords below the break.\n\nEDWARD\nHello there.\n";

function sessionOf(source: string): ManuscriptSession {
  const refuse = () => Promise.reject(new Error("nothing is saved here"));
  const nothing = new Proxy({}, { get: () => refuse }) as Filesystem;
  const project = {
    path: "/nowhere",
    marker: { name: "Undo", formatVersion: FORMAT_VERSION, projectId: "00000000-0000-4000-8000-000000000001", format: "Feature" as const },
  };
  const document = importScreenplay(new TextEncoder().encode(source)).document;
  return manuscriptSession(
    {
      surface: screenplaySurface,
      filesystem: nothing,
      project,
      report: () => {},
      setSaved: () => {},
      setStatus: () => {},
      setGoal: () => {},
      ledger: () => undefined,
      whenSwitchedAway: () => () => {},
      whenSwitchedBack: () => () => {},
      spellEngine: fakeEngine(),
      drawSeam: () => ({}) as HTMLElement,
      drawOffer: () => ({}) as HTMLElement,
      reloaded: () => {},
      autosaveClock: { wait: () => 0, cancel: () => {} },
    },
    { opened: { project, document, format: screenplaySurface, manuscript: new Uint8Array() }, namesByHand: NOTHING_BY_HAND, goals: undefined },
  ) as unknown as ManuscriptSession;
}

/** Where the line reading `text` starts and ends. */
function lineOf(state: EditorState, text: string): { start: number; end: number } {
  let found: { start: number; end: number } | undefined;
  state.doc.forEach((node, offset) => {
    if (found === undefined && node.type.name === "element" && node.textContent === text) found = { start: offset + 1, end: offset + 1 + node.content.size };
  });
  if (found === undefined) throw new Error(`no line reads ${text}`);
  return found;
}

/** The writer at the Editor: keys run against the session, as the view dispatches them. */
function writer(source: string) {
  const session = sessionOf(source);
  const dispatch = (tr: Parameters<ManuscriptSession["apply"]>[0]) => session.apply(tr);
  const run = (command: Command) => command(session.state, dispatch);
  return {
    session,
    run,
    caret: (at: number) => session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, at))),
    select: (from: number, to: number) => session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, from, to))),
    type: (text: string) => {
      for (const character of text) session.apply(session.state.tr.insertText(character));
    },
    undo: () => session.undo(session.state, dispatch),
    redo: () => session.redo(session.state, dispatch),
  };
}

/** What the paper shows: the break's census, the sheets, and the seams between them. */
function census(session: ManuscriptSession) {
  return {
    types: session.manuscript().elements.map((element) => element.type),
    pages: session.layout.totalPages,
    seams: session.seams.find().length,
  };
}

/** Every way a writer takes a break out, from the same script. */
const REMOVALS: Record<string, (at: ReturnType<typeof writer>) => void> = {
  "Remove Page Break": (at) => void at.run(removePageBreak(lineOf(at.session.state, "===").start)),
  "Backspace at the start of the `===`": (at) => {
    at.caret(lineOf(at.session.state, "===").start);
    at.run(joinBackwards);
  },
  "Delete at the end of the `===`": (at) => {
    at.caret(lineOf(at.session.state, "===").end);
    at.run(joinForwards);
  },
  "Backspace at the start of the line below it": (at) => {
    at.caret(lineOf(at.session.state, "Words below the break.").start);
    at.run(joinBackwards);
  },
  "Delete at the end of the line above it": (at) => {
    at.caret(lineOf(at.session.state, "Words above the break.").end);
    at.run(joinForwards);
  },
  "Backspace after one `=`": (at) => {
    at.caret(lineOf(at.session.state, "===").end);
    at.run(joinBackwards) || at.session.apply(at.session.state.tr.delete(at.session.state.selection.head - 1, at.session.state.selection.head));
  },
  "a selection across it, deleted": (at) => {
    at.select(lineOf(at.session.state, "Words above the break.").end, lineOf(at.session.state, "Words below the break.").start);
    at.run(joinBackwards);
  },
};

describe("Undo puts a removed page break back, and Redo takes it out again", () => {
  for (const [how, remove] of Object.entries(REMOVALS)) {
    it(`after ${how}`, () => {
      const at = writer(SCRIPT);
      const before = at.session.state.doc;
      const broken = census(at.session);
      expect(broken.types).toContain("page-break");
      expect(broken.pages).toBe(2);

      remove(at);
      const removedDoc = at.session.state.doc;
      const removed = census(at.session);
      expect(removed.types.filter((type) => type === "page-break")).toHaveLength(0);
      expect(removed.pages).toBe(1);

      // Over and over: each Undo the break whole, each Redo the removal whole.
      for (let round = 0; round < 3; round++) {
        at.undo();
        expect(at.session.state.doc.eq(before), `${how}: undo, round ${round}`).toBe(true);
        expect(census(at.session)).toEqual(broken);
        at.redo();
        expect(at.session.state.doc.eq(removedDoc), `${how}: redo, round ${round}`).toBe(true);
        expect(census(at.session)).toEqual(removed);
      }
    });
  }

  for (const [name, source] of [
    ["one speaker either side of it", "INT. KITCHEN - DAY\n\nEDWARD\nWords above the break.\n\n===\n\nWords below the break.\n\nEDWARD\nAgain.\n"],
    ["a speech and action", "INT. KITCHEN - DAY\n\nEDWARD\nWords above the break.\n\n===\n\nWords below the break.\n\nThe door slams.\n"],
  ] as const) {
    it(`between ${name}, every way it is removed`, () => {
      for (const [how, remove] of Object.entries(REMOVALS)) {
        const at = writer(source);
        const before = at.session.state.doc;
        const broken = census(at.session);
        remove(at);
        const removedDoc = at.session.state.doc;
        const removed = census(at.session);
        expect(removed.types, how).not.toContain("page-break");
        for (let round = 0; round < 2; round++) {
          at.undo();
          expect(at.session.state.doc.eq(before), `${how}: undo ${round}`).toBe(true);
          expect(census(at.session), how).toEqual(broken);
          at.redo();
          expect(at.session.state.doc.eq(removedDoc), `${how}: redo ${round}`).toBe(true);
          expect(census(at.session), how).toEqual(removed);
        }
      }
    });
  }

  it("between two speeches by one character, taken out by Remove Page Break", () => {
    const at = writer("INT. KITCHEN - DAY\n\nEDWARD\nHello.\n\n===\n\nEDWARD\nAgain.\n");
    const before = at.session.state.doc;
    const broken = census(at.session);
    at.run(removePageBreak(lineOf(at.session.state, "===").start));
    const removedDoc = at.session.state.doc;
    for (let round = 0; round < 3; round++) {
      at.undo();
      expect(at.session.state.doc.eq(before), `undo ${round}`).toBe(true);
      expect(census(at.session)).toEqual(broken);
      at.redo();
      expect(at.session.state.doc.eq(removedDoc), `redo ${round}`).toBe(true);
    }
  });

  it("after typing that followed the removal, a step at a time", () => {
    const at = writer(SCRIPT);
    const before = at.session.state.doc;
    REMOVALS["Remove Page Break"]!(at);
    at.caret(lineOf(at.session.state, "Words below the break.").end);
    at.type(" More.");
    at.run(splitElement);
    at.type("Another line.");
    // Back through the typing, then the removal.
    for (let step = 0; step < 6 && !at.session.state.doc.eq(before); step++) at.undo();
    expect(at.session.state.doc.eq(before)).toBe(true);
    expect(census(at.session).types).toContain("page-break");
    expect(census(at.session).pages).toBe(2);
  });

  it("after the `===` was typed and the break taken out again", () => {
    const at = writer("INT. KITCHEN - DAY\n\nFirst line.\n\nSecond line.\n");
    at.caret(lineOf(at.session.state, "First line.").end);
    at.run(splitElement);
    at.type("===");
    const typed = at.session.state.doc;
    expect(census(at.session).pages).toBe(2);
    REMOVALS["Remove Page Break"]!(at);
    expect(census(at.session).pages).toBe(1);
    at.undo();
    expect(at.session.state.doc.eq(typed)).toBe(true);
    expect(census(at.session).pages).toBe(2);
    at.redo();
    expect(census(at.session).pages).toBe(1);
    at.undo();
    expect(census(at.session).pages).toBe(2);
  });

  /**
   * The defect, found here: the paper is re-packed from the sheet the caret
   * is on, and Undo and Redo change the script wherever their step was. With
   * the caret sheets below, Redo took the break out of the script and left it
   * drawn on the paper, nine sheets where there were eight.
   */
  it("with the caret sheets away from the break, the paper agrees with the script", () => {
    const scenes: string[] = [];
    for (let scene = 0; scene < 40; scene++) {
      scenes.push(
        `INT. ROOM ${scene} - DAY\n\nShe crosses the room slowly, and the light follows her to the far wall.\n\n` +
          `SPEAKER ${scene % 3}\nI told you before and I will tell you again, nothing here is what it seems.\n`,
      );
    }
    scenes.splice(12, 0, "===\n");
    const at = writer(scenes.join("\n"));
    const paperAgrees = (label: string) => {
      const full = layout(at.session.manuscript());
      expect(at.session.layout.totalPages, label).toBe(full.totalPages);
      expect(at.session.layout.pagination.pageOfElement, label).toEqual(full.pagination.pageOfElement);
      expect(at.session.seams.find().length, label).toBe(census(at.session).seams);
    };
    const farDown = () => at.caret(at.session.state.doc.content.size - 3);
    const pagesWithBreak = at.session.layout.totalPages;

    at.run(removePageBreak(lineOf(at.session.state, "===").start));
    paperAgrees("removed");
    const pagesWithout = at.session.layout.totalPages;
    expect(pagesWithout).toBe(pagesWithBreak - 1);
    for (let round = 0; round < 3; round++) {
      farDown();
      at.undo();
      paperAgrees(`undo ${round}`);
      expect(at.session.layout.totalPages).toBe(pagesWithBreak);
      farDown();
      at.redo();
      paperAgrees(`redo ${round}`);
      expect(at.session.layout.totalPages).toBe(pagesWithout);
    }
  });
});
