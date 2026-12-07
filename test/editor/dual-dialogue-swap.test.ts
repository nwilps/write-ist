/**
 * **A dual pair stays drawn as a pair after a swap and the click that follows
 * it** (Noah, 2026-12-04).
 *
 * Noah took a pair, made it normal dialogue, made it dual again, swapped the
 * speakers, and right-clicked: the right-hand speech dropped down the paper
 * and the rule linking the two names was drawn in the wrong place.
 *
 * The menu is opened on a name, so the caret is in a cue. After the swap that
 * cue's speaker resumes a speech of their own, and its `(CONT'D)` waits for the
 * caret to leave (`maintenance.ts`). The next click moves the caret, and the
 * `(CONT'D)` is written by a transaction the plugin appends to the click's. The
 * session asked only the click's transaction whether the text had changed, so
 * the paper kept the decorations drawn for the text before it: nine positions
 * off, the pair's on the wrong blocks.
 *
 * Undoing that `(CONT'D)` had the same plugin write it again at once, and every
 * undo behind it then did nothing; the plugin now leaves undo and redo alone.
 *
 * Through the manuscript session, as the Editor runs it, with a real view in
 * jsdom drawing what the session hands it. Each step is held to what a paper
 * drawn afresh from the same text shows — the decorations and the blocks they
 * mark — and to what the result means: which cue is whose, and in which column.
 * Invented scripts only.
 */
// @vitest-environment jsdom
import { Selection, type Command } from "prosemirror-state";
import { EditorView, type DecorationSet } from "prosemirror-view";
import { afterEach, describe, expect, it } from "vitest";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { manuscriptSession, type ManuscriptSession } from "../../src/project/manuscript-session.ts";
import { FORMAT_VERSION } from "../../src/project/marker.ts";
import { NOTHING_BY_HAND } from "../../src/project/names-file.ts";
import { makeDualDialogue, makeNormalDialogue, swapSpeakers } from "../../src/screenplay/dual-dialogue.ts";
import { exportScreenplay, importScreenplay } from "../../src/screenplay/import.ts";
import { layout } from "../../src/screenplay/layout.ts";
import { pageAtElement } from "../../src/screenplay/paginate.ts";
import { paperDecorations } from "../../src/screenplay/sheets.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { fakeEngine } from "../support/spell-engine.ts";

/** TEODOR speaks, is interrupted, and then a pair: MARGO, and TEODOR beside her. */
const LIGHTHOUSE =
  "INT. LIGHTHOUSE - NIGHT\n\n" +
  "TEODOR\nWho is there?\n\n" +
  "Margo climbs in through the window.\n\n" +
  "MARGO\nThe lamp is out again. Someone has to climb the stairs.\n\n" +
  "TEODOR ^\nNot me.\n";

/** The session's layout, as the screenplay surface lays it out. */
const laidOut = (at: { session: ManuscriptSession }): ReturnType<typeof layout> => at.session.layout as ReturnType<typeof layout>;

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

function sessionOf(source: string, options: { readOnly?: boolean; wrote?: string[] } = {}): ManuscriptSession {
  const refuse = (...args: unknown[]) => {
    options.wrote?.push(String(args[0]));
    return Promise.reject(new Error("nothing is written here"));
  };
  const nothing = new Proxy({}, { get: () => refuse }) as Filesystem;
  const project = {
    path: "/nowhere",
    marker: { name: "Lighthouse", formatVersion: FORMAT_VERSION, projectId: "00000000-0000-4000-8000-000000000004", format: "Feature" as const },
  };
  const document = importScreenplay(encode(source)).document;
  const div = () => globalThis.document.createElement("div");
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
      drawSeam: div,
      drawOffer: div,
      reloaded: () => {},
      autosaveClock: { wait: () => 0, cancel: () => {} },
      ...(options.readOnly === true ? { readOnly: true } : {}),
    },
    { opened: { project, document, format: screenplaySurface, manuscript: encode(source) }, namesByHand: NOTHING_BY_HAND, goals: undefined },
  ) as unknown as ManuscriptSession;
}

afterEach(() => {
  document.body.replaceChildren();
});

/** The paper: a view drawing whatever the session holds, as the Editor's does. */
function paperOf(session: ManuscriptSession, decorations: () => DecorationSet = () => session.seams): EditorView {
  const host = document.createElement("div");
  document.body.append(host);
  const view: EditorView = new EditorView(host, {
    state: session.state,
    decorations,
    nodeViews: screenplaySurface.paper.nodeViews,
    dispatchTransaction: (transaction) => {
      session.apply(transaction);
      view.updateState(session.state);
    },
  });
  return view;
}

