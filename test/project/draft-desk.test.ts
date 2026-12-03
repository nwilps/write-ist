/**
 * The draft desk (`src/project/draft-desk.ts`): which draft is on the paper,
 * and what is put back when a move fails — with no window. The paper here is
 * made of nothing: it records what it was asked to show, and fails where a
 * test says. The drafts are real files in a temporary folder, over an invented
 * screenplay.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MANUSCRIPT_FILE, type Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { draftDesk, fileOnPaper, type OnPaper, type Paper } from "../../src/project/draft-desk.ts";
import { branchFrom, chooseOpenDraft, lockDraft, lockedDraftFile, readDrafts, TRUNK } from "../../src/project/drafts.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

const SCRIPT = "INT. FERRY - NIGHT\n\nThe engines [[c:a1 louder?]]hum[[/c:a1]].\n";
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

let temporary: { path: string; remove: () => void };
let project: Project;
beforeEach(async () => {
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-draft-desk" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
  await nodeFilesystem.writeFile(join(project.path, MANUSCRIPT_FILE), bytes(SCRIPT));
  await lockDraft(nodeFilesystem, project, { open: TRUNK, name: "1", bytes: bytes(SCRIPT), note: "", carried: true, today: "2026-11-30" });
});
afterEach(() => temporary.remove());

/** A paper of nothing: what it showed, in order, and the files it will not read. */
function fakePaper() {
  const shown: string[] = [];
  const state = { unreadable: new Set<string>(), closes: true, saves: true, cleared: 0, closed: 0, settled: 0 };
  const paper: Paper = {
    read: async (target: OnPaper) => (state.unreadable.has(fileOnPaper(target)) ? undefined : () => void shown.push(fileOnPaper(target))),
    close: async () => {
      if (!state.closes) return false;
      state.closed++;
      return true;
    },
    save: async () => state.saves,
    bytes: () => bytes(SCRIPT),
    clearComments: () => void state.cleared++,
    settle: () => void state.settled++,
  };
  return { paper, shown, state };
}

function desk(paper: Paper, said: string[] = []) {
  return draftDesk({ filesystem: nodeFilesystem, project: () => project, report: (trouble) => said.push(trouble), gone: () => false }, paper);
}

const writingIn = async (): Promise<string> => (await readDrafts(nodeFilesystem, project)).active.file;

describe("the first draft on the paper", () => {
  it("is the open draft drafts.md says the writer was in", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    const { paper, shown } = fakePaper();
    const on = desk(paper);

    await on.start();

    expect(shown).toEqual(["manuscript 1a.fountain"]);
    expect(on.live().file).toBe("manuscript 1a.fountain");
  });

  it("is the trunk's when that one will not read", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    const { paper, shown, state } = fakePaper();
    state.unreadable.add("manuscript 1a.fountain");

    await desk(paper).start();

    expect(shown).toEqual([MANUSCRIPT_FILE]);
  });
});

describe("the draft left on the paper (2026-12-02)", () => {
  it("opens again on a locked draft, read, with the open draft written in waiting, writing nothing", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    const index = readFileSync(join(project.path, "drafts.md"), "utf8");
    const { paper, shown } = fakePaper();
    const on = desk(paper);

    await on.start(lockedDraftFile("1"));

    expect(shown).toEqual([lockedDraftFile("1")]);
    expect(on.readOnly()).toBe(true);
    expect(on.live().file).toBe("manuscript 1a.fountain");
    expect(readFileSync(join(project.path, "drafts.md"), "utf8")).toBe(index);
  });

  it("opens again on an open draft that is not the one drafts.md says, without changing drafts.md", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    const index = readFileSync(join(project.path, "drafts.md"), "utf8");
    const { paper, shown } = fakePaper();
    const on = desk(paper);

    await on.start(MANUSCRIPT_FILE);

    expect(shown).toEqual([MANUSCRIPT_FILE]);
    expect(on.readOnly()).toBe(false);
    expect(readFileSync(join(project.path, "drafts.md"), "utf8")).toBe(index);
  });

  it("gives way to the open draft written in when it is gone or will not read, then to the trunk's", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    const gone = fakePaper();
    await desk(gone.paper).start("drafts/9.fountain");
    expect(gone.shown).toEqual(["manuscript 1a.fountain"]);

    const unreadable = fakePaper();
    unreadable.state.unreadable.add(lockedDraftFile("1"));
    unreadable.state.unreadable.add("manuscript 1a.fountain");
    await desk(unreadable.paper).start(lockedDraftFile("1"));
    expect(unreadable.shown).toEqual([MANUSCRIPT_FILE]);
  });
});

