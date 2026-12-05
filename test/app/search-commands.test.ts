/**
 * Search commands in the Editor (ADR-0046, amended 2026-12-05): `pg:`, `cm:`,
 * `ac:`, `di:`, `sc:` and `by:`, exactly — each found only where it says, the
 * hint under the field, `by:`'s names read longest-first and offered as typed
 * from the toolbox's character list, plain text (colons and all) as it always
 * was, and a second surface adding a command with one entry. On an invented
 * script long enough for several pages, with two comments.
 */
// @vitest-environment jsdom
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorView } from "prosemirror-view";
import { importProject } from "../../src/project/import.ts";
import { openProject } from "../../src/project/open.ts";
import type { MountedWorkspace } from "../../app/src/shell/workspace.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { mountOnToolbox } from "../support/toolbox.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { editorStateFor } from "../../src/screenplay/editing.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { SCREENPLAY_SEARCH_COMMANDS } from "../../src/screenplay/search.ts";
import { SURFACE_VERSION } from "../../src/surface.ts";
import { FIRST_SURFACE } from "../../app/src/surfaces/index.ts";
import { goToPage, searchCommandsFor } from "../../app/src/workspaces/editor/search-commands.ts";
import { openSearch } from "../../app/src/workspaces/editor/search-dialog.ts";

const paper = vi.hoisted(() => ({ view: undefined as unknown }));
vi.mock("prosemirror-view", async (actual) => {
  const real = await actual<typeof import("prosemirror-view")>();
  class Kept extends real.EditorView {
    constructor(...args: ConstructorParameters<typeof real.EditorView>) {
      super(...args);
      paper.view = this;
    }
  }
  return { ...real, EditorView: Kept };
});
vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { editorWorkspace } = await import("../../app/src/workspaces/editor/editor.ts");

/** An invented script: twelve scenes, the lamp in action, dialogue and headings, MARGO and MARGO LANE both speaking. */
function script(): string {
  const lines: string[] = [];
  for (let scene = 1; scene <= 12; scene += 1) {
    lines.push(`INT. LAMP ROOM ${scene} - NIGHT`, "");
    lines.push(`The lamp turns over the black water in scene ${scene}. ${"The keeper counts the turns aloud. ".repeat(4)}`, "");
    lines.push("MARGO LANE", "Did you see the lamp go out?", "");
    lines.push("MARGO (V.O.)", "(quietly)", "The ferry is late again.", "");
    lines.push("TOBIAS", "Forty-one. Forty-two.", "");
  }
  lines.push("[[c:n1 Check the tide tables]]Gulls.[[/c:n1]] [[c:n2 lamp colour?]]Spray.[[/c:n2]]", "");
  // Two more names beginning MAR, so `by: MAR` has more on offer than it shows.
  lines.push("MARA", "Yes.", "", "MARTA", "No.", "");
  return lines.join("\n");
}

beforeAll(() => {
  const none = (): DOMRect => new DOMRect(0, 0, 0, 0);
  Range.prototype.getBoundingClientRect = none;
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
});

let temporary: { path: string; remove: () => void };
let mounted: MountedWorkspace | undefined;
beforeEach(() => {
  temporary = temporaryDirectory();
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  temporary.remove();
  document.body.replaceChildren();
});

async function opening() {
  const into = document.createElement("div");
  document.body.append(into);
  const source = join(temporary.path, "Lamp.fountain");
  writeFileSync(source, script());
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "7c4d2e11-0000-4000-8000-0123456789ab" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  const opened = await openProject(nodeFilesystem, imported.project, screenplaySurface);
  mounted = mountOnToolbox(editorWorkspace, into, { project: opened.project, filesystem: nodeFilesystem });
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  const view = () => paper.view as EditorView;
  view().focus();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(into.querySelector(".search__query")).not.toBeNull());
  const field = into.querySelector<HTMLInputElement>(".search__query")!;
  const type = (text: string): void => {
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const press = (key: string): KeyboardEvent => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    return event;
  };
  const rows = (): { line: string; marked: string; page: string | undefined }[] =>
    [...into.querySelectorAll(".search__result")].map((row) => ({
      line: row.querySelector(".search__line")!.textContent!,
      marked: row.querySelector(".search__match")!.textContent!,
      page: row.querySelector(".search__page")?.textContent ?? undefined,
    }));
  const hint = (): string | undefined => {
    const line = into.querySelector<HTMLElement>(".search__command")!;
    return line.hidden ? undefined : line.textContent!;
  };
  const count = (): string => into.querySelector(".search__count")!.textContent!;
  /** The names on offer under the field, the lit one marked `*`; none while the list is hidden. */
  const offers = (): string[] => {
    const list = into.querySelector<HTMLElement>(".search__field > .autocomplete__list")!;
    if (list.hidden) return [];
    return [...list.querySelectorAll<HTMLElement>(".autocomplete__choice")]
      .filter((row) => !row.hidden)
      .map((row) => `${row.textContent}${row.classList.contains("autocomplete__choice--selected") ? " *" : ""}`);
  };
  return { into, view, field, type, press, rows, hint, count, offers };
}

