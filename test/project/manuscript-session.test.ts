/**
 * The manuscript session: everything between a keystroke and the paper, and
 * between the paper and the disk, with no window (the headless-editor-session
 * refactor; ADR-0024, ADR-0028, ADR-0033).
 *
 * The seam is the session's interface — transactions and outside changes in;
 * the state, the seams, the counts and what is said out. Real files in a
 * temporary folder, a driven autosave clock, a fake spelling engine.
 */
import type { ScreenplayDocument } from "../../src/screenplay/document.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAUSE, type Clock } from "../../src/project/autosave.ts";
import { MANUSCRIPT_FILE, NAMES_FILE } from "../../src/project/bundle.ts";
import { importProject } from "../../src/project/import.ts";
import type { Ledger } from "../../src/project/ledger.ts";
import {
  manuscriptSession,
  readManuscript,
  type ManuscriptSession,
  type SessionPorts,
} from "../../src/project/manuscript-session.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { openProject, type OpenedProject } from "../../src/project/open.ts";
import { serialise } from "../../src/screenplay/serialise.ts";
import { manuscriptOf } from "../../src/screenplay/editing.ts";
import { pageCount } from "../../src/screenplay/paginate.ts";
import { wordCount } from "../../src/screenplay/project-files.ts";
import { layout } from "../../src/screenplay/layout.ts";
import { paperDecorations } from "../../src/screenplay/sheets.ts";
import { TextSelection, type Transaction } from "prosemirror-state";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { startOfElement } from "../support/editor-positions.ts";
import { readFixtureBytes } from "../support/files.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import type { EditorView } from "prosemirror-view";
import type { SpellIssue } from "../../src/screenplay/spellcheck.ts";

let temporary: { path: string; remove: () => void };
beforeEach(() => {
  temporary = temporaryDirectory();
});
afterEach(() => temporary.remove());

async function aProject(fixture = "Brick-&-Steel.fountain"): Promise<OpenedProject<ScreenplayDocument>> {
  const source = join(temporary.path, fixture);
  writeFileSync(source, readFixtureBytes(fixture));
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "3f2a1c44-0000-4000-8000-0123456789ab" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  return openProject(nodeFilesystem, imported.project, screenplaySurface);
}

/** What the window would have been told, in order. */
interface Heard {
  reports: string[];
  saved: string[];
  status: string[];
  asides: ({ label: string; holds: string } | undefined)[];
  reloads: boolean[];
  switchedAway: (() => void)[];
  stopped: number;
  waiting: (() => void)[];
}

function ports(
  opened: OpenedProject<ScreenplayDocument>,
  overrides: Partial<SessionPorts> = {},
): { ports: SessionPorts; heard: Heard } {
  const heard: Heard = {
    reports: [],
    saved: [],
    status: [],
    asides: [],
    reloads: [],
    switchedAway: [],
    stopped: 0,
    waiting: [],
  };
  // The pause is driven: `waiting` holds what autosave is counting down to.
  const clock: Clock = {
    wait: (run, after) => {
      expect(after).toBe(PAUSE);
      heard.waiting.push(run);
      return run;
    },
    cancel: (pending) => {
      heard.waiting = heard.waiting.filter((run) => run !== pending);
    },
  };
  return {
    heard,
    ports: {
      surface: screenplaySurface,
      filesystem: nodeFilesystem,
      project: opened.project,
      report: (text) => heard.reports.push(text),
      setSaved: (state) => heard.saved.push(state),
      setStatus: (text, aside) => {
        heard.status.push(text);
        heard.asides.push(aside);
      },
      setGoal: () => {},
      ledger: () => undefined,
      whenSwitchedAway: (act) => {
        heard.switchedAway.push(act);
        return () => void heard.stopped++;
      },
      whenSwitchedBack: () => () => void heard.stopped++,
      spellEngine: fakeEngine(),
      drawSeam: () => ({}) as HTMLElement,
      drawOffer: () => ({}) as HTMLElement,
      reloaded: (spellingWasOn) => heard.reloads.push(spellingWasOn),
      autosaveClock: clock,
      ...overrides,
    },
  };
}

