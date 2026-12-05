/**
 * **The surface contract** (ADR-0046, PR 3): what a surface tells the Editor,
 * and screenplay filling every part of it.
 *
 * A part left out is a gap the Editor would fall into, so each is checked to
 * be there and to be the screenplay's own answer — the same functions the
 * Editor called before the contract was written, so nothing a writer sees
 * changes.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SURFACE_VERSION } from "../../src/surface.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { exportScreenplay } from "../../src/screenplay/import.ts";
import { NUMBERED_TYPES, TAB_CYCLE } from "../../src/screenplay/element-keys.ts";
import { SCREENPLAY_COMMENTS } from "../../src/comments.ts";
import { EXPORT_FORMATS } from "../../src/project/export-formats.ts";
import { MANUSCRIPT_FILE } from "../../src/project/bundle.ts";
import { FORMATS } from "../../src/project/marker.ts";

const { screenplay } = await import("../../app/src/surfaces/screenplay/screenplay.ts");

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * Every part of the contract, by its path in a `Surface`: the list a surface
 * built by hand fills in. Optional hooks are listed apart.
 */
const PARTS = [
  "version",
  "id",
  "name",
  "formats",
  "file",
  "read",
  "write",
  "project.open",
  "project.bringIn",
  "project.blank",
  "project.titleOf",
  "project.ledgerCounts",
  "project.importFiles",
  "project.copyFiles",
  "project.formattingChoices",
  "editing.stateFor",
  "editing.manuscriptOf",
  "elements.numbered",
  "elements.tabOrder",
  "elements.typeAt",
  "elements.setType",
  "elements.toggleMark",
  "commands",
  "paper.defaultFormatting",
  "paper.attributes",
  "paper.nodeViews",
  "paper.layout",
  "paper.seams",
  "paper.elementAt",
  "paper.pointedAt",
  "counts.words",
  "counts.text",
  "counts.pageAt",
  "counts.printedPages",
  "names.kinds",
  "names.nothingByHand",
  "names.listsOf",
  "names.byHandOf",
  "names.sync",
  "names.lineAt",
  "jumpTo.title",
  "jumpTo.startsRange",
  "comments.syntax",
  "comments.range",
  "comments.clear",
  "comments.shown",
  "comments.active",
  "comments.activate",
  "comments.start",
  "comments.finishDraft",
  "comments.setRemark",
  "comments.resolve",
  "comments.draftId",
  "exports.formats",
  "exports.rangeProblem",
  "spellcheck",
  "find",
  "caretPlace.of",
  "caretPlace.from",
  "caretPlace.select",
  "paste",
  "hooks",
] as const;

const partOf = (surface: object, path: string): unknown =>
  path.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], surface);

describe("the surface contract (ADR-0046)", () => {
  it("is version 1, kept apart from the toolbox's", () => {
    expect(SURFACE_VERSION).toBe(1);
  });

  it("lists every part the contract declares — the check can fail", () => {
    // A surface with one part missing is objected to.
    const { find: _find, ...short } = screenplay;
    expect(PARTS.filter((path) => partOf(short, path) === undefined)).toEqual(["find"]);
    // And the list is the contract's: each group the type declares is here.
    const contract = readFileSync(join(root, "src", "surface.ts"), "utf8");
    for (const group of ["editing", "elements", "paper", "counts", "names", "jumpTo", "comments", "exports", "caretPlace", "hooks"]) {
      expect(contract, group).toMatch(new RegExp(`readonly ${group}: \\{`));
      expect(PARTS.some((path) => path === group || path.startsWith(`${group}.`)), group).toBe(true);
    }
    // The project's files (the toolbox survey, 1i): every part `SurfaceProject` declares is listed.
    const declared = /export interface SurfaceProject<Manuscript> \{([\s\S]*?)\n\}/.exec(contract)![1]!;
    const parts = [...declared.matchAll(/^  (?:readonly )?([a-zA-Z]+)[(:]/gm)].map(([, name]) => `project.${name}`);
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.filter((path) => !(PARTS as readonly string[]).includes(path))).toEqual([]);
  });
});