describe("the screenplay's commands, on the document", () => {
  const doc = editorStateFor(parse(script())).doc;
  const typeAt = (from: number): string => doc.resolve(from).parent.attrs["type"] as string;
  const command = (prefix: string) => SCREENPLAY_SEARCH_COMMANDS.find((each) => each.prefix === prefix)!;

  it("ac:, di: and sc: find only in action lines, dialogue and scene headings", () => {
    const action = command("ac").find(doc, "lamp");
    expect(action.total).toBe(12);
    expect(new Set(action.matches.map((match) => typeAt(match.from)))).toEqual(new Set(["action"]));
    const dialogue = command("di").find(doc, "lamp");
    expect(dialogue.total).toBe(12);
    expect(new Set(dialogue.matches.map((match) => typeAt(match.from)))).toEqual(new Set(["dialogue"]));
    const headings = command("sc").find(doc, "lamp");
    expect(headings.total).toBe(12);
    expect(new Set(headings.matches.map((match) => typeAt(match.from)))).toEqual(new Set(["scene-heading"]));
    // Plain Find has all 36, and more: nothing the commands find is outside it.
    expect(screenplaySurface.find(doc, "lamp").total).toBe(36);
    // Negative: words that are only elsewhere.
    expect(command("ac").find(doc, "ferry").total).toBe(0);
    expect(command("sc").find(doc, "keeper").total).toBe(0);
    expect(command("di").find(doc, "keeper").total).toBe(0);
    expect(command("ac").find(doc, "").total).toBe(0);
  });

  it("by: finds only the dialogue the named character speaks, their cue's extension left out", () => {
    const by = command("by");
    expect(by.names).toBe("character");
    const lane = by.find(doc, "lamp", "MARGO LANE");
    expect(lane.total).toBe(12);
    expect(by.find(doc, "lamp", "MARGO").total).toBe(0);
    // MARGO (V.O.) is MARGO; the parenthetical is part of the speech, not its dialogue.
    expect(by.find(doc, "ferry", "MARGO").total).toBe(12);
    expect(by.find(doc, "quietly", "MARGO").total).toBe(0);
    expect(by.find(doc, "ferry", "TOBIAS").total).toBe(0);
    // Only a name: every line of theirs, each found whole.
    const all = by.find(doc, "", "TOBIAS");
    expect(all.total).toBe(12);
    expect(all.matches[0]).toMatchObject({ offset: 0, length: "Forty-one. Forty-two.".length });
    expect(by.find(doc, "lamp", "NOBODY").total).toBe(0);
  });

  it("are exactly ac:, di:, sc: and by:, with no ch:, which is kept for prose's chapters", () => {
    expect(SCREENPLAY_SEARCH_COMMANDS.map((each) => each.prefix)).toEqual(["ac", "di", "sc", "by"]);
    expect(screenplaySurface.search?.commands).toBe(SCREENPLAY_SEARCH_COMMANDS);
  });
});

describe("the list Search reads", () => {
  const paperNow = { state: () => editorStateFor(parse(script())), pageOfElement: () => [] };

  it("is the Editor's pg: and cm:, then the screenplay's: exactly six", () => {
    expect(searchCommandsFor(FIRST_SURFACE, paperNow, () => []).map((each) => [each.prefix, each.label])).toEqual([
      ["pg", "Go to page"],
      ["cm", "Comments"],
      ["ac", "Action lines"],
      ["di", "Dialogue"],
      ["sc", "Scene headings"],
      ["by", "Dialogue by"],
    ]);
  });

  it("takes a second surface's command with one entry, and never lets one shadow the Editor's", () => {
    const zed = { prefix: "zz", label: "Zed lines", find: () => ({ total: 0, matches: [] }) };
    const shadow = { prefix: "pg", label: "Not pages", find: () => ({ total: 0, matches: [] }) };
    const second = { ...FIRST_SURFACE, id: "sketch", search: { commands: [zed, shadow] } };
    expect(second.version).toBe(SURFACE_VERSION);
    const listed = searchCommandsFor(second, paperNow, () => []);
    expect(listed.map((each) => each.prefix)).toEqual(["pg", "cm", "zz"]);
    expect(listed.find((each) => each.prefix === "pg")!.label).toBe("Go to page");
    // And the dialog reads it: its label is the hint, its find is what is listed.
    const into = document.createElement("div");
    document.body.replaceChildren(into);
    const found = vi.fn(() => ({ total: 0, matches: [] }));
    openSearch(into, {
      doc: () => paperNow.state().doc,
      pageOf: () => 1,
      jump: () => {},
      closed: () => {},
      commands: [...listed.filter((each) => each.prefix !== "zz"), { ...zed, find: found }],
    });
    const field = into.querySelector<HTMLInputElement>(".search__query")!;
    field.value = "zz: anything";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    expect(found).toHaveBeenCalledWith(expect.anything(), "anything");
    expect(into.querySelector(".search__command")!.textContent).toBe("Zed lines");
  });

  it("goes to a page with pg:, the last for a page past it, and nowhere for anything but a number", () => {
    const state = paperNow.state();
    // Pages by manuscript element, as the layout has them: a long element runs over the whole of page 3.
    const pages = [1, 1, 2, 2, 4, 4];
    const element = (text: string) => goToPage(state.doc, text, FIRST_SURFACE, pages).matches[0]?.manuscriptElement;
    expect(element("1")).toBe(0);
    expect(element("2")).toBe(2);
    expect(element("3")).toBe(3);
    expect(element("4")).toBe(4);
    expect(element("99")).toBe(4);
    expect(element(" 2 ")).toBe(2);
    expect(element("0")).toBe(0);
    for (const nothing of ["", "two", "2a", "-1", "1.5"]) expect(goToPage(state.doc, nothing, FIRST_SURFACE, pages).total, nothing).toBe(0);
  });
});