async function aSession(
  overrides: Partial<SessionPorts> = {},
  fixture?: string,
): Promise<{ session: ManuscriptSession; heard: Heard; opened: OpenedProject<ScreenplayDocument> }> {
  const opened = await aProject(fixture);
  const made = ports(opened, overrides);
  // Read through the real disk: a filesystem made to fail is for what comes after.
  const read = await readManuscript(nodeFilesystem, made.ports.project, screenplaySurface, made.ports.report);
  return { session: manuscriptSession(made.ports, read), heard: made.heard, opened };
}

/** Type a letter at the start of the n'th manuscript element's text. */
function typeInto(session: ManuscriptSession, elementIndex: number, text = "x"): void {
  const at = startOfElement(session.state, elementIndex);
  const tr = session.state.tr.setSelection(TextSelection.create(session.state.doc, at));
  session.apply(tr.insertText(text));
}

describe("opening a manuscript", () => {
  it("lays the paper out from the model, and draws a seam between every pair of sheets", async () => {
    const { session, opened } = await aSession();
    const full = layout(opened.document);
    expect(session.layout.totalPages).toBe(full.totalPages);
    expect(session.layout.pagination.pageOfElement).toEqual(full.pagination.pageOfElement);
    expect(session.seams.find().length).toBeGreaterThanOrEqual(full.totalPages - 1);
  });

  it("derives the name lists from the manuscript", async () => {
    const { session } = await aSession();
    expect(session.names.entries("character").length).toBeGreaterThan(0);
  });
});

describe("the words in a selection (pre-MVP polish, 2026-12-03)", () => {
  it("are said in the counts in the total's place while words are selected, and the total comes back when the selection goes", async () => {
    const { session, heard } = await aSession();
    const total = new Intl.NumberFormat("en-US").format(screenplaySurface.counts.words(session.state.doc));
    const from = startOfElement(session.state, 1);
    const to = startOfElement(session.state, 4);
    session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, from, to)));
    const selected = screenplaySurface.counts.selectedWords!(session.state.doc, from, to);
    expect(selected).toBeGreaterThan(0);
    expect(heard.status.at(-1)).toMatch(new RegExp(`\\| w\\. ${selected}$`));
    // What the number is, and the total's line, for the pill to keep its width by.
    expect(heard.asides.at(-1)).toEqual({ label: "Words in selection", holds: heard.status.at(-1)!.replace(/w\. \d+$/, `w. ${total}`) });
    session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, to)));
    expect(heard.status.at(-1)).toMatch(new RegExp(`\\| w\\. ${total}$`));
    expect(heard.asides.at(-1)).toBeUndefined();
  });

  it("give way to the total while the selection is not shown, and come back when it is, never counted meanwhile (2026-12-03)", async () => {
    let shown = true;
    const { session, heard } = await aSession({ selectionShown: () => shown });
    const total = new Intl.NumberFormat("en-US").format(screenplaySurface.counts.words(session.state.doc));
    const from = startOfElement(session.state, 1);
    const to = startOfElement(session.state, 4);
    session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, from, to)));
    expect(heard.asides.at(-1)?.label).toBe("Words in selection");
    // The keys leave the paper: the selection is kept, its words are not said.
    shown = false;
    const counting = vi.spyOn(screenplaySurface.counts, "selectedWords");
    try {
      session.showCounts();
      expect(heard.status.at(-1)).toMatch(new RegExp(`\\| w\\. ${total}$`));
      expect(heard.asides.at(-1)).toBeUndefined();
      expect(session.state.selection.empty).toBe(false);
      expect(counting).not.toHaveBeenCalled();
    } finally {
      counting.mockRestore();
    }
    shown = true;
    session.showCounts();
    expect(heard.asides.at(-1)?.label).toBe("Words in selection");
  });

  it("never ask whether a caret is shown: typing asks nothing more than it did", async () => {
    const asked = vi.fn(() => true);
    const { session } = await aSession({ selectionShown: asked });
    typeInto(session, 3);
    typeInto(session, 3, "y");
    expect(asked).not.toHaveBeenCalled();
  });

  it("are never counted on a keystroke whose selection is a caret: off the typing path", async () => {
    const counting = vi.spyOn(screenplaySurface.counts, "selectedWords");
    try {
      const { session } = await aSession();
      typeInto(session, 3);
      typeInto(session, 3, "y");
      expect(counting).not.toHaveBeenCalled();
    } finally {
      counting.mockRestore();
    }
  });
});

