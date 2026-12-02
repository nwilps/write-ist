/**
 * Creating a new project, with real files in a temporary folder — and then
 * living in it: the real loader opens it, the real editor state is typed into,
 * and the real save routine writes it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MANUSCRIPT_FILE, MARKER_FILE } from "../../src/project/bundle.ts";
import { CannotCreate, COMING_FORMATS, createProject } from "../../src/project/create.ts";
import { openProject } from "../../src/project/open.ts";
import { listProjects } from "../../src/project/projects.ts";
import { FORMATS, parseMarker } from "../../src/project/marker.ts";
import { editingSession } from "../../src/project/save.ts";
import { editorStateFor, manuscriptOf } from "../../src/screenplay/editing.ts";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { startOfElement } from "../support/editor-positions.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { unwatched } from "../support/unwatched.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

let temporary: { path: string; remove: () => void };
let projects: string;

beforeEach(() => {
  temporary = temporaryDirectory();
  projects = join(temporary.path, "write-ist");
});
afterEach(() => temporary.remove());

let minted = 0;
const make = (title = "Big Fish", filesystem: Filesystem = nodeFilesystem) =>
  createProject({ filesystem, surface: screenplaySurface, newProjectId: () => `id-${++minted}` }, projects, {
    title,
    type: "Feature",
  });

describe("createProject", () => {
  it("makes the same bundle an import makes: a titled manuscript and a marker", async () => {
    const project = await make("Big Fish");

    expect(project.marker.name).toBe("Big Fish");
    expect(project.marker.format).toBe("Feature");
    expect(project.path).toBe(join(projects, "Big Fish"));
    const entries = await nodeFilesystem.readDirectory(project.path);
    expect(entries.map((e) => e.name).sort()).toEqual([MANUSCRIPT_FILE, MARKER_FILE]);
    expect(readFileSync(join(project.path, MANUSCRIPT_FILE), "utf8")).toBe("Title: Big Fish\n");
    expect(parseMarker(readFileSync(join(project.path, MARKER_FILE), "utf8"))).toEqual(
      project.marker,
    );
  });

  it("numbers a duplicate title, in the list as well as on disk, and keeps the title typed", async () => {
    const first = await make("Big Fish");
    const second = await make("big fish");
    const third = await make("Big Fish");

    expect([first, second, third].map((p) => p.marker.name)).toEqual([
      "Big Fish",
      "big fish 2",
      "Big Fish 3",
    ]);
    expect(new Set([first, second, third].map((p) => p.marker.projectId)).size).toBe(3);
    expect(readFileSync(join(second.path, MANUSCRIPT_FILE), "utf8")).toBe("Title: big fish\n");
  });

  it("makes a safe folder from a title the disk would refuse", async () => {
    const project = await make("  A/B: what?  ");
    expect(project.path).toBe(join(projects, "A B what"));
    expect(readFileSync(join(project.path, MANUSCRIPT_FILE), "utf8")).toBe("Title: A/B: what?\n");
  });

  it("refuses an empty title and a type it cannot make, writing nothing", async () => {
    await expect(make("   ")).rejects.toBeInstanceOf(CannotCreate);
    await expect(
      createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "x" }, projects, {
        title: "Dune",
        type: "Novel" as never,
      }),
    ).rejects.toBeInstanceOf(CannotCreate);
    expect(await nodeFilesystem.readDirectory(projects)).toEqual([]);
  });

  it.each(["Feature", "Episode", "Short Film"] as const)(
    "makes a %s as a screenplay that says so in project.md, and opens it",
    async (type) => {
      const project = await createProject(
        { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-format" },
        projects,
        { title: "Big Fish", type },
      );

      const marker = readFileSync(join(project.path, MARKER_FILE), "utf8");
      expect(marker.split("\n")).toContain(`Format: ${type}`);
      expect(parseMarker(marker)?.format).toBe(type);
      expect(readFileSync(join(project.path, MANUSCRIPT_FILE), "utf8")).toBe("Title: Big Fish\n");
      const listing = await listProjects(nodeFilesystem, projects);
      expect(listing.projects.map((p) => p.marker.format)).toEqual([type]);
      expect(listing.unreadable).toEqual([]);
      const opened = await openProject(nodeFilesystem, project, screenplaySurface);
      expect(opened.document.titlePage.map((f) => f.key)).toEqual(["Title"]);
    },
  );

  it("still reads a project.md written before there was a choice", () => {
    expect(parseMarker("# Old Script\n\nFormat version: 1\nProject id: id-old\nFormat: Feature\n")).toEqual({
      name: "Old Script",
      formatVersion: "1",
      projectId: "id-old",
      format: "Feature",
    });
  });

  it.each(COMING_FORMATS)("refuses a %s by name, writing nothing, and it is no format", async (type) => {
    await expect(
      createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "x" }, projects, {
        title: "Dune",
        type: type as never,
      }),
    ).rejects.toThrow(new CannotCreate(`Write-ist cannot make a ${type} yet.`));
    expect(await nodeFilesystem.readDirectory(projects)).toEqual([]);
    expect(FORMATS).not.toContain(type);
    expect(parseMarker(`# Dune\n\nFormat version: 1\nProject id: x\nFormat: ${type}\n`)).toBeNull();
  });

  it("leaves no project behind when the marker cannot be written", async () => {
    const failing: Filesystem = {
      ...nodeFilesystem,
      writeFile: async (path, bytes) => {
        if (path.endsWith(MARKER_FILE)) throw new Error("disk full");
        return nodeFilesystem.writeFile(path, bytes);
      },
    };
    await expect(make("Big Fish", failing)).rejects.toThrow("disk full");
    expect((await listProjects(nodeFilesystem, projects)).projects).toEqual([]);
  });

  it("appears in the projects list, then opens, is typed into, saves, and reopens", async () => {
    const created = await make("Big Fish");

    const listing = await listProjects(nodeFilesystem, projects);
    expect(listing.projects).toEqual([created]);
    expect(listing.unreadable).toEqual([]);

    const opened = await openProject(nodeFilesystem, created, screenplaySurface);
    expect(opened.document.titlePage.map((f) => f.key)).toEqual(["Title"]);

    // The real editor state, as the window builds it: there must be a line to
    // type on even though the file holds no elements.
    let state = editorStateFor(opened.document);
    const at = startOfElement(state, 0);
    state = state.apply(state.tr.insertText("INT. KITCHEN - DAY", at));

    const session = editingSession(nodeFilesystem, opened, () => manuscriptOf(state.doc), unwatched);
    session.changed();
    expect((await session.save()).written).toBe(true);

    const bytes = readFileSync(join(created.path, MANUSCRIPT_FILE), "utf8");
    expect(bytes).toContain("Title: Big Fish");
    expect(bytes).toContain("INT. KITCHEN - DAY");

    const reopened = await openProject(nodeFilesystem, created, screenplaySurface);
    expect(reopened.document.elements.map((e) => [e.type, e.text])).toEqual([
      ["scene-heading", "INT. KITCHEN - DAY"],
    ]);
  });

  it("saving a project nothing was typed into leaves its file byte for byte alone", async () => {
    const created = await make("Big Fish");
    const opened = await openProject(nodeFilesystem, created, screenplaySurface);
    const state = editorStateFor(opened.document);
    const session = editingSession(nodeFilesystem, opened, () => manuscriptOf(state.doc), unwatched);
    session.changed();
    expect((await session.save()).written).toBe(false);
    expect(readFileSync(join(created.path, MANUSCRIPT_FILE), "utf8")).toBe("Title: Big Fish\n");
  });
});