describe("in the Editor's Search", () => {
  it("lists what a command finds, says its label under the field, and jumps to the chosen one", async () => {
    const { type, rows, hint, count, press, view, into } = await opening();
    type("ac: lamp");
    expect(hint()).toBe("Action lines");
    expect(count()).toBe("12 results");
    expect(rows().every((row) => row.marked === "lamp" && row.line.startsWith("The lamp turns"))).toBe(true);
    // Next and previous, as Find's.
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowUp");
    expect(into.querySelectorAll('.search__result[aria-selected="true"]')[0]!.id).toBe("search-result-1");
    press("Enter");
    const { from, to } = view().state.selection;
    expect(view().state.doc.textBetween(from, to)).toBe("lamp");
    expect(view().state.doc.resolve(from).parent.attrs["type"]).toBe("action");
    expect(view().state.doc.resolve(from).parent.textContent).toContain("scene 2.");
  });

  it("searches plain text as before, colons and all, with no hint", async () => {
    const { type, hint, count } = await opening();
    type("lamp");
    expect(count()).toBe("36 results");
    expect(hint()).toBeUndefined();
    type("Note: lamp");
    expect(hint()).toBeUndefined();
    expect(count()).toBe("No results");
    type("zz: lamp");
    expect(hint()).toBeUndefined();
    type("ch: lamp");
    expect(hint()).toBeUndefined();
  });

  it("reads by:'s name off the toolbox's character list, longest first, offers names as they are typed, and Tab takes one", async () => {
    const { type, press, field, hint, count, rows, into, offers } = await opening();
    type("by: MAR");
    expect(hint()).toBe("Dialogue by");
    // The best three, in the list's order, the first lit: as a cue being typed on the paper.
    expect(offers()).toEqual(["MARA *", "MARGO", "MARGO LANE"]);
    // Not a search that found nothing: no count while a name is being typed.
    expect(into.querySelector<HTMLElement>(".search__count")!.hidden).toBe(true);
    press("ArrowDown");
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(field.value).toBe("by: MARGO ");
    expect(offers()).toEqual([]);
    type("by: MARGO LANE lamp");
    expect(hint()).toBe("Dialogue by MARGO LANE");
    expect(count()).toBe("12 results");
    expect(rows()[0]!.line).toBe("Did you see the lamp go out?");
    type("by: MARGO ferry");
    expect(hint()).toBe("Dialogue by MARGO");
    expect(count()).toBe("12 results");
    // A name not on the list: the first word, said so, and only what it speaks.
    type("by: ZED lamp");
    expect(hint()).toBe("Dialogue by ZED (not on the list)");
    expect(count()).toBe("No results");
  });

  /** Noah's retest (2026-12-05): the names drop down under the name as a cue's do on the paper. */
  describe("by:'s names on offer", () => {
    it("hang just below the field, in the paper's own offer list, under where the name starts", async () => {
      const { type, into } = await opening();
      type("by: mar");
      const list = into.querySelector<HTMLElement>(".search__field > .autocomplete__list")!;
      expect(list.classList.contains("drop-menu")).toBe(true);
      expect(list.hidden).toBe(false);
      expect(list.getAttribute("aria-hidden")).toBe("true");
      // What the box holds before the name, measured in the box's own type.
      expect(into.querySelector(".search__measure")!.textContent).toBe("by: ");
      expect(list.style.getPropertyValue("--offer-y")).toBe("0");
    });

    it("move with Up and Down, round the ends, and Enter takes the lit one rather than searching", async () => {
      const { type, press, field, offers, into, view } = await opening();
      const before = view().state.selection.from;
      type("by: mar");
      press("ArrowDown");
      press("ArrowDown");
      expect(offers()).toEqual(["MARA", "MARGO", "MARGO LANE *"]);
      press("ArrowDown");
      expect(offers()).toEqual(["MARA *", "MARGO", "MARGO LANE"]);
      press("ArrowUp");
      expect(offers()).toEqual(["MARA", "MARGO", "MARGO LANE *"]);
      expect(press("Enter").defaultPrevented).toBe(true);
      expect(field.value).toBe("by: MARGO LANE ");
      // Taken, not searched: the dialog is still open and the caret has not moved.
      expect(into.querySelector(".search")).not.toBeNull();
      expect(view().state.selection.from).toBe(before);
      // With nothing on offer, Enter searches as it always did.
      press("Enter");
      expect(into.querySelector(".search")).toBeNull();
      expect(view().state.doc.resolve(view().state.selection.from).parent.textContent).toBe("Did you see the lamp go out?");
    });

    it("close on Escape first, and stay shut while the name is typed; the next Escape closes the dialog", async () => {
      const { type, press, field, offers, into, count } = await opening();
      type("by: mar");
      expect(press("Escape").defaultPrevented).toBe(true);
      expect(into.querySelector(".search")).not.toBeNull();
      expect(offers()).toEqual([]);
      expect(field.value).toBe("by: mar");
      // Shut, the box is searched as typed: MAR, not on the list.
      expect(count()).toBe("No results");
      type("by: marg");
      expect(offers()).toEqual([]);
      press("Escape");
      expect(into.querySelector(".search")).toBeNull();
    });

    it("open again once the box no longer has a name being typed", async () => {
      const { type, press, offers } = await opening();
      type("by: mar");
      press("Escape");
      type("by: ");
      type("by: mar");
      expect(offers()).toEqual(["MARA *", "MARGO", "MARGO LANE"]);
    });

    it("are taken by a press on one, and the box keeps the keys", async () => {
      const { type, field, offers, into } = await opening();
      type("by: mar");
      const rows = [...into.querySelectorAll<HTMLElement>(".search__field .autocomplete__choice")];
      type("by: marg");
      // Changed in place: the very rows that were there, so a press between redraws still lands.
      expect([...into.querySelectorAll<HTMLElement>(".search__field .autocomplete__choice")]).toEqual(rows);
      expect(offers()).toEqual(["MARGO *", "MARGO LANE"]);
      const press = new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true });
      rows[1]!.dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
      expect(field.value).toBe("by: MARGO LANE ");
      expect(offers()).toEqual([]);
      expect(into.querySelector(".search")).not.toBeNull();
    });

    it("take names with spaces, and offer nothing more for a name typed whole", async () => {
      const { type, offers, hint } = await opening();
      type("by: margo l");
      expect(offers()).toEqual(["MARGO LANE *"]);
      type("by: MARGO LANE");
      expect(offers()).toEqual([]);
      expect(hint()).toBe("Dialogue by MARGO LANE");
      type("by: tob");
      expect(offers()).toEqual(["TOBIAS *"]);
    });

    it("are offered for by: only: not for the other commands, nor for plain text", async () => {
      const { type, offers } = await opening();
      for (const text of ["ac: mar", "di: mar", "sc: mar", "cm: mar", "pg: 1", "mar", "Note: mar"]) {
        type(text);
        expect(offers(), text).toEqual([]);
      }
    });
  });

  it("finds cm: only in comments' remarks, and selects the words the comment is about", async () => {
    const { type, rows, count, press, view } = await opening();
    type("cm: lamp");
    expect(count()).toBe("1 result");
    expect(rows()).toEqual([{ line: "lamp colour?", marked: "lamp", page: expect.stringMatching(/^p\. \d+$/) }]);
    type("cm: gulls");
    expect(count()).toBe("No results");
    type("cm: tide");
    press("Enter");
    const { from, to } = view().state.selection;
    expect(view().state.doc.textBetween(from, to)).toBe("Gulls.");
  });

  it("goes to a page with pg:, quietly to the last past it, and does nothing for a word", async () => {
    const { type, rows, press, view, into } = await opening();
    type("pg: 2");
    expect(into.querySelector<HTMLElement>(".search__command")!.textContent).toBe("Go to page");
    expect(into.querySelector<HTMLElement>(".search__count")!.hidden).toBe(true);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.page).toBe("p. 2");
    type("pg: 999");
    const last = rows()[0]!.page;
    expect(last).toMatch(/^p\. ([3-9]|\d\d)$/);
    type("pg: soon");
    expect(rows()).toHaveLength(0);
    type("pg: 2");
    press("Enter");
    expect(view().state.selection.empty).toBe(true);
  });
});