describe("a keystroke", () => {
  it("marks the work unsaved, restarts the pause and says so", async () => {
    const { session, heard } = await aSession();
    typeInto(session, 3);
    expect(session.unsaved()).toBe(true);
    expect(heard.saved.at(-1)).toBe("unsaved");
    expect(heard.waiting).toHaveLength(1);
    typeInto(session, 3);
    expect(heard.waiting).toHaveLength(1); // restarted, not stacked
  });

  it("leaves the layout, the seams and the names as a fresh read of the same words would", async () => {
    const { session } = await aSession();
    for (const index of [2, 40, 7, 60]) typeInto(session, index, "ZED ");
    const words = manuscriptOf(session.state.doc);
    const fresh = layout(words);
    expect(session.layout.pagination.pageOfElement).toEqual(fresh.pagination.pageOfElement);
    expect(session.layout.totalPages).toBe(fresh.totalPages);
    const drawn = (set: typeof session.seams) =>
      set.find().map((d) => [d.from, (d.spec as { key: string }).key]);
    expect(drawn(session.seams)).toEqual(drawn(paperDecorations(session.state.doc, fresh, () => ({}) as HTMLElement)));
  });

  it("puts the page and the words in the counts", async () => {
    const { session, heard } = await aSession();
    typeInto(session, 3);
    expect(heard.status.at(-1)).toMatch(/^p\. ~\d+ \/ \d+ \| w\. [\d,]+$/);
  });
});

/** The same filesystem with some calls made to fail. */
function failing(fails: { write?: boolean; read?: boolean }): Filesystem {
  return {
    ...nodeFilesystem,
    writeFile: (path, bytes) =>
      fails.write ? Promise.reject(new Error("the disk is full")) : nodeFilesystem.writeFile(path, bytes),
    readFile: (path) =>
      fails.read ? Promise.reject(new Error("the disk went away")) : nodeFilesystem.readFile(path),
  };
}

/** Something else rewrites the manuscript with a different one. */
function otherwiseWritten(opened: OpenedProject<ScreenplayDocument>, fixture: string): void {
  writeFileSync(join(opened.project.path, MANUSCRIPT_FILE), readFixtureBytes(fixture));
}

describe("a manuscript changed elsewhere, with nothing typed here", () => {
  it("becomes the screenplay, drawn by the same pipeline as an edit", async () => {
    const { session, heard, opened } = await aSession();
    otherwiseWritten(opened, "Big-Fish-augmented.fountain");
    await session.save();

    expect(heard.reloads).toEqual([false]);
    const words = manuscriptOf(session.state.doc);
    expect(words.elements.length).toBeGreaterThan(2000);
    const fresh = layout(words);
    expect(session.layout.totalPages).toBe(fresh.totalPages);
    expect(session.layout.pagination.pageOfElement).toEqual(fresh.pagination.pageOfElement);
    const drawn = (set: typeof session.seams) =>
      set.find().map((d) => [d.from, (d.spec as { key: string }).key]);
    expect(drawn(session.seams)).toEqual(
      drawn(paperDecorations(session.state.doc, fresh, () => ({}) as HTMLElement)),
    );
    expect(session.unsaved()).toBe(false);
    expect(heard.status.at(-1)).toContain(`/ ${fresh.totalPages} |`);
  });

  it("tells the window whether a spelling pass was running", async () => {
    const { session, heard, opened } = await aSession();
    // A pass is on in this state, as the Editor would have turned it on.
    const on = session.spellcheck.isOn(session.state);
    otherwiseWritten(opened, "Big-Fish-augmented.fountain");
    await session.save();
    expect(heard.reloads).toEqual([on]);
  });
});

