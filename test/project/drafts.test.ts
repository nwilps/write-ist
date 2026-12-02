/**
 * Drafts on disk (`src/project/drafts.ts`; ADR-0002, ADR-0014, ADR-0018 and
 * ADR-0025, amended 2026-11-26): the names a lock mints, `drafts.md`, several
 * open drafts, branching, and a lock that lands whole or not at all.
 *
 * Real files in a temporary folder, over invented screenplays and Brick &
 * Steel — never the writer's own.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MANUSCRIPT_FILE, type Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import {
  branchBase,
  branchFrom,
  branchedFrom,
  CannotChangeDrafts,
  chooseOpenDraft,
  cleanNote,
  continues,
  DRAFTS_FOLDER,
  DRAFTS_INDEX,
  byName,
  draftMap,
  lineOfOpenDraft,
  localDay,
  lockDraft,
  lettersNumber,
  lockNames,
  nextBranch,
  nextLetters,
  NOTE_MAX,
  numberLetters,
  openDraftFile,
  parseDraftIndex,
  parseDraftName,
  readDrafts,
  REVISION_MAX,
  serialiseDraftIndex,
  TRUNK,
  type OpenDraft,
  type DraftMap,
} from "../../src/project/drafts.ts";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { importProject } from "../../src/project/import.ts";
import { exportScreenplay, importScreenplay } from "../../src/screenplay/import.ts";
import { readFixtureBytes } from "../support/files.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

let temporary: { path: string; remove: () => void };
let project: Project;

beforeEach(async () => {
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-drafts" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
});
afterEach(() => temporary.remove());

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const at = (file: string): string => join(project.path, file);
const read = (file: string): string => readFileSync(at(file), "utf8");
const DAY = "2026-11-26";

/** Lock an open draft with whatever it says on disk now. */
async function lock(name: string, open: OpenDraft = TRUNK, note = "", carried = true): Promise<void> {
  await lockDraft(nodeFilesystem, project, { open, name, bytes: readFileSync(at(open.file)), note, carried, today: DAY });
}

/** What the next lock of an open draft would be called, as the dialog offers it. */
async function offered(open: OpenDraft = TRUNK): Promise<string[]> {
  const names = lockNames(await readDrafts(nodeFilesystem, project), open);
  return names.kind === "choose" ? [names.revision, names.newDraft] : [names.name];
}

/** Each node of the Draft Tree's map as `name@column,row`: an open draft as `open:<line>`. */
const places = (map: DraftMap): string[] =>
  map.nodes.map((node) => `${node.kind === "locked" ? node.draft.name : `open:${node.line || "trunk"}`}@${node.column},${node.row}`);
/** Each line the map draws, as `from-to`. */
const joins = (map: DraftMap): string[] => {
  const called = (at: number): string => {
    const node = map.nodes[at]!;
    return node.kind === "locked" ? node.draft.name : `open:${node.line || "trunk"}`;
  };
  return map.links.map(({ from, to }) => `${called(from)}-${called(to)}`).sort();
};

describe("a draft's name", () => {
  it("is a base, letters on a branch, and a revision: read from the right", () => {
    const cases: [string, ReturnType<typeof parseDraftName>][] = [
      ["1", { line: "", number: 1, revision: 0 }],
      ["12", { line: "", number: 12, revision: 0 }],
      ["1.1", { line: "", number: 1, revision: 1 }],
      ["3.10", { line: "", number: 3, revision: 10 }],
      ["1.99", { line: "", number: 1, revision: 99 }],
      ["2a", { line: "2a", number: 1, revision: 0 }],
      ["2b", { line: "2b", number: 1, revision: 0 }],
      ["2a.1", { line: "2a", number: 1, revision: 1 }],
      ["2b.99", { line: "2b", number: 1, revision: 99 }],
      ["1.1a", { line: "1.1a", number: 1, revision: 0 }],
      ["1.1a.99", { line: "1.1a", number: 1, revision: 99 }],
      ["2aa", { line: "2aa", number: 1, revision: 0 }],
      ["2aaa.1", { line: "2aaa", number: 1, revision: 1 }],
      // Older names, which still read: nothing mints them now.
      ["2a-2", { line: "2a", number: 2, revision: 0 }],
      ["2a-2.3", { line: "2a", number: 2, revision: 3 }],
      ["2a-2b", { line: "2a-2b", number: 1, revision: 0 }],
    ];
    for (const [text, name] of cases) expect(parseDraftName(text), text).toEqual(name);
  });

  it("is not anything else", () => {
    for (const text of ["", "0", "01", "1.0", "1.", ".1", "a", "2A", "2-2", "2a-1", "2a-", "2 a", "2ab-", "manuscript", "1.1.1", "2a.0"]) {
      expect(parseDraftName(text), text).toBeUndefined();
    }
  });

  it("is lettered on its base: 2 for 2a, 2a.1, 2b.3, 2aa and 2a-2; 1.1 for 1.1a", () => {
    expect(["2", "2a", "2a.1", "2b.3", "2aa", "2a-2", "2zz.4"].map(branchBase)).toEqual(["2", "2", "2", "2", "2", "2", "2"]);
    expect(["1.1", "1.1a", "1.1b.2", "1.10a"].map(branchBase)).toEqual(["1.1", "1.1", "1.1", "1.10"]);
    expect(["1", "1a", "12a"].map(branchBase)).toEqual(["1", "1", "12"]);
    expect(branchBase("not a draft")).toBeUndefined();
  });
});

describe("branch letters", () => {
  it("count as a spreadsheet's columns, without end: z, aa … az, ba … zz, aaa", () => {
    const counted: [string, number][] = [["a", 1], ["b", 2], ["z", 26], ["aa", 27], ["ab", 28], ["az", 52], ["ba", 53], ["zz", 702], ["aaa", 703], ["aaz", 728]];
    for (const [letters, number] of counted) {
      expect(lettersNumber(letters), letters).toBe(number);
      expect(numberLetters(number), letters).toBe(letters);
    }
    for (let number = 1; number <= 20_000; number++) expect(lettersNumber(numberLetters(number))).toBe(number);
  });
});