/** The writer at the paper: a right-click puts the caret where it points, and the menu runs there. */
function writer(source: string, options: { readOnly?: boolean; wrote?: string[] } = {}) {
  const session = sessionOf(source, options);
  const view = paperOf(session);
  /** Where the `nth` element reading `text` (or beginning with it) starts, plus `into`. */
  const at = (text: string, nth = 1, into = 1): number => {
    let found = -1;
    let seen = 0;
    view.state.doc.forEach((node, offset) => {
      if (found === -1 && node.textContent.startsWith(text) && ++seen === nth) found = offset + 1 + into;
    });
    if (found === -1) throw new Error(`no line ${nth} reads ${text}`);
    return found;
  };
  const rightClick = (position: number, command?: (at: number) => Command): void => {
    view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(position))));
    command?.(position)(view.state, view.dispatch);
  };
  return {
    session,
    view,
    at,
    rightClick,
    text: () => decode(exportScreenplay(session.manuscript())),
    undo: () => session.undo(view.state, view.dispatch),
    redo: () => session.redo(view.state, view.dispatch),
  };
}

/** Each decoration as what it is and where: the same places, each saying the same. */
const said = (set: DecorationSet): string[] =>
  set.find().map((d) => `${d.from}-${d.to} ${String((d.spec as { key?: unknown }).key)}`).sort();

/** The blocks of the paper as drawn: type, classes, column and the custom properties set on each. */
const blocks = (view: EditorView): string[] =>
  [...view.dom.querySelectorAll(":scope > [data-element]")].map(
    (block) =>
      `${block.getAttribute("data-element")}|${block.getAttribute("class") ?? ""}|` +
      `${block.getAttribute("data-dual-column") ?? ""}|${(block as HTMLElement).style.cssText}|${block.textContent}`,
  );

/** What a paper drawn afresh from the session's text shows. */
function drawnAfresh(session: ManuscriptSession): { decorations: DecorationSet; blocks: string[] } {
  const decorations = paperDecorations(session.state.doc, layout(session.manuscript()), () => document.createElement("div"));
  const fresh = paperOf(session, () => decorations);
  const drawn = blocks(fresh);
  fresh.destroy();
  return { decorations, blocks: drawn };
}

/** The paper the writer sees is the paper the text makes. */
function expectDrawnRightly(at: ReturnType<typeof writer>): void {
  const fresh = drawnAfresh(at.session);
  expect(said(at.session.seams)).toEqual(said(fresh.decorations));
  expect(blocks(at.view)).toEqual(fresh.blocks);
}

/** The block drawn for the element reading `text`. */
function blockOf(view: EditorView, text: string): HTMLElement {
  const found = [...view.dom.querySelectorAll<HTMLElement>(":scope > [data-element]")].find((block) => block.textContent === text);
  if (found === undefined) throw new Error(`no block reads ${text}`);
  return found;
}

/** Noah's steps, each from the menu opened on the right-hand speaker's name. */
function noahsSequence(at: ReturnType<typeof writer>): void {
  at.rightClick(at.at("TEODOR", 2), makeNormalDialogue);
  at.rightClick(at.at("TEODOR", 2), makeDualDialogue);
  at.rightClick(at.at("TEODOR", 2), swapSpeakers);
}

