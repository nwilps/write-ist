/**
 * The project's own drafts are never an export's destination (ADR-0002: a
 * locked draft is never written again; ADR-0020: a copy over an open draft
 * would be a save that dropped the writer's comments).
 *
 * `drafts.ts` answers "is this one of the project's drafts" once, and Export
 * As PDF and Save a Copy both ask it. Before, each refused only
 * `manuscript.fountain`, so a destination of `drafts/1.fountain` or
 * `manuscript 2a.fountain` was written over.
 *
 * Real files in a temporary folder, over an invented screenplay.
 */
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CourierPrimeFaces } from "../../src/pdf/render.ts";
import { MANUSCRIPT_FILE, type Project } from "../../src/project/bundle.ts";
import { saveCopy } from "../../src/project/copy.ts";
import { fountainCopyOf } from "../../src/screenplay/fountain-copy.ts";
import { createProject } from "../../src/project/create.ts";
import {
  branchFrom,
  DRAFTS_INDEX,
  draftFileAt,
  isDraftsIndexAt,
  localDay,
  lockDraft,
  lockedDraftFile,
  TRUNK,
} from "../../src/project/drafts.ts";
import { exportPdf } from "../../src/project/export-pdf.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const font = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(join(root, "app", "public", "fonts", `CourierPrime-${name}.ttf`)));
const faces: CourierPrimeFaces = {
  regular: font("Regular"),
  bold: font("Bold"),
  italic: font("Italic"),
  boldItalic: font("BoldItalic"),
};

const SCRIPT = "INT. FERRY - NIGHT\n\nThe engines [[c:a1 louder?]]hum[[/c:a1]].\n";

let temporary: { path: string; remove: () => void };
let project: Project;

beforeEach(async () => {
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-draft-files" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
  await nodeFilesystem.writeFile(join(project.path, MANUSCRIPT_FILE), new TextEncoder().encode(SCRIPT));
  // Draft 1, locked, and a branch from it (1a), so the project has every kind of draft file.
  await lockDraft(nodeFilesystem, project, {
    open: TRUNK,
    name: "1",
    bytes: new TextEncoder().encode(SCRIPT),
    note: "",
    carried: true,
    today: localDay(new Date()),
  });
  await branchFrom(nodeFilesystem, project, "1");
});
afterEach(() => temporary.remove());

const bytesAt = (relative: string): Buffer => readFileSync(join(project.path, relative));

describe("a locked draft under drafts/", () => {
  it("is not written over by Export As PDF", async () => {
    const locked = join(project.path, lockedDraftFile("1"));
    const before = bytesAt(lockedDraftFile("1"));

    await expect(exportPdf(nodeFilesystem, project, parse(SCRIPT), faces, locked)).rejects.toThrow(/Draft 1/);

    expect(bytesAt(lockedDraftFile("1")).equals(before)).toBe(true);
  });

  it("is not written over by Save a Copy", async () => {
    const locked = join(project.path, lockedDraftFile("1"));
    const before = bytesAt(lockedDraftFile("1"));

    await expect(saveCopy(nodeFilesystem, project, fountainCopyOf(parse(SCRIPT)), locked)).rejects.toThrow(/Draft 1/);

    expect(bytesAt(lockedDraftFile("1")).equals(before)).toBe(true);
  });
});

describe("an open draft on a branch", () => {
  it("is refused as the manuscript is, by both", async () => {
    const branch = "manuscript 1a.fountain";
    const before = bytesAt(branch);

    await expect(exportPdf(nodeFilesystem, project, parse(SCRIPT), faces, join(project.path, branch))).rejects.toThrow(/own manuscript/);
    await expect(saveCopy(nodeFilesystem, project, fountainCopyOf(parse(SCRIPT)), join(project.path, branch))).rejects.toThrow(/own manuscript/);

    expect(bytesAt(branch).equals(before)).toBe(true);
  });
});