describe("the order of names", () => {
  const sorted = (names: string[]): string[] => [...names].sort(byName);

  it("counts revisions as numbers: 1.9 before 1.10, and 1.99 last", () => {
    expect(sorted(["1.10", "1.2", "1.99", "1.9", "1", "1.1", "2", "10"])).toEqual(["1", "1.1", "1.2", "1.9", "1.10", "1.99", "2", "10"]);
    expect(sorted(["2b.10", "2b.9", "2b", "2b.1"])).toEqual(["2b", "2b.1", "2b.9", "2b.10"]);
  });

  it("puts shorter letters first, then the alphabet: 2z before 2aa, 2az before 2ba, 2zz before 2aaa", () => {
    expect(sorted(["2aa", "2z", "2b", "2aaa", "2ba", "2az", "2a", "2zz", "2ab"])).toEqual(["2a", "2b", "2z", "2aa", "2ab", "2az", "2ba", "2zz", "2aaa"]);
  });

  it("puts a line's locks in the order they were made, older hyphens among them: 2a, 2a.1, 2a-2, 2b", () => {
    expect(sorted(["2b", "2a-2", "2a.1", "2", "2a", "2.1", "2a-2.1", "3"])).toEqual(["2", "2.1", "2a", "2a.1", "2a-2", "2a-2.1", "2b", "3"]);
    expect(sorted(["1.1a", "1a", "1.1", "1", "1.2"])).toEqual(["1", "1.1", "1.1a", "1.2", "1a"]);
  });
});

describe("an open draft's file", () => {
  it("is manuscript.fountain on the trunk, and named for its branch on a branch", () => {
    expect(openDraftFile("")).toBe(MANUSCRIPT_FILE);
    expect(openDraftFile("2a")).toBe("manuscript 2a.fountain");
    expect(lineOfOpenDraft("manuscript.fountain")).toBe("");
    expect(lineOfOpenDraft("manuscript 2a.fountain")).toBe("2a");
    expect(lineOfOpenDraft("manuscript 1.1a.fountain")).toBe("1.1a");
  });

  it("is never a copy kept beside the manuscript, or a draft's later name", () => {
    for (const name of ["manuscript changed elsewhere 2026-11-26 10.00.00.fountain", "manuscript 2.fountain", "manuscript 2a-2.fountain", "manuscript 2a.1.fountain", "notes.md", "manuscript 2a.md"]) {
      expect(lineOfOpenDraft(name), name).toBeUndefined();
    }
  });
});