describe("saving, and failing to", () => {
  it("writes what was typed and shows the pill going saving → saved", async () => {
    const { session, heard, opened } = await aSession();
    typeInto(session, 3, "QQQ");
    await session.save();
    expect(heard.saved.slice(-2)).toEqual(["saving", "saved"]);
    expect(readFileSync(join(opened.project.path, MANUSCRIPT_FILE), "utf8")).toContain("QQQ");
  });

  it("autosaves when the pause runs out", async () => {
    const { session, heard, opened } = await aSession();
    typeInto(session, 3, "PAUSED");
    heard.waiting[0]!();
    await vi.waitFor(() => expect(heard.saved.at(-1)).toBe("saved"));
    expect(readFileSync(join(opened.project.path, MANUSCRIPT_FILE), "utf8")).toContain("PAUSED");
  });

  it("says the words are only on screen when a write fails, and stays unsaved", async () => {
    const { session, heard } = await aSession({ filesystem: failing({ write: true }) });
    typeInto(session, 3);
    await session.save();
    expect(heard.reports).toHaveLength(1);
    expect(heard.reports[0]).toContain("only on screen");
    expect(heard.reports[0]).toContain("the disk is full");
    expect(heard.reports[0]).toContain("It will try again.");
    expect(heard.saved.at(-1)).toBe("unsaved");
  });

  it("says nothing is at risk when a check with nothing typed cannot read the disk", async () => {
    const { session, heard } = await aSession({ filesystem: failing({ read: true }) });
    await session.save();
    expect(heard.reports).toHaveLength(1);
    expect(heard.reports[0]).toContain("could not check whether your screenplay was changed outside it");
    expect(heard.reports[0]).not.toContain("only on screen");
  });

  it("saves when the writer switches to another application", async () => {
    const { session, heard, opened } = await aSession();
    typeInto(session, 3, "AWAY");
    heard.switchedAway[0]!();
    await vi.waitFor(() => expect(heard.saved.at(-1)).toBe("saved"));
    expect(readFileSync(join(opened.project.path, MANUSCRIPT_FILE), "utf8")).toContain("AWAY");
  });
});

/** A ledger that remembers what it was asked. */
function aLedger(fail?: Error): { ledger: Ledger; days: { id: string; name: string; words: number; pages: number }[] } {
  const days: { id: string; name: string; words: number; pages: number }[] = [];
  return {
    days,
    ledger: {
      recordOpened: () => Promise.resolve(),
      recordClosed: () => Promise.resolve(),
      recordDay: (project, { words, pages }) => {
        if (fail) return Promise.reject(fail);
        days.push({ id: project.id, name: project.name, words, pages });
        return Promise.resolve();
      },
    },
  };
}

describe("leaving", () => {
  it("saves the last words, records the day in the ledger, stops listening, and lets go", async () => {
    const { ledger, days } = aLedger();
    const { session, heard, opened } = await aSession({ ledger: () => ledger });
    typeInto(session, 3, "LAST");
    expect(await session.leave()).toBe(true);
    expect(readFileSync(join(opened.project.path, MANUSCRIPT_FILE), "utf8")).toContain("LAST");
    expect(days).toEqual([
      { id: opened.project.marker.projectId, name: opened.project.marker.name, words: expect.any(Number), pages: expect.any(Number) },
    ]);
    // Counted by the surface, from the words just saved: the typed word is in it.
    const saved = manuscriptOf(session.state.doc);
    expect(days[0]!.words).toBe(wordCount(saved));
    expect(days[0]!.pages).toBe(pageCount(saved));
    expect(days[0]!.words).toBeGreaterThan(0);
    expect(heard.stopped).toBe(2);
    expect(heard.reports).toEqual([]);
  });

  it("will not let go over a save it could not finish, and says what to expect — once", async () => {
    const { ledger, days } = aLedger();
    const { session, heard } = await aSession({ filesystem: failing({ write: true }), ledger: () => ledger });
    typeInto(session, 3);
    expect(await session.leave()).toBe(false);
    expect(heard.reports).toHaveLength(1);
    expect(heard.reports[0]).toContain("only on screen");
    expect(heard.reports[0]).toContain("This project stays open until it saves");
    expect(heard.reports[0]).not.toContain("It will try again");
    expect(days).toEqual([]); // no day is recorded for a manuscript that did not save
    expect(heard.stopped).toBe(0); // still listening: the project is still open
  });

  it("can try again after a failed leave", async () => {
    let broken = true;
    const filesystem: Filesystem = {
      ...nodeFilesystem,
      writeFile: (path, bytes) =>
        broken ? Promise.reject(new Error("the disk is full")) : nodeFilesystem.writeFile(path, bytes),
    };
    const { ledger } = aLedger();
    const { session, heard, opened } = await aSession({ filesystem, ledger: () => ledger });
    typeInto(session, 3, "RETRY");
    expect(await session.leave()).toBe(false);
    broken = false;
    expect(await session.leave()).toBe(true);
    expect(readFileSync(join(opened.project.path, MANUSCRIPT_FILE), "utf8")).toContain("RETRY");
    expect(heard.reports).toHaveLength(1);
  });

  it("still leaves when there is no ledger, and says the record did not start", async () => {
    const { session, heard } = await aSession({ ledger: () => undefined });
    expect(await session.leave()).toBe(true);
    expect(heard.reports).toHaveLength(1);
    expect(heard.reports[0]).toContain("could not record today's writing in the ledger");
    expect(heard.reports[0]).toContain("The record of your writing days did not start.");
  });

  it("still leaves when the ledger fails — it costs a chart, never the manuscript", async () => {
    const { ledger } = aLedger(new Error("ledger is read-only"));
    const { session, heard } = await aSession({ ledger: () => ledger });
    expect(await session.leave()).toBe(true);
    expect(heard.reports).toHaveLength(1);
    expect(heard.reports[0]).toContain("Your screenplay is saved. ledger is read-only");
  });
});

