/**
 * The disk a workspace's toolbox hands it, scoped to the files its manifest
 * declares (`WorkspaceFiles.disk`, ADR-0046, PR 2, step 9) — what the Editor's
 * manuscript session, drafts and goals now write through — and the disk an
 * export writes through, which only writes where it was told.
 *
 * Real files in a temporary folder, an invented project. No corpus.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Project } from "../../src/project/bundle.ts";
import { chosenPlaceDisk, workspaceFiles } from "../../src/project/workspace-files.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";

/** The Editor's declaration. */
const DECLARED = ["manuscript.fountain", "manuscript *.fountain", "drafts/", "drafts.md", "goals.md"];

let temporary: { path: string; remove: () => void };
let project: Project;
const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

beforeEach(() => {
  temporary = temporaryDirectory();
  const path = join(temporary.path, "Paper Boats");
  mkdirSync(path);
  for (const [name, text] of [
    ["project.md", "marker"],
    ["manuscript.fountain", "INT. A - DAY\n"],
    ["manuscript 2a.fountain", "INT. B - DAY\n"],
    ["names.txt", "characters\n  EDWARD\n"],
    ["plan.md", "cards"],
  ]) writeFileSync(join(path, name!), text!);
  project = { path, marker: { name: "Paper Boats", projectId: "id-boats", formatVersion: 1, format: "Feature" } } as unknown as Project;
});
afterEach(() => temporary.remove());

const diskOf = (here?: () => Project | undefined) =>
  workspaceFiles({ filesystem: nodeFilesystem, project: () => project, declared: DECLARED }).disk(here);

describe("the scoped disk", () => {
  it("reads and writes the declared files, open drafts by their pattern, and the declared folder", async () => {
    const disk = diskOf();
    expect(new TextDecoder().decode(await disk.readFile(join(project.path, "manuscript 2a.fountain")))).toBe("INT. B - DAY\n");
    await disk.writeFile(join(project.path, "manuscript.fountain"), encode("Saved.\n"));
    await disk.writeFile(join(project.path, "goals.md"), encode("goals"));
    await disk.createDirectory(join(project.path, "drafts"));
    await disk.writeFile(join(project.path, "drafts", "1.fountain"), encode("Locked.\n"));
    expect(readFileSync(join(project.path, "manuscript.fountain"), "utf8")).toBe("Saved.\n");
    expect((await disk.readDirectory(join(project.path, "drafts"))).map((entry) => entry.name)).toEqual(["1.fountain"]);
  });

  it("lists only what is declared in the project's folder", async () => {
    const disk = diskOf();
    const names = (await disk.readDirectory(project.path)).map((entry) => entry.name).sort();
    expect(names).toEqual(["manuscript 2a.fountain", "manuscript.fountain"]);
  });

  it("refuses everything else before the disk is asked: other workspaces' files, the marker, the names file, outside, folders", async () => {
    const disk = diskOf();
    for (const name of ["project.md", "names.txt", "plan.md", "notes/a.md", "manuscript.txt", "drafts/../project.md"]) {
      await expect(disk.writeFile(join(project.path, name), encode("over it")), name).rejects.toThrow(/not one of this workspace's files/);
    }
    await expect(disk.readFile(join(temporary.path, "elsewhere.fountain"))).rejects.toThrow();
    await expect(disk.moveFolder(project.path, join(temporary.path, "moved"))).rejects.toThrow();
    await expect(disk.removeEmptyFolder(project.path)).rejects.toThrow();
    expect(readFileSync(join(project.path, "project.md"), "utf8")).toBe("marker");
    expect(readFileSync(join(project.path, "names.txt"), "utf8")).toBe("characters\n  EDWARD\n");
  });

  it("follows a rename the caller has made before the shell has heard, and only for the same project", async () => {
    const moved = join(temporary.path, "Paper Ships");
    mkdirSync(moved);
    const renamed = { ...project, path: moved };
    await diskOf(() => renamed).writeFile(join(moved, "manuscript.fountain"), encode("Moved.\n"));
    expect(readFileSync(join(moved, "manuscript.fountain"), "utf8")).toBe("Moved.\n");
    const other = { ...renamed, marker: { ...project.marker, projectId: "id-other" } };
    await expect(diskOf(() => other).writeFile(join(moved, "goals.md"), encode("x"))).rejects.toThrow();
    expect(existsSync(join(moved, "goals.md"))).toBe(false);
  });
});

describe("an export's disk", () => {
  it("writes only through the write it is given, and does nothing else", async () => {
    const written: string[] = [];
    const disk = chosenPlaceDisk(async (path) => void written.push(path));
    await disk.writeFile("/out/copy.fountain", encode("x"));
    expect(written).toEqual(["/out/copy.fountain"]);
    await expect(disk.readFile("/out/copy.fountain")).rejects.toThrow();
    await expect(disk.exists("/out/copy.fountain")).rejects.toThrow();
  });
});

describe("whether a chosen place is one of the workspace's own files (sameFile)", () => {
  it("answers only of a declared file, reading nothing, and tells the manuscript from another file by the disk", async () => {
    const disk = diskOf();
    const manuscript = join(project.path, "manuscript.fountain");
    const elsewhere = join(temporary.path, "elsewhere.fountain");
    writeFileSync(elsewhere, "Somewhere else.\n");
    expect(await disk.sameFile(manuscript, manuscript)).toBe(true);
    expect(await disk.sameFile(elsewhere, manuscript)).toBe(false);
    // The disk decides: the same file where the disk ignores case (macOS by default), another where it keeps it.
    const shouted = join(project.path, "Manuscript.fountain");
    expect(await disk.sameFile(shouted, manuscript)).toBe(existsSync(shouted));
    // Never of a file the workspace did not declare.
    await expect(disk.sameFile(manuscript, join(project.path, "project.md"))).rejects.toThrow(/not one of this workspace's files/);
  });

  it("is refused by an export's disk unless the workspace's own answer is handed to it", async () => {
    const manuscript = join(project.path, "manuscript.fountain");
    await expect(chosenPlaceDisk(async () => {}).sameFile(manuscript, manuscript)).rejects.toThrow(/only where it was asked/);
    const disk = diskOf();
    const exporting = chosenPlaceDisk(async () => {}, (a, b) => disk.sameFile(a, b));
    expect(await exporting.sameFile(manuscript, manuscript)).toBe(true);
  });
});