describe("a pair made normal, made dual again and swapped", () => {
  it("is still drawn as the pair after the next right-click (Noah's report)", () => {
    const at = writer(LIGHTHOUSE);
    noahsSequence(at);
    expectDrawnRightly(at);

    // The next right-click, anywhere off the name: the caret leaves the cue.
    at.rightClick(at.at("Margo climbs in"));

    // What it means: TEODOR resumes his speech, so his cue — now the left-hand
    // one — takes its `(CONT'D)`, and MARGO is the right-hand speech, carrying the caret.
    expect(at.text()).toBe(
      "INT. LIGHTHOUSE - NIGHT\n\nTEODOR\nWho is there?\n\nMargo climbs in through the window.\n\n" +
        "TEODOR (CONT'D)\nNot me.\n\nMARGO ^\nThe lamp is out again. Someone has to climb the stairs.\n",
    );
    expectDrawnRightly(at);

    // And on the paper: MARGO's name pulled back up beside TEODOR's, and the
    // link rule placed from the names as they now read.
    const right = blockOf(at.view, "MARGO");
    expect(right.classList.contains("dual-right-first")).toBe(true);
    expect(right.getAttribute("data-dual-column")).toBe("right");
    expect(right.style.getPropertyValue("--dual-left-rows")).toBe("2");
    const left = blockOf(at.view, "TEODOR (CONT'D)");
    expect(left.classList.contains("dual-first")).toBe(true);
    expect(left.style.getPropertyValue("--dual-name-left")).toBe("calc(15 * var(--ch))");
    expect(left.style.getPropertyValue("--dual-name-right")).toBe("calc(5 * var(--ch))");
    expect(blockOf(at.view, "Not me.").getAttribute("data-dual-column")).toBe("left");
  });

  it("is drawn rightly at every step, with a left-click or the arrow keys as the next move too", () => {
    for (const move of ["left-click", "arrow"] as const) {
      const at = writer(LIGHTHOUSE);
      noahsSequence(at);
      if (move === "left-click") at.view.dispatch(at.view.state.tr.setSelection(Selection.near(at.view.state.doc.resolve(at.at("Not me.")))));
      else at.view.dispatch(at.view.state.tr.setSelection(Selection.near(at.view.state.doc.resolve(at.view.state.selection.head + 8))));
      expect(at.text(), move).toContain("TEODOR (CONT'D)\nNot me.\n\nMARGO ^\n");
      expectDrawnRightly(at);
    }
  });

  it("is laid out afresh, so the page count and the caret's page are the text's", () => {
    const at = writer(LIGHTHOUSE);
    noahsSequence(at);
    at.rightClick(at.at("Margo climbs in"));
    const fresh = layout(at.session.manuscript());
    expect(laidOut(at).pagination.chunks).toEqual(fresh.pagination.chunks);
    expect(pageAtElement(laidOut(at).pagination, 2)).toBe(1);
  });

  it("swapped twice is the script it was, drawn as it was", () => {
    // No one here resumes a speech, so no `(CONT'D)` is written on the way:
    // one that is stays when the pair is turned back (ADR-0026, add-only).
    const at = writer(LIGHTHOUSE.replace("TEODOR\nWho is there?\n\n", ""));
    const before = { text: at.text(), decorations: said(at.session.seams), blocks: blocks(at.view) };
    at.rightClick(at.at("Not me."), swapSpeakers);
    at.rightClick(at.at("Not me."), swapSpeakers);
    expect(at.text()).toBe(before.text);
    expect(said(at.session.seams)).toEqual(before.decorations);
    expect(blocks(at.view)).toEqual(before.blocks);
    expectDrawnRightly(at);
  });

  it("undone step by step is the script it was, and redone is the script it became, drawn rightly throughout", () => {
    const at = writer(LIGHTHOUSE);
    const start = { text: at.text(), decorations: said(at.session.seams) };
    noahsSequence(at);
    at.rightClick(at.at("Margo climbs in"));
    const end = { text: at.text(), decorations: said(at.session.seams) };

    let undone = 0;
    while (at.text() !== start.text && undone < 10) {
      at.undo();
      undone += 1;
      expectDrawnRightly(at);
    }
    expect(at.text()).toBe(start.text);
    expect(said(at.session.seams)).toEqual(start.decorations);

    for (let i = 0; i < undone; i++) {
      at.redo();
      expectDrawnRightly(at);
    }
    expect(at.text()).toBe(end.text);
    expect(said(at.session.seams)).toEqual(end.decorations);
  });

  it("saved and opened again reads back byte for byte, and is drawn as it was", () => {
    const at = writer(LIGHTHOUSE);
    noahsSequence(at);
    at.rightClick(at.at("Margo climbs in"));
    const saved = at.text();

    const reopened = writer(saved);
    expect(reopened.text()).toBe(saved);
    expect(said(reopened.session.seams)).toEqual(said(at.session.seams));
    expect(blocks(reopened.view)).toEqual(blocks(at.view));
    expectDrawnRightly(reopened);
  });
});