describe("adding and removing a name by hand", () => {
  it("writes the names file whole, and the lists hold it", async () => {
    const { session, opened } = await aSession();
    expect(session.addName("character", "Zelda")).toBe(true);
    await session.settled();
    expect(readFileSync(join(opened.project.path, NAMES_FILE), "utf8")).toBe("characters\n  ZELDA\n");
    expect(session.names.isListed("character", "ZELDA")).toBe(true);
  });

  it("keeps what was done by hand through a reload from outside, without a second copy to go stale", async () => {
    const { session, opened } = await aSession();
    const removed = session.nameList("character")[0]!;
    session.addName("character", "ZELDA");
    session.removeName("character", removed);
    await session.settled();
    otherwiseWritten(opened, "Big-Fish-augmented.fountain");
    await session.save();
    expect(session.names.added("character")).toEqual(["ZELDA"]);
    // Still removed, if the other version uses it, and not brought back by that version's uses.
    expect(session.nameList("character")).not.toContain(removed);
  });

  it("reads the names already in the bundle", async () => {
    const opened = await aProject();
    writeFileSync(join(opened.project.path, NAMES_FILE), "characters\n  KNOWN PERSON\n");
    const made = ports(opened);
    const read = await readManuscript(made.ports.filesystem, made.ports.project, screenplaySurface, made.ports.report);
    const session = manuscriptSession(made.ports, read);
    expect(session.names.isListed("character", "known person")).toBe(true);
  });

  it("refuses to change a names file it could not read, and says so", async () => {
    const opened = await aProject();
    writeFileSync(join(opened.project.path, NAMES_FILE), new Uint8Array([0xff, 0xfe, 0xfd]));
    const made = ports(opened);
    const read = await readManuscript(made.ports.filesystem, made.ports.project, screenplaySurface, made.ports.report);
    expect(made.heard.reports).toHaveLength(1);
    expect(made.heard.reports[0]).toContain("will not change them");
    const session = manuscriptSession(made.ports, read);
    const listed = session.nameList("character");
    expect(session.addName("character", "ZELDA")).toBe(false);
    expect(session.removeName("character", listed[0]!)).toBe(false);
    expect(session.nameList("character")).toEqual(listed);
  });

  it("says so when the file cannot be written, and the change holds while the project is open", async () => {
    const { session, heard } = await aSession({ filesystem: failing({ write: true }) });
    session.addName("character", "ZELDA");
    await session.settled();
    expect(heard.reports).toHaveLength(1);
    expect(heard.reports[0]).toContain("could not save the change to the list");
    expect(session.names.added("character")).toEqual(["ZELDA"]);
  });
});

/* --------------------------------------------------- Add to Dictionary */

/** An invented scene: a cue with an extension, a name merely mentioned, two headings. */
const SAMPLE = `INT. DAY ROOM - DAY

ZELDRA (V.O.)
Hello, Korvath.

Zeldra waves at QUILLAN.

EXT. KORVATH TOWER [FLASHBACK] - LATER THAT NIGHT

QUILLAN
(to Zeldra)
Hi.
`;