describe("moving to another open draft", () => {
  it("puts the one before back, and drafts.md with it, when the other will not read", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    await chooseOpenDraft(nodeFilesystem, project, TRUNK);
    const { paper, shown, state } = fakePaper();
    const on = desk(paper);
    await on.start();
    state.unreadable.add("manuscript 1a.fountain");

    await on.moveTo({ line: "1a", file: "manuscript 1a.fountain" });

    expect(shown).toEqual([MANUSCRIPT_FILE, MANUSCRIPT_FILE]);
    expect(on.showing()).toEqual({ kind: "open", open: TRUNK });
    expect(await writingIn()).toBe(MANUSCRIPT_FILE);
  });

  it("moves nothing when the paper will not close", async () => {
    await branchFrom(nodeFilesystem, project, "1");
    await chooseOpenDraft(nodeFilesystem, project, TRUNK);
    const { paper, shown, state } = fakePaper();
    const on = desk(paper);
    await on.start();
    state.closes = false;

    await on.moveTo({ line: "1a", file: "manuscript 1a.fountain" });

    expect(shown).toEqual([MANUSCRIPT_FILE]);
    expect(await writingIn()).toBe(MANUSCRIPT_FILE);
  });
});

describe("branching from a locked draft", () => {
  it("writes in the branch at once", async () => {
    const { paper, shown } = fakePaper();
    const on = desk(paper);
    await on.start();
    const [one] = (await readDrafts(nodeFilesystem, project)).locked;
    await on.read(one!);

    await on.branch();

    expect(shown).toEqual([MANUSCRIPT_FILE, lockedDraftFile("1"), "manuscript 1a.fountain"]);
    expect(await writingIn()).toBe("manuscript 1a.fountain");
  });

  it("puts things back as moving does when the branch will not read: the locked draft on the paper, and drafts.md on the open draft that waited", async () => {
    const { paper, shown, state } = fakePaper();
    const on = desk(paper);
    await on.start();
    const [one] = (await readDrafts(nodeFilesystem, project)).locked;
    await on.read(one!);
    state.unreadable.add("manuscript 1a.fountain");

    await on.branch();

    expect(shown).toEqual([MANUSCRIPT_FILE, lockedDraftFile("1"), lockedDraftFile("1")]);
    expect(on.showing()).toMatchObject({ kind: "locked", live: TRUNK });
    // Before the draft desk, drafts.md was left saying the branch: the project reopened in a draft never reached.
    expect(await writingIn()).toBe(MANUSCRIPT_FILE);
    // The branch made is kept, in the tree: nothing the writer has is deleted.
    expect(existsSync(join(project.path, "manuscript 1a.fountain"))).toBe(true);
  });
});

describe("locking", () => {
  it("copies the open draft aside, and takes its comments out only when not carried", async () => {
    const { paper, state } = fakePaper();
    const on = desk(paper);
    await on.start();

    expect(await on.lock({ name: "1.1", note: "", carry: true })).toBeUndefined();
    expect(state.cleared).toBe(0);
    expect(await on.lock({ name: "1.2", note: "after notes", carry: false })).toBeUndefined();
    expect(state.cleared).toBe(1);

    expect(readFileSync(join(project.path, lockedDraftFile("1.2")), "utf8")).toBe(SCRIPT);
  });

  it("locks nothing when the latest words would not save", async () => {
    const { paper, state } = fakePaper();
    const on = desk(paper);
    await on.start();
    state.saves = false;

    expect(await on.lock({ name: "1.1", note: "", carry: false })).toMatch(/could not save/);
    expect(existsSync(join(project.path, lockedDraftFile("1.1")))).toBe(false);
    expect(state.cleared).toBe(0);
  });

  it("is only for an open draft", async () => {
    const { paper } = fakePaper();
    const on = desk(paper);
    await on.start();
    const [one] = (await readDrafts(nodeFilesystem, project)).locked;
    await on.read(one!);

    expect(await on.lock({ name: "1.1", note: "", carry: true })).toBe("Only an open draft can be locked.");
  });
});

describe("one move at a time", () => {
  it("refuses a second move while the paper is changing over", async () => {
    let release: () => void = () => {};
    const { paper, shown } = fakePaper();
    const slow: Paper = { ...paper, close: () => new Promise<boolean>((resolve) => (release = () => resolve(true))) };
    const on = desk(slow);
    await on.start();
    const [one] = (await readDrafts(nodeFilesystem, project)).locked;

    const first = on.read(one!);
    expect(on.busy()).toBe(true);
    await on.returnToLive();
    await on.read(one!);
    release();
    await first;

    expect(shown).toEqual([MANUSCRIPT_FILE, lockedDraftFile("1")]);
    expect(on.busy()).toBe(false);
  });
});