describe("the same steps elsewhere on the paper", () => {
  const filler = (lines: number): string =>
    Array.from({ length: lines }, (_, i) => `Waves break on the rocks below, wave ${i + 1}, and the gulls cry out.\n\n`).join("");
  const scene = (before: number): string =>
    "INT. LIGHTHOUSE - NIGHT\n\n" + filler(before) +
    "TEODOR\nWho is there?\n\nMargo climbs in through the window.\n\n" +
    "MARGO\nThe lamp is out again. Someone has to climb the stairs.\n\nTEODOR ^\nNot me.\n\n" +
    "EXT. QUAY - NIGHT\n\nANNA\nLanterns, all of them.\n\nPIET ^\nAll of them.\n\nThe boat comes in.\n";

  /** The page of the pair's first cue (`MARGO`) and of the line just above it. */
  function pagesAround(source: string): { pair: number; above: number; below: number } {
    const document = importScreenplay(encode(source)).document;
    const pagination = layout(document).pagination;
    const index = document.elements.findIndex((element) => element.text === "MARGO");
    return {
      pair: pageAtElement(pagination, index),
      above: pageAtElement(pagination, index - 1),
      below: pageAtElement(pagination, index + 4),
    };
  }

  it("with a second pair on the paper, which is left as it was", () => {
    const at = writer(scene(0));
    noahsSequence(at);
    at.rightClick(at.at("Margo climbs in"));
    expectDrawnRightly(at);
    expect(blockOf(at.view, "PIET").classList.contains("dual-right-first")).toBe(true);
    expect(blockOf(at.view, "ANNA").classList.contains("dual-first")).toBe(true);
  });

  it("with the pair at the top of a sheet and at the foot of one", () => {
    // Found, not assumed: the filler that puts the pair first on page 2, and
    // the filler that leaves it last on page 1.
    const counts = Array.from({ length: 50 }, (_, i) => i + 10);
    const top = counts.find((n) => {
      const pages = pagesAround(scene(n));
      return pages.pair === 2 && pages.above === 1;
    });
    const foot = counts.find((n) => {
      const pages = pagesAround(scene(n));
      return pages.pair === 1 && pagesAround(scene(n + 1)).pair === 2;
    });
    expect(top).toBeDefined();
    expect(foot).toBeDefined();
    for (const lines of [top!, foot!]) {
      const at = writer(scene(lines));
      noahsSequence(at);
      at.rightClick(at.at("Waves break", 1));
      expect(at.text(), `${lines} lines`).toContain("TEODOR (CONT'D)\nNot me.\n\nMARGO ^\n");
      expectDrawnRightly(at);
    }
  });

  it("with the pair pushed over a page break, which it moves whole (ADR-0037: a band is never split)", () => {
    const counts = Array.from({ length: 50 }, (_, i) => i + 10);
    const pushed = counts.find((n) => pagesAround(scene(n)).pair === 1 && pagesAround(scene(n + 1)).pair === 2)! + 1;
    const at = writer(scene(pushed));
    noahsSequence(at);
    at.rightClick(at.at("Waves break", 1));
    expectDrawnRightly(at);
    // One band, all four of its elements, on the sheet after the break: no
    // seam falls between its blocks.
    const document = at.session.manuscript();
    const left = document.elements.findIndex((element) => element.text === "TEODOR (CONT'D)");
    const bands = laidOut(at).pagination.chunks.filter((chunk) => chunk.band?.members.some((member) => member.elementIndex === left));
    expect(bands).toHaveLength(1);
    expect(bands[0]!.page).toBe(2);
    expect(bands[0]!.band!.members.map((member) => member.elementIndex)).toEqual([left, left + 1, left + 2, left + 3]);
    const from = at.at("TEODOR (CONT'D)", 1, 0) - 1;
    const to = at.at("The lamp is out again", 1, 0) - 1;
    const seams = at.session.seams.find().filter((decoration) => decoration.from === decoration.to);
    expect(seams.filter((seam) => seam.from > from && seam.from <= to)).toEqual([]);
    expect(seams.some((seam) => seam.from <= from)).toBe(true);
  });
});

describe("on a locked draft", () => {
  it("making normal, making dual and swapping change nothing, the caret still moves, and nothing is written", () => {
    const wrote: string[] = [];
    const at = writer(LIGHTHOUSE, { readOnly: true, wrote });
    const before = { text: at.text(), decorations: said(at.session.seams), blocks: blocks(at.view) };
    noahsSequence(at);
    at.rightClick(at.at("Margo climbs in"));
    expect(at.session.state.selection.head).toBe(at.at("Margo climbs in"));
    expect(at.text()).toBe(before.text);
    expect(said(at.session.seams)).toEqual(before.decorations);
    expect(blocks(at.view)).toEqual(before.blocks);
    expect(at.session.unsaved()).toBe(false);
    expect(wrote).toEqual([]);
  });
});