describe("screenplay fills every part", () => {
  it("says who it is and which version it was written against", () => {
    expect(screenplay.version).toBe(SURFACE_VERSION);
    expect(screenplay.id).toBe("screenplay");
    expect(screenplay.name).toBe("Screenplay");
    expect(screenplay.formats).toEqual(FORMATS);
    expect(screenplay.file).toBe(MANUSCRIPT_FILE);
  });

  it("has every part, the title page's hook among them", () => {
    expect(PARTS.filter((path) => partOf(screenplay, path) === undefined)).toEqual([]);
    expect(screenplay.hooks.titlePage).toBeDefined();
    // The windowless half is the same object, but for the window's hook.
    expect({ ...screenplay, hooks: {} }).toEqual(screenplaySurface);
  });

  it("reads and writes Fountain byte for byte", () => {
    const fountain = new TextEncoder().encode("INT. KITCHEN - DAY\n\nMARY pours tea.\n\nMARY\nMore?\n");
    expect(screenplay.write(screenplay.read(fountain))).toEqual(fountain);
    expect(screenplay.write).toBe(exportScreenplay);
  });

  it("lists its element types as the side panel did, and steps Tab as it always has", () => {
    expect(screenplay.elements.numbered.map((type) => type.id)).toEqual(NUMBERED_TYPES);
    expect(screenplay.elements.numbered.map((type) => type.label)).toEqual([
      "Scene Heading",
      "Action",
      "Character",
      "Dialogue",
      "Parenthetical",
      "Transition",
      "Centered Text",
    ]);
    expect(screenplay.elements.tabOrder).toEqual(TAB_CYCLE);
  });

  it("brings its own commands, under the ids a writer's keys were always kept by", () => {
    expect(screenplay.commands.map((command) => command.id)).toEqual([
      ...NUMBERED_TYPES.map((type) => `element-${type}`),
      "make-dual-dialogue",
      "make-normal-dialogue",
      "swap-speakers",
      "remove-page-break",
    ]);
    expect(screenplay.commands.filter((command) => command.chord !== undefined).map((command) => command.chord)).toEqual(
      NUMBERED_TYPES.map((_type, at) => ({ key: String(at + 1), mod: true })),
    );
  });

  it("names its kinds of named thing, *Jump to*'s title and what starts a range, its comments and exports", () => {
    // Whole scene headings (`LATER:`) are the third kind since 2026-12-02 (ADR-0046), with no list in the Edit menu.
    expect(screenplay.names.kinds.map((kind) => [kind.id, kind.title, kind.noun, kind.listed !== false])).toEqual([
      ["character", "Character List", "character", true],
      ["location", "Location List", "location", true],
      ["whole-heading", "Scene Heading List", "scene heading", false],
    ]);
    expect(screenplay.jumpTo.title).toBe("Scenes");
    expect(screenplay.jumpTo.startsRange("scene-heading")).toBe(true);
    expect(screenplay.jumpTo.startsRange("action")).toBe(false);
    expect(screenplay.comments.syntax).toBe(SCREENPLAY_COMMENTS);
    expect(screenplay.exports.formats).toBe(EXPORT_FORMATS);
  });
});

/**
 * **The new door shuts** (ADR-0046, PR 3, step 6): the Editor's folder and
 * the manuscript session import nothing of `src/screenplay` — not a function,
 * not a type. They reach the screenplay only through the surface they are
 * handed. Comments are taken out first: a rule may be quoted while explained.
 */
describe("the Editor and the manuscript session reach no surface's code", () => {
  const SCREENPLAY = join(root, "src", "screenplay");
  const codeOf = (path: string, code: string = readFileSync(path, "utf8")): string =>
    code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  /** What a file imports of `src/screenplay`, as paths from the repository's root. */
  const reachesScreenplay = (path: string, code?: string): string[] =>
    [...codeOf(path, code).matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)]
      .map((match) => resolve(dirname(path), match[1]!))
      .filter((target) => target === SCREENPLAY || target.startsWith(`${SCREENPLAY}${sep}`))
      .map((target) => relative(root, target).split(sep).join("/"));
  const filesIn = (directory: string): string[] =>
    readdirSync(directory).flatMap((name) => {
      const path = join(directory, name);
      return statSync(path).isDirectory() ? filesIn(path) : /\.ts$/.test(name) ? [path] : [];
    });
  const HELD = [...filesIn(join(root, "app", "src", "workspaces", "editor")), join(root, "src", "project", "manuscript-session.ts")];

  it("objects to a file that imports the screenplay, a type included — the check can fail", () => {
    const planted = join(root, "app", "src", "workspaces", "editor", "planted.ts");
    const code =
      '// import { parse } from "../../../../src/screenplay/parse.ts";\n' +
      'import type { ElementType } from "../../../../src/screenplay/document.ts";\n' +
      'import { layout } from "../../../../src/screenplay/layout.ts";\n' +
      'const later = () => import("../../../../src/screenplay/names.ts");\n' +
      'import type { Surface } from "../../../../src/surface.ts";\n';
    expect(reachesScreenplay(planted, code)).toEqual(["src/screenplay/document.ts", "src/screenplay/layout.ts", "src/screenplay/names.ts"]);
    const session = join(root, "src", "project", "planted.ts");
    expect(reachesScreenplay(session, 'import { wordsIn } from "../screenplay/counts.ts";\n')).toEqual(["src/screenplay/counts.ts"]);
  });

  it("holds the whole of the Editor's folder, and the session", () => {
    expect(HELD.length).toBeGreaterThan(20);
    for (const file of HELD) expect(reachesScreenplay(file), relative(root, file)).toEqual([]);
  });

  it("leaves the surface's window code outside the Editor's folder", () => {
    for (const name of ["title-page-dialog.ts", "title-page-preview.ts"]) {
      expect(HELD.some((file) => file.endsWith(name)), name).toBe(false);
    }
  });
});