describe("the project's drafts.md (Noah, on #168)", () => {
  it("is not written over by Export As PDF or Save a Copy, and the writer is told to choose another place", async () => {
    const index = join(project.path, DRAFTS_INDEX);
    const before = bytesAt(DRAFTS_INDEX);

    await expect(exportPdf(nodeFilesystem, project, parse(SCRIPT), faces, index)).rejects.toThrow(
      "That is drafts.md, where this project keeps its drafts' names and notes. Choose another place for the PDF.",
    );
    await expect(saveCopy(nodeFilesystem, project, fountainCopyOf(parse(SCRIPT)), index)).rejects.toThrow(
      "That is drafts.md, where this project keeps its drafts' names and notes. Choose another place.",
    );

    expect(bytesAt(DRAFTS_INDEX).equals(before)).toBe(true);
  });

  it("is refused even before the project has one, and only the project's own", async () => {
    rmSync(join(project.path, DRAFTS_INDEX));
    await expect(saveCopy(nodeFilesystem, project, fountainCopyOf(parse(SCRIPT)), join(project.path, DRAFTS_INDEX))).rejects.toThrow(/drafts\.md/);
    expect(existsSync(join(project.path, DRAFTS_INDEX))).toBe(false);
    // A drafts.md somewhere else is only a file the writer chose.
    const elsewhere = join(temporary.path, DRAFTS_INDEX);
    await saveCopy(nodeFilesystem, project, fountainCopyOf(parse(SCRIPT)), elsewhere);
    expect(existsSync(elsewhere)).toBe(true);
  });
});

describe("which files are the project's drafts (drafts.ts)", () => {
  it("are the open drafts and the locked ones, and nothing else in or out of the project", () => {
    const at = (relative: string) => draftFileAt(project, join(project.path, relative));
    expect(at(MANUSCRIPT_FILE)).toEqual({ kind: "open", line: "" });
    expect(at("manuscript 1a.fountain")).toEqual({ kind: "open", line: "1a" });
    expect(at("drafts/1.fountain")).toEqual({ kind: "locked", name: "1" });
    expect(at("drafts/1.1.fountain")).toEqual({ kind: "locked", name: "1.1" });
    // Not a draft's: the index, a dated copy kept beside the manuscript, a workspace's file, a stray in drafts/.
    expect(at(DRAFTS_INDEX)).toBeUndefined();
    expect(at("manuscript changed elsewhere 2026-11-30 10.00.00.fountain")).toBeUndefined();
    expect(at("plan.md")).toBeUndefined();
    expect(at("drafts/read me.txt")).toBeUndefined();
    // Outside the project, even under the same name.
    expect(draftFileAt(project, join(temporary.path, MANUSCRIPT_FILE))).toBeUndefined();
    expect(draftFileAt(project, join(`${project.path} 2`, MANUSCRIPT_FILE))).toBeUndefined();
  });

  it("are found in a Windows path however the save dialog spells it: either separator, any case", () => {
    // Spelled, not made: this runs on Linux too, where no such folder exists.
    const windows: Project = { ...project, path: "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats" };
    expect(draftFileAt(windows, "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats\\drafts\\1.1.fountain")).toEqual({ kind: "locked", name: "1.1" });
    expect(draftFileAt(windows, "c:/users/noah/documents/write-ist/paper boats/Manuscript 1A.fountain")).toEqual({ kind: "open", line: "1a" });
    expect(draftFileAt(windows, "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats\\MANUSCRIPT.FOUNTAIN")).toEqual({ kind: "open", line: "" });
    expect(isDraftsIndexAt(windows, "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats\\Drafts.md")).toBe(true);
    expect(draftFileAt(windows, "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats 2\\manuscript.fountain")).toBeUndefined();
  });

  it("are compared with case on Linux, where Manuscript.fountain is another file", () => {
    const linux: Project = { ...project, path: "/home/noah/Documents/write-ist/Paper Boats" };
    expect(draftFileAt(linux, "/home/noah/Documents/write-ist/Paper Boats/drafts/1.fountain")).toEqual({ kind: "locked", name: "1" });
    expect(draftFileAt(linux, "/home/noah/Documents/write-ist/Paper Boats/Manuscript.fountain")).toBeUndefined();
  });
});
