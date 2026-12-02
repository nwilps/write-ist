/**
 * The project layer through the surface contract (the toolbox survey, 1i):
 * opening, saving, the ledger, New Project, Import and Save a Copy ask the
 * surface which bytes mean what, and nothing else changed. Real files in a
 * temporary folder, and an invented script only.
 *
 * Each case holds the new route to the old one: the bytes the old code wrote
 * are the bytes the surface writes, and what the manuscript *means* — its
 * element census — is the same, not only its bytes.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MANUSCRIPT_FILE } from "../../src/project/bundle.ts";
import { saveCopy } from "../../src/project/copy.ts";
import { createProject } from "../../src/project/create.ts";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { importProject } from "../../src/project/import.ts";
import { openProject } from "../../src/project/open.ts";
import { editingSession } from "../../src/project/save.ts";
import type { ScreenplayDocument } from "../../src/screenplay/document.ts";
import { fountainCopyOf } from "../../src/screenplay/fountain-copy.ts";
import { exportScreenplay, importScreenplay } from "../../src/screenplay/import.ts";
import { pageCount } from "../../src/screenplay/paginate.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { wordCount } from "../../src/screenplay/project-files.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { unwatched } from "../support/unwatched.ts";

/** An invented script: a title page, a comment, and one of each common element. */
const INVENTED = [
  "Title: The Lantern Keeper",
  "Author: Nobody Real",
  "",
  "INT. LIGHTHOUSE - NIGHT",
  "",
  "Wind against the glass. [[c:k1 louder?]]ORLA (60s) climbs[[/c:k1]] the last stair.",
  "",
  "ORLA",
  "(to herself)",
  "Every night the same forty steps.",
  "",
  "CUT TO:",
  "",
  "EXT. CLIFF EDGE - CONTINUOUS",
  "",
  "The beam sweeps the empty sea.",
  "",
].join("\n");

const census = (document: ScreenplayDocument): string[] => document.elements.map((element) => element.type);
const EXPECTED_CENSUS = ["scene-heading", "action", "character", "parenthetical", "dialogue", "transition", "scene-heading", "action"];

let temporary: { path: string; remove: () => void };
let projects: string;
let minted = 0;
const surface = screenplaySurface;
const deps = (filesystem: Filesystem = nodeFilesystem) => ({ filesystem, surface, newProjectId: () => `id-${++minted}` });

beforeEach(() => {
  temporary = temporaryDirectory();
  projects = join(temporary.path, "write-ist");
});
afterEach(() => temporary.remove());

async function anImported() {
  const source = join(temporary.path, "The Lantern Keeper.fountain");
  writeFileSync(source, INVENTED);
  return importProject(deps(), { sourcePath: source, projectsDirectory: projects });
}

describe("Import, through the surface", () => {
  it("writes the bytes the importer always wrote, names the project by the title page, and reads the same elements", async () => {
    const imported = await anImported();
    const bytes = new Uint8Array(readFileSync(join(imported.bundlePath, MANUSCRIPT_FILE)));
    expect(bytes).toEqual(exportScreenplay(importScreenplay(new TextEncoder().encode(INVENTED)).document));
    expect(imported.project.marker.name).toBe("The Lantern Keeper");
    expect(census(parse(new TextDecoder().decode(bytes)))).toEqual(EXPECTED_CENSUS);
  });

  it("offers the files it always offered", () => {
    expect(surface.project.importFiles).toEqual({ name: "Fountain screenplay", extensions: ["fountain", "spmd", "txt"] });
  });
});

describe("opening and saving, through the surface", () => {
  it("reads a manuscript exactly as Write-ist wrote it, and writes it back byte for byte", async () => {
    const imported = await anImported();
    const opened = await openProject(nodeFilesystem, imported.project, surface);
    expect(opened.document).toEqual(parse(new TextDecoder().decode(opened.manuscript)));
    expect(census(opened.document)).toEqual(EXPECTED_CENSUS);
    expect(surface.write(opened.document)).toEqual(opened.manuscript);
  });

  it("does not touch the file when nothing was typed", async () => {
    const imported = await anImported();
    const opened = await openProject(nodeFilesystem, imported.project, surface);
    const path = join(imported.bundlePath, MANUSCRIPT_FILE);
    const stamp = statSync(path).mtimeMs;
    const outcome = await editingSession(nodeFilesystem, opened, () => opened.document, unwatched).save();
    expect(outcome.written).toBe(false);
    expect(statSync(path).mtimeMs).toBe(stamp);
  });

  it("saves an edit as the serialiser writes it, and the file means what the writer has", async () => {
    const imported = await anImported();
    const opened = await openProject(nodeFilesystem, imported.project, surface);
    const elements = [...opened.document.elements];
    elements[4] = { ...elements[4]!, text: "Every night the same forty-one steps." };
    const edited = { ...opened.document, elements };
    const session = editingSession(nodeFilesystem, opened, () => edited, unwatched);
    session.changed();
    expect((await session.save()).written).toBe(true);
    const saved = new Uint8Array(readFileSync(join(imported.bundlePath, MANUSCRIPT_FILE)));
    expect(saved).toEqual(exportScreenplay(edited));
    const reread = parse(new TextDecoder().decode(saved));
    expect(census(reread)).toEqual(EXPECTED_CENSUS);
    expect(reread.elements[4]!.text).toBe("Every night the same forty-one steps.");
    // No temporary file left beside it.
    expect(readdirSync(imported.bundlePath).filter((name) => name.includes(".tmp"))).toEqual([]);
  });

  it("never writes over a manuscript it could not read: the save fails and the file is as it was", async () => {
    const imported = await anImported();
    const opened = await openProject(nodeFilesystem, imported.project, surface);
    const path = join(imported.bundlePath, MANUSCRIPT_FILE);
    const before = readFileSync(path);
    const unreadable: Filesystem = { ...nodeFilesystem, readFile: () => Promise.reject(new Error("input/output error")) };
    const elements = [...opened.document.elements];
    elements[1] = { ...elements[1]!, text: "Something typed." };
    const session = editingSession(unreadable, opened, () => ({ ...opened.document, elements }), unwatched);
    session.changed();
    await expect(session.save()).rejects.toThrow();
    expect(readFileSync(path)).toEqual(before);
  });

  it("brings in a manuscript changed elsewhere as an import is brought in", async () => {
    const imported = await anImported();
    const opened = await openProject(nodeFilesystem, imported.project, surface);
    const path = join(imported.bundlePath, MANUSCRIPT_FILE);
    // Another program, saving with Windows line ends.
    const elsewhere = new TextEncoder().encode(INVENTED.replace("forty steps", "fifty steps").replace(/\n/g, "\r\n"));
    writeFileSync(path, elsewhere);
    const reloads: ScreenplayDocument[] = [];
    const session = editingSession(nodeFilesystem, opened, () => opened.document, {
      ...unwatched,
      reload: ({ document, report }) => {
        reloads.push(document);
        expect(report).toEqual(importScreenplay(elsewhere).report);
      },
    });
    expect((await session.save()).written).toBe(false);
    expect(reloads).toHaveLength(1);
    expect(reloads[0]).toEqual(importScreenplay(elsewhere).document);
    expect(census(reloads[0]!)).toEqual(EXPECTED_CENSUS);
    // Nothing written over the other program's file.
    expect(new Uint8Array(readFileSync(path))).toEqual(elsewhere);
  });
});