async function aSampleSession(names?: Uint8Array) {
  const source = join(temporary.path, "Sample.fountain");
  writeFileSync(source, SAMPLE);
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "3f2a1c44-0000-4000-8000-0123456789ac" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  const opened = await openProject(nodeFilesystem, imported.project, screenplaySurface);
  if (names !== undefined) writeFileSync(join(opened.project.path, NAMES_FILE), names);
  const engine = fakeEngine();
  const made = ports(opened, { spellEngine: engine });
  const read = await readManuscript(nodeFilesystem, made.ports.project, screenplaySurface, made.ports.report);
  const session = manuscriptSession(made.ports, read);
  return { session, engine, opened, heard: made.heard };
}

/** The flagged word `word` in the element whose text is `line`, as spellcheck would hand it over. */
function flagged(session: ManuscriptSession, line: string, word: string, nth = 0): SpellIssue {
  let issue: SpellIssue | undefined;
  session.state.doc.forEach((node, offset) => {
    if (issue !== undefined || node.textContent !== line) return;
    let index = -1;
    for (let seen = 0; seen <= nth; seen++) index = line.indexOf(word, index + 1);
    expect(index, `${word} in ${line}`).toBeGreaterThanOrEqual(0);
    const from = offset + 1 + index;
    issue = { word, from, to: from + word.length, verdict: { kind: "misspelled" } };
  });
  if (issue === undefined) throw new Error(`no element reads ${line}`);
  return issue;
}

/** The view as the Editor wires it: its state is the session's, and it dispatches into the session. */
const offPaper = (session: ManuscriptSession): EditorView =>
  ({
    get state() {
      return session.state;
    },
    dispatch: (transaction: Transaction) => session.apply(transaction),
  }) as EditorView;

/** Both lists as the session holds them, to show Add to Dictionary left them alone. */
const listsOf = (session: ManuscriptSession) => ({
  character: [...session.nameList("character")],
  location: [...session.nameList("location")],
});

describe("Add to Dictionary", () => {
  it("adds to the dictionary only: neither list, nor the names file, is touched", async () => {
    const { session, engine, opened } = await aSampleSession();
    const lists = listsOf(session);
    const heading = "EXT. KORVATH TOWER [FLASHBACK] - LATER THAT NIGHT";
    const words: [string, string][] = [
      ["ZELDRA (V.O.)", "ZELDRA"], // a cue's name
      [heading, "KORVATH"], // a heading's place
      ["Zeldra waves at QUILLAN.", "QUILLAN"], // a name mentioned in action
      ["Hello, Korvath.", "Korvath"], // dialogue
    ];
    for (const [line, word] of words) await session.addToDictionary(offPaper(session), flagged(session, line, word));
    await session.settled();
    expect(engine.added).toEqual(words.map(([, word]) => word));
    expect(listsOf(session)).toEqual(lists);
    expect(existsSync(join(opened.project.path, NAMES_FILE))).toBe(false);
  });

  it("still adds the word when the names file could not be read, and leaves that file alone", async () => {
    const unreadable = new Uint8Array([0xff, 0xfe, 0xfd]);
    const { session, engine, heard, opened } = await aSampleSession(unreadable);
    expect(heard.reports[0]).toContain("will not change them");
    await session.addToDictionary(offPaper(session), flagged(session, "ZELDRA (V.O.)", "ZELDRA"));
    await session.settled();
    expect(engine.added).toEqual(["ZELDRA"]);
    expect(new Uint8Array(readFileSync(join(opened.project.path, NAMES_FILE)))).toEqual(unreadable);
  });
});

/* ------------------------------------------ Undo of Add to Dictionary */