describe("drafts.md", () => {
  it("is a heading, the open draft written in, and a section for each lock with its date and note", () => {
    const text = serialiseDraftIndex({
      writingIn: "manuscript 2a.fountain",
      records: new Map([
        ["2", { locked: "2026-11-24" }],
        ["1.1", { locked: "2026-11-22", note: "Tightened act two." }],
        ["1", { locked: "2026-11-20", note: "First pass, for Sam." }],
        ["10", { locked: "2026-12-01" }],
      ]),
      others: [],
    });
    expect(text).toBe(
      [
        "# Drafts",
        "",
        "Writing in: manuscript 2a.fountain",
        "",
        "## 1",
        "",
        "Locked: 2026-11-20",
        "",
        "First pass, for Sam.",
        "",
        "## 1.1",
        "",
        "Locked: 2026-11-22",
        "",
        "Tightened act two.",
        "",
        "## 2",
        "",
        "Locked: 2026-11-24",
        "",
        "## 10",
        "",
        "Locked: 2026-12-01",
        "",
      ].join("\n"),
    );
    const back = parseDraftIndex(text);
    expect(back.writingIn).toBe("manuscript 2a.fountain");
    expect(back.records.get("1")).toEqual({ locked: "2026-11-20", note: "First pass, for Sam." });
    expect(back.records.get("2")).toEqual({ locked: "2026-11-24" });
    expect(serialiseDraftIndex(back)).toBe(text);
  });

  it("keeps a section it does not know, as it was", () => {
    const text = "# Drafts\n\n## 1\n\nLocked: 2026-11-20\n\n## Someone's own heading\n\nTheir words.\n";
    const back = parseDraftIndex(text);
    expect(back.others).toEqual(["## Someone's own heading\n\nTheir words."]);
    expect(serialiseDraftIndex(back)).toContain("## Someone's own heading\n\nTheir words.\n");
  });

  it("will not read without its heading", () => {
    expect(() => parseDraftIndex("## 1\n\nLocked: 2026-11-20\n")).toThrow(/# Drafts/);
  });
});

describe("a note", () => {
  it("is one line, at most NOTE_MAX characters, put right quietly", () => {
    expect(cleanNote("  first   pass\nfor Sam ")).toBe("first pass for Sam");
    expect(cleanNote("## a heading")).toBe("a heading");
    expect([...cleanNote("é".repeat(NOTE_MAX + 40))]).toHaveLength(NOTE_MAX);
    expect(cleanNote("   ")).toBe("");
  });
});

describe("a project made before drafts", () => {
  it("is one open draft on the trunk, written in, that locks as Draft 1", async () => {
    // Only the marker and manuscript.fountain: no drafts/, no drafts.md.
    expect(readdirSync(project.path).sort()).toEqual(["details.md", "manuscript.fountain", "project.md"].filter((name) => existsSync(at(name))));
    expect(existsSync(at(DRAFTS_FOLDER))).toBe(false);
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked).toEqual([]);
    expect(drafts.open).toEqual([TRUNK]);
    expect(drafts.active).toEqual(TRUNK);
    expect(drafts.trouble).toBeUndefined();
    expect(lockNames(drafts, TRUNK)).toEqual({ kind: "first", name: "1" });
  });

  it("an imported one too: Brick & Steel opens on its manuscript, unchanged by being read", async () => {
    const source = join(temporary.path, "Brick-&-Steel.fountain");
    writeFileSync(source, readFixtureBytes("Brick-&-Steel.fountain"));
    const imported = await importProject(
      { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-brick" },
      { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
    );
    const before = readdirSync(imported.project.path).sort();
    const drafts = await readDrafts(nodeFilesystem, imported.project);
    expect(drafts.active).toEqual(TRUNK);
    expect(drafts.locked).toHaveLength(0);
    expect(readdirSync(imported.project.path).sort()).toEqual(before);
  });
});

describe("locking", () => {
  it("first locks as 1: a copy backward, byte for byte, dated, with its note, and the open draft untouched", async () => {
    writeFileSync(at(MANUSCRIPT_FILE), "INT. FERRY - NIGHT\n\nThe deck rolls.\n");
    const before = readFileSync(at(MANUSCRIPT_FILE));
    await lock("1", TRUNK, "First pass, for Sam.");

    expect(readFileSync(at("drafts/1.fountain"))).toEqual(before);
    expect(readFileSync(at(MANUSCRIPT_FILE))).toEqual(before);
    expect(read(DRAFTS_INDEX)).toBe(
      "# Drafts\n\nWriting in: manuscript.fountain\n\n## 1\n\nLocked: 2026-11-26\nComments: carried\n\nFirst pass, for Sam.\n",
    );
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.map((draft) => [draft.name, draft.locked, draft.note])).toEqual([["1", DAY, "First pass, for Sam."]]);
    expect(continues(drafts, TRUNK)?.name).toBe("1");
  });

  it("then offers a revision or a new draft, by name: 1.1 or 2, 1.2 or 2, then 2.1 or 3", async () => {
    await lock("1");
    expect(await offered()).toEqual(["1.1", "2"]);
    await lock("1.1");
    expect(await offered()).toEqual(["1.2", "2"]);
    await lock("1.2");
    await lock("2");
    expect(await offered()).toEqual(["2.1", "3"]);
    await lock("3");
    expect(await offered()).toEqual(["3.1", "4"]);
    expect(readdirSync(at(DRAFTS_FOLDER)).sort()).toEqual(["1.1.fountain", "1.2.fountain", "1.fountain", "2.fountain", "3.fountain"]);
  });

  it("refuses a name that is not next, and never writes over a locked draft", async () => {
    await lock("1");
    await expect(lock("3")).rejects.toThrow(CannotChangeDrafts);
    await expect(lock("1")).rejects.toThrow(/not the next name/);
    // A Draft 2 put there by hand is Draft 2: the next is 2.1 or 3.
    writeFileSync(at("drafts/2.fountain"), "Someone else's draft 2.\n");
    expect(await offered()).toEqual(["2.1", "3"]);
    await expect(lock("2")).rejects.toThrow(/not the next name/);
    expect(read("drafts/2.fountain")).toBe("Someone else's draft 2.\n");
  });

  it("never writes over a locked draft that arrived after the folder was read", async () => {
    await lock("1");
    writeFileSync(at("drafts/2.fountain"), "Arrived meanwhile.\n");
    // The listing missed it, as one taken a moment before it arrived would.
    const late: Filesystem = {
      ...nodeFilesystem,
      readDirectory: async (path) => (await nodeFilesystem.readDirectory(path)).filter((entry) => entry.name !== "2.fountain"),
    };
    await expect(
      lockDraft(late, project, { open: TRUNK, name: "2", bytes: encode("Mine.\n"), note: "", carried: true, today: DAY }),
    ).rejects.toThrow(/already a Draft 2/);
    expect(read("drafts/2.fountain")).toBe("Arrived meanwhile.\n");
    expect(parseDraftIndex(read(DRAFTS_INDEX)).records.has("2")).toBe(false);
  });

  it("keeps the comments in the locked copy, whatever is done to the open draft after", async () => {
    const commented = "INT. FERRY - NIGHT\n\n[[c:1 too slow]]The deck rolls.[[/c:1]]\n";
    writeFileSync(at(MANUSCRIPT_FILE), commented);
    await lock("1");
    // Unticking Carry comments forward takes them out of the open draft only.
    writeFileSync(at(MANUSCRIPT_FILE), "INT. FERRY - NIGHT\n\nThe deck rolls.\n");
    const frozen = importScreenplay(readFileSync(at("drafts/1.fountain"))).document;
    expect(frozen.comments.map((comment) => [comment.id, comment.remark])).toEqual([["1", "too slow"]]);
    expect(read("drafts/1.fountain")).toBe(commented);
  });

  it("lands whole or not at all: an index that cannot be written takes the locked file back", async () => {
    const failing: Filesystem = {
      ...nodeFilesystem,
      writeFile: (path, bytes) =>
        path.endsWith(DRAFTS_INDEX) ? Promise.reject(new Error("The disk is full.")) : nodeFilesystem.writeFile(path, bytes),
    };
    const live = readFileSync(at(MANUSCRIPT_FILE));
    await expect(
      lockDraft(failing, project, { open: TRUNK, name: "1", bytes: live, note: "", carried: true, today: DAY }),
    ).rejects.toThrow(/disk is full/);
    expect(existsSync(at("drafts/1.fountain"))).toBe(false);
    expect(existsSync(at(DRAFTS_INDEX))).toBe(false);
    expect(readFileSync(at(MANUSCRIPT_FILE))).toEqual(live);
    // And the next try is the first lock still.
    expect(await offered()).toEqual(["1"]);
  });

  it("writes nothing when the locked file itself cannot be written", async () => {
    const failing: Filesystem = {
      ...nodeFilesystem,
      writeFile: (path, bytes) =>
        path.split(/[\\/]/).slice(0, -1).includes(DRAFTS_FOLDER) ? Promise.reject(new Error("The disk is full.")) : nodeFilesystem.writeFile(path, bytes),
    };
    await expect(
      lockDraft(failing, project, { open: TRUNK, name: "1", bytes: encode("x"), note: "", carried: true, today: DAY }),
    ).rejects.toThrow(/disk is full/);
    expect(existsSync(at(DRAFTS_INDEX))).toBe(false);
    expect(readdirSync(at(DRAFTS_FOLDER))).toEqual([]);
  });

  it("never writes over a drafts.md that will not read, and locks nothing", async () => {
    writeFileSync(at(DRAFTS_INDEX), "This is not the index.\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.index).toBeUndefined();
    expect(drafts.trouble).toMatch(/could not read this project's drafts\.md/);
    await expect(lock("1")).rejects.toThrow(/Nothing was changed/);
    expect(read(DRAFTS_INDEX)).toBe("This is not the index.\n");
    expect(existsSync(at("drafts/1.fountain"))).toBe(false);
  });

  it("costs only dates and notes when drafts.md is lost: the drafts and their order are their names", async () => {
    await lock("1", TRUNK, "a note");
    await lock("2");
    await lock("2.1");
    writeFileSync(at(DRAFTS_INDEX), "# Drafts\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.map((draft) => [draft.name, draft.locked, draft.note])).toEqual([
      ["1", undefined, undefined],
      ["2", undefined, undefined],
      ["2.1", undefined, undefined],
    ]);
    expect(await offered()).toEqual(["2.2", "3"]);
  });
});

describe("branching, and several open drafts", () => {
  /** Draft 1, 2 and 3 locked on the trunk, and the trunk's open draft with words of its own. */
  async function threeDrafts(): Promise<void> {
    for (const [name, words] of [["1", "One."], ["2", "Two."], ["3", "Three."]] as const) {
      writeFileSync(at(MANUSCRIPT_FILE), `${words}\n`);
      await lock(name);
    }
    writeFileSync(at(MANUSCRIPT_FILE), "Four, being written.\n");
  }

  it("branches from an earlier draft as 2a, a new open draft that starts as a copy of it", async () => {
    await threeDrafts();
    const open = await branchFrom(nodeFilesystem, project, "2");
    expect(open).toEqual({ line: "2a", file: "manuscript 2a.fountain" });
    expect(read("manuscript 2a.fountain")).toBe("Two.\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.active).toEqual(open);
    expect(read(DRAFTS_INDEX)).toContain("Writing in: manuscript 2a.fountain");
  });

  it("does not lock or disturb the trunk's open draft, which stays open beside it", async () => {
    await threeDrafts();
    const lockedBefore = readdirSync(at(DRAFTS_FOLDER)).sort();
    await branchFrom(nodeFilesystem, project, "2");
    expect(read(MANUSCRIPT_FILE)).toBe("Four, being written.\n");
    expect(readdirSync(at(DRAFTS_FOLDER)).sort()).toEqual(lockedBefore);
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.open).toEqual([TRUNK, { line: "2a", file: "manuscript 2a.fountain" }]);
    // The trunk still locks as it would have.
    expect(lockNames(drafts, TRUNK)).toEqual({ kind: "choose", revision: "3.1", newDraft: "4" });
  });

  it("names a second departure from 2 as 2b, and one from a branch's draft with its own letter", async () => {
    await threeDrafts();
    await branchFrom(nodeFilesystem, project, "2");
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "2")).toBe("2b");
    const second = await branchFrom(nodeFilesystem, project, "2");
    expect(second.line).toBe("2b");
    const fromRevision = await branchFrom(nodeFilesystem, project, "1");
    expect(fromRevision.line).toBe("1a");
  });

  it("takes the next free letter on the base the draft sits on: from 2a it is 2b, never 2aa", async () => {
    await threeDrafts();
    const branch = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", branch);
    await lock("2a.1", branch);
    let drafts = await readDrafts(nodeFilesystem, project);
    expect(["2", "2a", "2a.1"].map((from) => nextBranch(drafts, from))).toEqual(["2b", "2b", "2b"]);
    expect((await branchFrom(nodeFilesystem, project, "2a")).line).toBe("2b");
    // 2b is taken now, so the next from 2a, 2a.1 or 2b is 2c: it never lands on a draft already there.
    drafts = await readDrafts(nodeFilesystem, project);
    expect(["2", "2a", "2a.1", "2b"].map((from) => nextBranch(drafts, from))).toEqual(["2c", "2c", "2c", "2c"]);
    expect((await branchFrom(nodeFilesystem, project, "2a.1")).line).toBe("2c");
    drafts = await readDrafts(nodeFilesystem, project);
    expect(nextBranch(drafts, "2a")).toBe("2d");
    expect(existsSync(at("manuscript 2aa.fountain"))).toBe(false);
  });

  it("keeps a pool of letters for each base: 1.1a from 1.1, never mixed with base 2's", async () => {
    for (const name of ["1", "1.1", "2"]) await lock(name);
    const two = await branchFrom(nodeFilesystem, project, "2");
    expect(two.line).toBe("2a");
    const revision = await branchFrom(nodeFilesystem, project, "1.1");
    expect(revision.line).toBe("1.1a");
    await lock("1.1a", revision);
    expect((await branchFrom(nodeFilesystem, project, "1.1a")).line).toBe("1.1b");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(["1", "1.1", "1.1a", "2", "2a"].map((from) => nextBranch(drafts, from))).toEqual(["1a", "1.1c", "1.1c", "2b", "2b"]);
  });

  it("never runs out: after z comes aa, after az ba, after zz aaa", async () => {
    await threeDrafts();
    const taken = (upTo: number): void => {
      for (let number = 1; number <= upTo; number++) writeFileSync(at(`manuscript 2${numberLetters(number)}.fountain`), "x\n");
    };
    taken(26);
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "2")).toBe("2aa");
    expect((await branchFrom(nodeFilesystem, project, "2")).line).toBe("2aa");
    taken(52);
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "2a")).toBe("2ba");
    taken(702);
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "2zz")).toBe("2aaa");
  });

  it("skips letters an older project took, 2aa and 2a-2 among them", async () => {
    mkdirSync(at(DRAFTS_FOLDER), { recursive: true });
    for (const name of ["1", "2", "2a", "2a-2", "2aa"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    for (let number = 2; number <= 26; number++) writeFileSync(at(`manuscript 2${numberLetters(number)}.fountain`), "x\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    // a to z and aa are taken, the 2a-2 by its 2a: rolling past 2z lands on 2ab.
    expect(nextLetters(drafts, "2")).toBe("2ab");
    expect(nextBranch(drafts, "2a-2")).toBe("2ab");
  });

  it("counts a name drafts.md keeps as taken, even with no file", async () => {
    await threeDrafts();
    writeFileSync(at(DRAFTS_INDEX), `${read(DRAFTS_INDEX)}\n## 2a\n\nBranched from: 2\n`);
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "2")).toBe("2b");
  });

  it("letters a branch from a revision on the revision: 1.1a, then 1.1b from 1.1a", async () => {
    await lock("1");
    await lock("1.1");
    const branch = await branchFrom(nodeFilesystem, project, "1.1");
    expect(branch.line).toBe("1.1a");
    await lock("1.1a", branch);
    expect((await branchFrom(nodeFilesystem, project, "1.1a")).line).toBe("1.1b");
    // Draft 1 is a base of its own.
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "1")).toBe("1a");
  });

  it("counts a letter as taken by a locked draft, an open draft, or a file of either", async () => {
    await threeDrafts();
    // A locked 2a with no open draft, and an open 2b never locked: both taken.
    writeFileSync(at("drafts/2a.fountain"), "Two, a.\n");
    writeFileSync(at("manuscript 2b.fountain"), "Two, b.\n");
    expect(nextBranch(await readDrafts(nodeFilesystem, project), "2")).toBe("2c");
  });

  it("never refuses a branch for want of letters", async () => {
    await threeDrafts();
    for (const letter of "abcdefghijklmnopqrstuvwxyz") writeFileSync(at(`manuscript 2${letter}.fountain`), "x\n");
    const open = await branchFrom(nodeFilesystem, project, "2");
    expect(open).toEqual({ line: "2aa", file: "manuscript 2aa.fountain" });
    expect(read(open.file)).toBe("Two.\n");
  });

  it("records the draft a branch was made from in drafts.md, as Branched from:, and keeps it through its first lock", async () => {
    await threeDrafts();
    const first = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", first);
    const second = await branchFrom(nodeFilesystem, project, "2a");
    expect(read(DRAFTS_INDEX)).toContain("## 2a\n\nBranched from: 2\nLocked: 2026-11-26\nComments: carried\n");
    expect(read(DRAFTS_INDEX)).toContain("## 2b\n\nBranched from: 2a\n");
    await lock("2b", second, "Darker.");
    expect(read(DRAFTS_INDEX)).toContain("## 2b\n\nBranched from: 2a\nLocked: 2026-11-26\nComments: carried\n\nDarker.\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(parseDraftIndex(read(DRAFTS_INDEX)).records.get("2b")).toEqual({ from: "2a", locked: DAY, carried: true, note: "Darker." });
    expect(branchedFrom(drafts, "2b")).toBe("2a");
    expect(branchedFrom(drafts, "2a")).toBe("2");
  });

  it("reads Branched from: only as a draft's name before the note; anything else is the note", () => {
    const text = "# Drafts\n\n## 2b\n\nBranched from: the ferry\n\n## 2c\n\nLocked: 2026-11-20\n\nNote.\nBranched from: 2\n";
    const index = parseDraftIndex(text);
    expect(index.records.get("2b")).toEqual({ note: "Branched from: the ferry" });
    expect(index.records.get("2c")).toEqual({ locked: "2026-11-20", note: "Note. Branched from: 2" });
  });

  it("reads an older project without Branched from: by its names, 2aa from 2a, and writes nothing on reading", async () => {
    mkdirSync(at(DRAFTS_FOLDER), { recursive: true });
    for (const name of ["1", "2", "2a"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    writeFileSync(at("manuscript 2a.fountain"), "x\n");
    writeFileSync(at("manuscript 2aa.fountain"), "x\n");
    const older = "# Drafts\n\nWriting in: manuscript 2aa.fountain\n\n## 1\n\nLocked: 2026-11-20\n\n## 2\n\nLocked: 2026-11-21\n\n## 2a\n\nLocked: 2026-11-22\n";
    writeFileSync(at(DRAFTS_INDEX), older);
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.open.map((open) => open.line)).toEqual(["", "2a", "2aa"]);
    expect(branchedFrom(drafts, "2aa")).toBe("2a");
    expect(branchedFrom(drafts, "2a")).toBe("2");
    expect(read(DRAFTS_INDEX)).toBe(older);
    expect(serialiseDraftIndex(drafts.index!)).toBe(older);
    // Not renamed, and the next branch from 2a is lettered on 2 now: 2b.
    expect(existsSync(at("manuscript 2aa.fountain"))).toBe(true);
    expect(nextBranch(drafts, "2a")).toBe("2b");
  });

  it("locks a branch first as its own name, then 2a.1 for a revision or 2b for a new draft — never 2a-2, never 3a", async () => {
    await threeDrafts();
    const branch = await branchFrom(nodeFilesystem, project, "2");
    expect(await offered(branch)).toEqual(["2a"]);
    await lock("2a", branch);
    expect(await offered(branch)).toEqual(["2a.1", "2b"]);
    await lock("2a.1", branch);
    expect(await offered(branch)).toEqual(["2a.2", "2b"]);
    await expect(lock("2a-2", branch)).rejects.toThrow(/not the next name/);
    await expect(lock("3a", branch)).rejects.toThrow(/not the next name/);
    await lock("2b", branch, "Darker.");
    // The open draft is still 2a's, and goes on from 2b: flat revisions, then the next letter.
    expect(await offered(branch)).toEqual(["2b.1", "2c"]);
    await lock("2b.1", branch);
    expect(await offered(branch)).toEqual(["2b.2", "2c"]);
    await lock("2c", branch);
    expect(await offered(branch)).toEqual(["2c.1", "2d"]);
    // 2b says what it follows, so it is on 2a's line; its revision needs nothing of its own.
    expect(read(DRAFTS_INDEX)).toContain("## 2b\n\nFollows: 2a.1\nLocked: 2026-11-26\nComments: carried\n\nDarker.\n");
    expect(read(DRAFTS_INDEX)).toContain("## 2b.1\n\nLocked: 2026-11-26\n");
    expect(read(DRAFTS_INDEX)).toContain("## 2c\n\nFollows: 2b.1\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.map((draft) => `${draft.name}:${draft.line || "trunk"}`)).toEqual([
      "1:trunk", "2:trunk", "2a:2a", "2a.1:2a", "2b:2a", "2b.1:2a", "2c:2a", "3:trunk",
    ]);
    expect(drafts.open).toEqual([TRUNK, branch]);
    expect(continues(drafts, branch)?.name).toBe("2c");
    // Another branch, from 2 or from any draft on it, takes the next free letter.
    expect(["2", "2a", "2b", "2c"].map((from) => nextBranch(drafts, from))).toEqual(["2d", "2d", "2d", "2d"]);
    // And the trunk is untouched by all of it.
    expect(await offered(TRUNK)).toEqual(["3.1", "4"]);
    expect(readdirSync(at(DRAFTS_FOLDER)).some((file) => file.includes("-"))).toBe(false);
  });

  it("steps past a letter another branch has taken: New Draft on 2a is 2c when 2b is there", async () => {
    await threeDrafts();
    const a = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", a);
    await branchFrom(nodeFilesystem, project, "2");
    expect(await offered(a)).toEqual(["2a.1", "2c"]);
  });

  it("caps revisions at .99, and then offers only New Draft, on the trunk and on a branch", async () => {
    expect(REVISION_MAX).toBe(99);
    mkdirSync(at(DRAFTS_FOLDER), { recursive: true });
    for (const name of ["1", "1.98"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    expect(await offered()).toEqual(["1.99", "2"]);
    await lock("1.99");
    const names = lockNames(await readDrafts(nodeFilesystem, project), TRUNK);
    expect(names).toEqual({ kind: "new", name: "2" });
    await expect(lock("1.100")).rejects.toThrow(/not the next name/);
    await lock("2", TRUNK, "", false);
    expect(await offered()).toEqual(["2.1", "3"]);

    const branch = await branchFrom(nodeFilesystem, project, "1.99");
    expect(branch.line).toBe("1.99a");
    for (const name of ["1.99a", "1.99a.99"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    expect(lockNames(await readDrafts(nodeFilesystem, project), branch)).toEqual({ kind: "new", name: "1.99b" });
    await lock("1.99b", branch);
    expect(await offered(branch)).toEqual(["1.99b.1", "1.99c"]);
  });

  it("counts revisions past .9 in order: after 1.9 is 1.10, and 1.10's next is 1.11", async () => {
    mkdirSync(at(DRAFTS_FOLDER), { recursive: true });
    for (const name of ["1", "1.1", "1.2", "1.9", "1.10"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.map((draft) => draft.name)).toEqual(["1", "1.1", "1.2", "1.9", "1.10"]);
    expect(continues(drafts, TRUNK)?.name).toBe("1.10");
    expect(await offered()).toEqual(["1.11", "2"]);
    expect(places(draftMap(drafts))).toEqual(["1@0,0", "1.1@1,0", "1.2@2,0", "1.9@3,0", "1.10@4,0", "open:trunk@5,0"]);
  });

  it("goes on from an older 2a-2 as it was named, and mints no hyphen after it", async () => {
    mkdirSync(at(DRAFTS_FOLDER), { recursive: true });
    for (const name of ["1", "2", "2a", "2a.1", "2a-2"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    writeFileSync(at("manuscript 2a.fountain"), "x\n");
    const older = "# Drafts\n\nWriting in: manuscript 2a.fountain\n\n## 2a-2\n\nLocked: 2026-11-26\n";
    writeFileSync(at(DRAFTS_INDEX), older);
    const branch: OpenDraft = { line: "2a", file: "manuscript 2a.fountain" };
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.filter((draft) => draft.line === "2a").map((draft) => draft.name)).toEqual(["2a", "2a.1", "2a-2"]);
    // A revision continues the draft it revises; a new draft is the next free letter, never 2a-3.
    expect(await offered(branch)).toEqual(["2a-2.1", "2b"]);
    expect(read(DRAFTS_INDEX)).toBe(older);
    const map = draftMap(drafts);
    expect(places(map)).toEqual(["1@0,0", "2@1,0", "open:trunk@2,0", "2a@2,1", "2a.1@3,1", "2a-2@4,1", "open:2a@5,1"]);
  });

  it("costs only the row of a new draft on a branch when drafts.md is lost: it is drawn from its name", async () => {
    await threeDrafts();
    const branch = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", branch);
    await lock("2b", branch);
    writeFileSync(at(DRAFTS_INDEX), "# Drafts\n");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.map((draft) => draft.name)).toEqual(["1", "2", "2a", "2b", "3"]);
    expect(drafts.locked.find((draft) => draft.name === "2b")!.line).toBe("2b");
    // Every name stays taken, so nothing lands on 2b.
    expect(nextBranch(drafts, "2")).toBe("2c");
    expect(await offered(branch)).toEqual(["2a.1", "2c"]);
  });

  it("moves between open drafts by writing only which one is in front", async () => {
    await threeDrafts();
    const branch = await branchFrom(nodeFilesystem, project, "2");
    const words = { trunk: read(MANUSCRIPT_FILE), branch: read(branch.file) };
    await chooseOpenDraft(nodeFilesystem, project, TRUNK);
    expect((await readDrafts(nodeFilesystem, project)).active).toEqual(TRUNK);
    await chooseOpenDraft(nodeFilesystem, project, branch);
    expect((await readDrafts(nodeFilesystem, project)).active).toEqual(branch);
    expect({ trunk: read(MANUSCRIPT_FILE), branch: read(branch.file) }).toEqual(words);
    // The dates are kept through it.
    expect((await readDrafts(nodeFilesystem, project)).locked.map((draft) => draft.locked)).toEqual([DAY, DAY, DAY]);
  });

  it("refuses to branch from a draft that is not locked", async () => {
    await expect(branchFrom(nodeFilesystem, project, "1")).rejects.toThrow(/no locked Draft 1/);
  });

  it("opens on the trunk when drafts.md names an open draft that is not there", async () => {
    writeFileSync(at(DRAFTS_INDEX), "# Drafts\n\nWriting in: manuscript 9z.fountain\n");
    expect((await readDrafts(nodeFilesystem, project)).active).toEqual(TRUNK);
  });
});

describe("the Draft Tree's map", () => {
  it("runs the trunk left to right, revisions stepping on from their draft, and the open draft at its tip", async () => {
    await lock("1");
    await lock("1.1");
    await lock("1.2");
    await lock("2");
    await lock("3");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(places(map)).toEqual(["1@0,0", "1.1@1,0", "1.2@2,0", "2@3,0", "3@4,0", "open:trunk@5,0"]);
    expect(map.nodes.map((node) => node.kind === "locked" && node.revision)).toEqual([false, true, true, false, false, false]);
    expect(joins(map)).toEqual(["1-1.1", "1.1-1.2", "1.2-2", "2-3", "3-open:trunk"]);
    expect([map.columns, map.rows]).toEqual([6, 1]);
  });

  it("forks branches below the draft they leave, one column on, each running to its own open draft", async () => {
    // A trunk of three, a revision, and two branches from 2.
    await lock("1");
    await lock("1.1");
    await lock("2");
    await lock("3");
    const branch = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", branch);
    await lock("2a.1", branch);
    await branchFrom(nodeFilesystem, project, "2");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(places(map)).toEqual([
      "1@0,0", "1.1@1,0", "2@2,0", "3@3,0", "open:trunk@4,0",
      "2a@3,1", "2a.1@4,1", "open:2a@5,1",
      "open:2b@3,2",
    ]);
    expect(joins(map)).toEqual(["1-1.1", "1.1-2", "2-2a", "2-open:2b", "2a-2a.1", "2a.1-open:2a", "3-open:trunk", "2-3"].sort());
    expect([map.columns, map.rows]).toEqual([6, 3]);
    const open = map.nodes.filter((node) => node.kind === "open");
    expect(open.map((node) => [node.open.line, node.after?.name, node.first])).toEqual([
      ["", "3", "1"],
      ["2a", "2a.1", "2a"],
      ["2b", undefined, "2b"],
    ]);
  });

  it("puts the branches of later drafts nearer the trunk, and a branch's own straight under it, so no line crosses another", async () => {
    await lock("1");
    await lock("2");
    await lock("3");
    const fromOne = await branchFrom(nodeFilesystem, project, "1");
    await lock("1a", fromOne);
    const fromTwo = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", fromTwo);
    expect((await branchFrom(nodeFilesystem, project, "2a")).line).toBe("2b");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(places(map)).toEqual([
      "1@0,0", "2@1,0", "3@2,0", "open:trunk@3,0",
      "2a@2,1", "open:2a@3,1",
      "open:2b@3,2",
      "1a@1,3", "open:1a@2,3",
    ]);
    expect(joins(map)).toContain("2a-open:2b");
    expect(joins(map)).not.toContain("2-open:2b");
    // Every drop from a draft to its branch passes only empty cells.
    for (const { from, to } of map.links) {
      const [a, b] = [map.nodes[from]!, map.nodes[to]!];
      for (const node of map.nodes) {
        if (node === a || node === b) continue;
        expect(node.column === a.column && node.row > a.row && node.row <= b.row, `${places(map)[map.nodes.indexOf(node)]}`).toBe(false);
      }
    }
  });

  it("forks a branch from the draft drafts.md says it was made from, not the one its name would say", async () => {
    // Trunk 1, 1.1, 2, 3; 2a from 2; 2b from 2a; 2c from 2; 1.1a from the revision.
    for (const name of ["1", "1.1", "2", "3"]) await lock(name);
    const a = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", a);
    expect((await branchFrom(nodeFilesystem, project, "2a")).line).toBe("2b");
    expect((await branchFrom(nodeFilesystem, project, "2")).line).toBe("2c");
    expect((await branchFrom(nodeFilesystem, project, "1.1")).line).toBe("1.1a");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(joins(map)).toEqual(
      ["1-1.1", "1.1-2", "2-3", "3-open:trunk", "2-2a", "2a-open:2a", "2a-open:2b", "2-open:2c", "1.1-open:1.1a"].sort(),
    );
    expect(places(map)).toEqual([
      "1@0,0", "1.1@1,0", "2@2,0", "3@3,0", "open:trunk@4,0",
      "2a@3,1", "open:2a@4,1",
      "open:2b@4,2",
      "open:2c@3,3",
      "open:1.1a@2,4",
    ]);
  });

  it("forks an older 2aa from 2a, by its name, when drafts.md says nothing of where it came from", async () => {
    await lock("1");
    await lock("2");
    writeFileSync(at("drafts/2a.fountain"), "x\n");
    writeFileSync(at("manuscript 2aa.fountain"), "x\n");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(joins(map)).toEqual(["1-2", "2-2a", "2-open:trunk", "2a-open:2aa"]);
  });

  it("draws a new draft on a branch on its branch's row, and a branch from it forking below it", async () => {
    for (const name of ["1", "2", "3"]) await lock(name);
    const a = await branchFrom(nodeFilesystem, project, "2");
    await lock("2a", a);
    await lock("2a.1", a);
    await lock("2b", a);
    await lock("2b.1", a);
    expect((await branchFrom(nodeFilesystem, project, "2b")).line).toBe("2c");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(places(map)).toEqual([
      "1@0,0", "2@1,0", "3@2,0", "open:trunk@3,0",
      "2a@2,1", "2a.1@3,1", "2b@4,1", "2b.1@5,1", "open:2a@6,1",
      "open:2c@5,2",
    ]);
    expect(joins(map)).toEqual(["1-2", "2-3", "3-open:trunk", "2-2a", "2a-2a.1", "2a.1-2b", "2b-2b.1", "2b.1-open:2a", "2b-open:2c"].sort());
    expect(map.nodes.map((node) => node.kind === "locked" && node.revision)).toEqual([false, false, false, false, false, true, false, true, false, false]);
  });

  it("draws older 2aa and 2a-2 as they were named, beside new letters on the same base", async () => {
    mkdirSync(at(DRAFTS_FOLDER), { recursive: true });
    for (const name of ["1", "2", "2a", "2a-2", "2aa"]) writeFileSync(at(`drafts/${name}.fountain`), "x\n");
    writeFileSync(at("manuscript 2a.fountain"), "x\n");
    await branchFrom(nodeFilesystem, project, "2aa");
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.open.map((open) => open.line)).toEqual(["", "2a", "2b"]);
    const map = draftMap(drafts);
    expect(joins(map)).toEqual(["1-2", "2-open:trunk", "2-2a", "2a-2a-2", "2a-2-open:2a", "2a-2aa", "2aa-open:2b"].sort());
  });

  it("draws a long name, 2aaa, like any other", async () => {
    await lock("1");
    await lock("2");
    for (let number = 1; number <= 702; number++) writeFileSync(at(`drafts/2${numberLetters(number)}.fountain`), "x\n");
    const open = await branchFrom(nodeFilesystem, project, "2");
    expect(open.line).toBe("2aaa");
    await lock("2aaa", open);
    await lock("2aaa.1", open);
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    // Under the 702 branches before it, each on its row: its own runs on from 2 like any branch.
    expect(places(map).filter((place) => place.includes("2aaa"))).toEqual(["2aaa@2,703", "2aaa.1@3,703", "open:2aaa@4,703"]);
    expect(joins(map)).toContain("2-2aaa");
  });

  it("is one open Draft 1 for a project that has never locked", async () => {
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(map).toEqual({ nodes: [{ kind: "open", open: TRUNK, after: undefined, first: "1", column: 0, row: 0, line: "" }], links: [], columns: 1, rows: 1 });
  });

  it("draws a branch whose draft is not there on a row of its own, so nothing is left out", async () => {
    await lock("1");
    writeFileSync(at("manuscript 5a.fountain"), "Left behind.\n");
    const map = draftMap(await readDrafts(nodeFilesystem, project));
    expect(places(map)).toEqual(["1@0,0", "open:trunk@1,0", "open:5a@0,1"]);
    expect(joins(map)).toEqual(["1-open:trunk"]);
  });
});

describe("drafts.md says whether a lock carried its comments forward", () => {
  it("as Comments: carried or Comments: not carried, under the day, from the lock's checkbox", async () => {
    await lock("1", TRUNK, "First pass.", true);
    await lock("2", TRUNK, "", false);
    expect(read(DRAFTS_INDEX)).toBe(
      "# Drafts\n\nWriting in: manuscript.fountain\n\n## 1\n\nLocked: 2026-11-26\nComments: carried\n\nFirst pass.\n\n## 2\n\nLocked: 2026-11-26\nComments: not carried\n",
    );
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.locked.map((draft) => [draft.name, draft.carried])).toEqual([["1", true], ["2", false]]);
    expect(serialiseDraftIndex(parseDraftIndex(read(DRAFTS_INDEX)))).toBe(read(DRAFTS_INDEX));
  });

  /** A drafts.md written before the field was kept. */
  const OLDER = "# Drafts\n\nWriting in: manuscript.fountain\n\n## 1\n\nLocked: 2026-11-20\n\nFirst pass, for Sam.\n\n## 1.1\n\nLocked: 2026-11-22\n";

  it("reads an older drafts.md without it as not recorded, and writes it back byte for byte, inventing nothing", async () => {
    const index = parseDraftIndex(OLDER);
    expect(index.records.get("1")).toEqual({ locked: "2026-11-20", note: "First pass, for Sam." });
    expect(index.records.get("1.1")).toEqual({ locked: "2026-11-22" });
    expect(serialiseDraftIndex(index)).toBe(OLDER);

    writeFileSync(at(DRAFTS_INDEX), OLDER);
    const drafts = await readDrafts(nodeFilesystem, project);
    expect(drafts.trouble).toBeUndefined();
    // Reading changed nothing.
    expect(read(DRAFTS_INDEX)).toBe(OLDER);
  });

  it("keeps older locks without it through a later lock and a move between open drafts", async () => {
    writeFileSync(at(DRAFTS_INDEX), OLDER);
    mkdirSync(at(DRAFTS_FOLDER));
    for (const name of ["1", "1.1"]) writeFileSync(at(`drafts/${name}.fountain`), `${name}\n`);
    await lock("1.2", TRUNK, "", false);
    const branch = await branchFrom(nodeFilesystem, project, "1");
    await chooseOpenDraft(nodeFilesystem, project, TRUNK);
    await chooseOpenDraft(nodeFilesystem, project, branch);
    const index = parseDraftIndex(read(DRAFTS_INDEX));
    expect(index.records.get("1")).toEqual({ locked: "2026-11-20", note: "First pass, for Sam." });
    expect(index.records.get("1.1")).toEqual({ locked: "2026-11-22" });
    expect(index.records.get("1.2")).toEqual({ locked: DAY, carried: false });
    expect(read(DRAFTS_INDEX)).toContain("## 1\n\nLocked: 2026-11-20\n\nFirst pass, for Sam.\n");
    expect(read(DRAFTS_INDEX)).toContain("## 1.1\n\nLocked: 2026-11-22\n\n## 1.2\n\nLocked: 2026-11-26\nComments: not carried\n");
    expect(read(DRAFTS_INDEX).match(/Comments:/g)).toHaveLength(1);
  });

  it("is read only before the note: a note that says Comments: carried is the note", () => {
    const text = "# Drafts\n\n## 1\n\nLocked: 2026-11-20\n\nCut the ferry.\nComments: carried\n";
    expect(parseDraftIndex(text).records.get("1")).toEqual({ locked: "2026-11-20", note: "Cut the ferry. Comments: carried" });
  });
});

describe("the day a lock is dated", () => {
  it("is the writer's own, year first", () => {
    expect(localDay(new Date(2026, 10, 26, 23, 59))).toBe("2026-11-26");
    expect(localDay(new Date(2027, 0, 3))).toBe("2027-01-03");
  });
});

describe("a locked copy", () => {
  it("is exactly what the serialiser writes for the open draft, so it opens as the same screenplay", async () => {
    const document = importScreenplay(readFixtureBytes("Brick-&-Steel.fountain")).document;
    const bytes = exportScreenplay(document);
    await lockDraft(nodeFilesystem, project, { open: TRUNK, name: "1", bytes, note: "", carried: true, today: DAY });
    const back = importScreenplay(readFileSync(at("drafts/1.fountain"))).document;
    expect(back.elements.length).toBe(document.elements.length);
    expect(back.elements.map((element) => element.type)).toEqual(document.elements.map((element) => element.type));
  });
});