describe("New Project, through the surface", () => {
  it("writes the titled manuscript New Project always wrote", async () => {
    const project = await createProject(deps(), projects, { title: "The Lantern Keeper", type: "Feature" });
    const bytes = new Uint8Array(readFileSync(join(project.path, MANUSCRIPT_FILE)));
    expect(bytes).toEqual(exportScreenplay(importScreenplay(new TextEncoder().encode("Title: The Lantern Keeper\n\n")).document));
    expect(surface.project.blank("The Lantern Keeper")).toEqual(bytes);
    // It opens, and writes itself back unchanged.
    const opened = await openProject(nodeFilesystem, project, surface);
    expect(opened.document.elements).toEqual([]);
    expect(surface.write(opened.document)).toEqual(bytes);
  });
});

describe("the ledger's counts, through the surface", () => {
  it("are the words and pages the ledger always counted", async () => {
    const document = parse(INVENTED);
    expect(surface.project.ledgerCounts(document)).toEqual({ words: wordCount(document), pages: pageCount(document) });
    // Counted by hand: 4 + 10 + 1 + 2 + 6 + 2 + 5 + 6. The comment's remark
    // is not words, and the title page is not either.
    expect(wordCount(document)).toBe(36);
    expect(surface.project.ledgerCounts(document).pages).toBe(1);
  });
});

describe("Save a Copy, through the surface", () => {
  it("writes the clean copy it always wrote, under the name and extension it always offered", async () => {
    const imported = await anImported();
    const opened = await openProject(nodeFilesystem, imported.project, surface);
    const destination = join(temporary.path, "copy.fountain");
    await saveCopy(nodeFilesystem, imported.project, fountainCopyOf(opened.document), destination);
    expect(new Uint8Array(readFileSync(destination))).toEqual(fountainCopyOf(opened.document));
    const copy = readFileSync(destination, "utf8");
    // The comment's remark and delimiters gone; the words it pointed at kept.
    expect(copy).not.toContain("[[");
    expect(copy).toContain("Wind against the glass. ORLA (60s) climbs the last stair.");
    expect(surface.project.copyFiles).toEqual({ title: "Save a copy as Fountain", name: "Fountain screenplay", extension: "fountain" });
  });
});

describe("the formatting choices, declared by the surface", () => {
  it("are the three New Project Defaults always drew, in order, each kept under its old name", () => {
    expect(surface.project.formattingChoices).toEqual([
      { kind: "switch", id: "bold-headings", setting: "boldSceneHeadings", label: "Bold scene headings" },
      { kind: "switch", id: "bold-transitions", setting: "boldTransitions", label: "Bold transitions" },
      { kind: "choice", id: "blank-lines", setting: "blankLinesBeforeSceneHeadings", label: "Blank lines before scene headings", values: [1, 2] },
    ]);
  });

  it("are drawn by Settings from the surface, which names none itself", () => {
    const settings = readFileSync("app/src/screens/settings.ts", "utf8");
    expect(settings).toContain("project.formattingChoices");
    expect(settings).not.toMatch(/Bold scene headings|boldSceneHeadings|subheading\("Screenplay"\)/);
  });
});

describe("the project layer reads no format of its own", () => {
  it("opening, saving, the ledger, New Project, Import and Save a Copy import nothing of the screenplay's", () => {
    for (const file of ["open.ts", "save.ts", "ledger.ts", "create.ts", "import.ts", "copy.ts"]) {
      const source = readFileSync(join("src/project", file), "utf8");
      expect(source, file).not.toMatch(/from "\.\.\/screenplay\//);
    }
  });
});