describe("Undo and Redo of Add to Dictionary", () => {
  /** A sample session with spellcheck on, through the view the Editor wires. */
  async function checking(names?: Uint8Array) {
    const made = await aSampleSession(names);
    const view = offPaper(made.session);
    made.session.spellcheck.setOn(view, true);
    await made.session.spellcheck.flush(view);
    /** What Ctrl+Z (or Ctrl+Y) does, once everything it set going has finished. */
    const press = async (which: "undo" | "redo"): Promise<boolean> => {
      const ran = made.session[which](made.session.state, view.dispatch, view);
      await made.session.settled();
      await made.session.spellcheck.flush(view);
      return ran;
    };
    const add = async (line: string, word: string): Promise<void> => {
      await made.session.addToDictionary(view, flagged(made.session, line, word));
      await made.session.settled();
      await made.session.spellcheck.flush(view);
    };
    const underlined = (): string[] => made.session.spellcheck.issues(made.session.state).map((issue) => issue.word);
    const text = (): string => serialise(made.session.manuscript());
    return { ...made, view, press, add, underlined, text };
  }

  it("takes a cue's name back out of the dictionary, underlined again; Redo puts it back; the lists never move", async () => {
    const { session, engine, heard, press, add, underlined, text } = await checking();
    const before = text();
    const lists = listsOf(session);
    expect(underlined()).toContain("ZELDRA");

    await add("ZELDRA (V.O.)", "ZELDRA");
    expect(engine.added).toEqual(["ZELDRA"]);
    expect(underlined()).not.toContain("ZELDRA");
    expect(listsOf(session)).toEqual(lists);

    expect(await press("undo")).toBe(true);
    expect(engine.added).toEqual([]);
    expect(underlined()).toContain("ZELDRA");
    expect(listsOf(session)).toEqual(lists);

    expect(await press("redo")).toBe(true);
    expect(engine.added).toEqual(["ZELDRA"]);
    expect(underlined()).not.toContain("ZELDRA");
    expect(listsOf(session)).toEqual(lists);

    // None of it touched the screenplay, or marked it unsaved.
    expect(text()).toBe(before);
    expect(session.unsaved()).toBe(false);
    expect(heard.saved).not.toContain("unsaved");
    expect(heard.reports).toEqual([]);
  });

  it("sits in the undo history in order with typing, and changes no text itself", async () => {
    const { session, engine, press, add, text } = await checking();
    const opened = text();
    const dialogue = elementIndexOf(session, "Hello, Korvath.");
    typeInto(session, dialogue, "Oh. ");
    const typedOnce = text();
    await add("Zeldra waves at QUILLAN.", "QUILLAN");
    expect(text()).toBe(typedOnce);
    typeInto(session, dialogue, "Well. ");
    const typedTwice = text();
    expect(engine.added).toEqual(["QUILLAN"]);

    // Back: the later typing, then the dictionary (text unchanged), then the earlier typing.
    await press("undo");
    expect(text()).toBe(typedOnce);
    expect(engine.added).toEqual(["QUILLAN"]);
    await press("undo");
    expect(text()).toBe(typedOnce);
    expect(engine.added).toEqual([]);
    await press("undo");
    expect(text()).toBe(opened);
    expect(engine.added).toEqual([]);

    // Forward, the same steps the other way.
    await press("redo");
    expect(text()).toBe(typedOnce);
    expect(engine.added).toEqual([]);
    await press("redo");
    expect(text()).toBe(typedOnce);
    expect(engine.added).toEqual(["QUILLAN"]);
    await press("redo");
    expect(text()).toBe(typedTwice);
    expect(await press("redo")).toBe(false);
  });

  it("cannot be redone once something new is typed", async () => {
    const { session, engine, press, add } = await checking();
    await add("Zeldra waves at QUILLAN.", "QUILLAN");
    await press("undo");
    typeInto(session, elementIndexOf(session, "Hello, Korvath."), "Oh. ");
    expect(await press("redo")).toBe(false);
    expect(engine.added).toEqual([]);
  });

  it("is no step at all when the word was already in the dictionary", async () => {
    const { engine, press, add, text } = await checking();
    await engine.addWord("ZELDRA");
    const before = text();
    await add("ZELDRA (V.O.)", "ZELDRA");
    expect(await press("undo")).toBe(false);
    expect(engine.added).toContain("ZELDRA");
    expect(text()).toBe(before);
  });
});

/** Which manuscript element reads `line`. */
function elementIndexOf(session: ManuscriptSession, line: string): number {
  const index = session.manuscript().elements.findIndex((element) => element.text === line);
  expect(index, line).toBeGreaterThanOrEqual(0);
  return index;
}
