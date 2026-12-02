/**
 * The Editor's command table, registered through the toolbox's contract
 * (ADR-0046, PR 2, step 7): declared in its manifest (`hotkeys`), so the
 * application lists it from launch — Settings ▸ Hotkeys from Home, before any
 * project is open — keeps the writer's own keys under the ids it always kept
 * them by, and refuses its keys to the Editor's own `hotkeys.add`. `main.ts`
 * reaches it only through the shell.
 *
 * And the one rule beside it (ADR-0045, amended 2026-12-01): Notes and Plan
 * declare their keys the same way (`declareHotkeys`), so they are listed and
 * rebindable from launch too; a key is a workspace's own, answered only while
 * it is on screen, and the application's keys are no workspace's.
 */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { openSettingsDialog } from "../../app/src/screens/settings.ts";
import { addHotkey, declareHotkeys, listedHotkeys, offerWorkspaces, ownerOf, reservedKeys, useKeyBindings, type DeclaredHotkeys } from "../../app/src/shell/hotkeys.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../src/settings/settings.ts";
import { fakeEngine } from "../support/spell-engine.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { RESERVED_KEYS, chordsOf, commandById, commandForKey, hintOf, shortcutCommands } = await import("../../app/src/workspaces/editor/commands.ts");

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  document.body.replaceChildren();
  useKeyBindings({});
  offerWorkspaces(WORKSPACES);
});

describe("the Editor's command table, through the shell", () => {
  it("is listed from launch, with no project open, exactly as the table lists itself", () => {
    // As `main.ts` does at launch, and nothing more.
    offerWorkspaces(WORKSPACES);
    const editors = listedHotkeys().filter((row) => row.scope === "editor");
    expect(editors).toEqual(shortcutCommands());
    expect(editors.map((row) => row.id)).toContain("toggle-spellcheck");
    // First, as its tab is; then the workspaces that declare keys of their own.
    expect(listedHotkeys().slice(0, editors.length)).toEqual(editors);
    expect(reservedKeys().filter((key) => key.scope === "editor")).toEqual(RESERVED_KEYS.map((key) => ({ ...key, scope: "editor" })));
  });

  it("hands the writer's own keys to the Editor, under the ids Settings has always kept them by", () => {
    offerWorkspaces(WORKSPACES);
    const spellcheck = commandById("toggle-spellcheck")!;
    expect(hintOf(spellcheck)).toBe("[Ctrl + ;]");
    // A `keyBindings` entry as settings.json holds one.
    useKeyBindings({ "toggle-spellcheck": [{ key: "l", alt: true }] });
    expect(chordsOf(spellcheck)).toEqual([{ key: "l", alt: true }]);
    expect(hintOf(spellcheck)).toBe("[Alt + L]");
    expect(commandForKey({ key: "l", altKey: true, ctrlKey: false, metaKey: false }, "editor")?.id).toBe("toggle-spellcheck");
    useKeyBindings({});
    expect(hintOf(spellcheck)).toBe("[Ctrl + ;]");
  });

  it("refuses the table's keys, the writer's included, to the Editor's own toolbox.hotkeys.add — and to no other workspace's", () => {
    offerWorkspaces(WORKSPACES);
    useKeyBindings({ "toggle-spellcheck": [{ key: "F7" }] });
    expect(ownerOf({ key: "F7" })).toBe("Spellcheck");
    expect(ownerOf({ key: "F7" }, "editor")).toBe("Spellcheck");
    expect(addHotkey({ id: "editor", name: "Editor" }, { id: "x", label: "X", chord: { key: "F7" }, act: () => {} })).toBeUndefined();
    // Another workspace's key answers only while that one is on screen, where the Editor's F7 does not.
    expect(ownerOf({ key: "F7" }, "other")).toBeUndefined();
    const other = addHotkey({ id: "other", name: "Other" }, { id: "x", label: "X", chord: { key: "F7" }, act: () => {} });
    expect(other).toBeTypeOf("function");
    other!();
    expect(ownerOf({ key: "k", mod: true })).toBe("Hotkeys");
  });

  it("lists nothing of the Editor's once the Editor is not offered", () => {
    offerWorkspaces(WORKSPACES.filter((workspace) => workspace.id !== "editor"));
    expect(listedHotkeys().filter((row) => row.scope === "editor")).toEqual([]);
    expect(listedHotkeys().map((row) => row.id)).not.toContain("toggle-spellcheck");
    expect(reservedKeys().filter((key) => key.scope === "editor")).toEqual([]);
  });

  it("is not imported by main.ts, which goes through the shell", () => {
    const main = readFileSync(join(root, "app", "src", "main.ts"), "utf8");
    expect(main).not.toMatch(/workspaces\/editor\/commands/);
    expect(main).toMatch(/listedHotkeys\(\)/);
  });
});

describe("Notes' and Plan's keys, declared the same way (ADR-0045, amended 2026-12-01)", () => {
  const rowsOf = (scope: string) => listedHotkeys().filter((row) => row.scope === scope);

  it("are listed from launch, with no project open, under each workspace's name, the standard ones locked", () => {
    offerWorkspaces(WORKSPACES);
    expect(rowsOf("notes")).toEqual([
      { id: "notes-save", label: "Save (Notes)", defaults: [{ key: "s", mod: true }], fixed: true, scope: "notes" },
      { id: "notes-spellcheck", label: "Spellcheck (Notes)", defaults: [{ key: ";", mod: true }], fixed: false, scope: "notes" },
      { id: "notes-context-menu", label: "Right-Click Menu (Notes)", defaults: [{ key: "Enter", mod: true, alt: true }], fixed: false, scope: "notes" },
    ]);
    expect(rowsOf("plan").map((row) => [row.id, row.fixed])).toEqual([
      ["plan-save", true],
      ["plan-undo", true],
      ["plan-redo", true],
      ["plan-context-menu", false],
      ["plan-open", false],
      ["plan-rename", false],
      ["plan-delete", false],
    ]);
    // After the Editor's, in the bar's order.
    const ids = listedHotkeys().map((row) => row.id);
    expect(ids.indexOf("toggle-spellcheck")).toBeLessThan(ids.indexOf("notes-save"));
    expect(ids.indexOf("notes-context-menu")).toBeLessThan(ids.indexOf("plan-save"));
  });

  it("answer the writer's own keys once Settings hands them in, and never a locked one's", () => {
    offerWorkspaces(WORKSPACES);
    const notes = WORKSPACES.find((workspace) => workspace.id === "notes")!.hotkeys as DeclaredHotkeys;
    const press = (key: string, more: { ctrlKey?: boolean; altKey?: boolean } = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...more });
    expect(notes.matches("spellcheck", press(";", { ctrlKey: true }))).toBe(true);
    useKeyBindings({ "notes-spellcheck": [{ key: "F7" }], "notes-save": [{ key: "F8" }] });
    expect(notes.matches("spellcheck", press(";", { ctrlKey: true }))).toBe(false);
    expect(notes.matches("spellcheck", press("F7"))).toBe(true);
    expect(notes.hint("spellcheck")).toBe("[F7]");
    // Save is locked: a binding for it in the file is not used.
    expect(notes.matches("save", press("s", { ctrlKey: true }))).toBe(true);
    expect(notes.matches("save", press("F8"))).toBe(false);
    // Only Notes' own: the Editor's Spellcheck keeps its key.
    expect(hintOf(commandById("toggle-spellcheck")!)).toBe("[Ctrl + ;]");
    useKeyBindings({ "notes-spellcheck": [] });
    expect(notes.hint("spellcheck")).toBeUndefined();
  });

  it("may share a key with another workspace, never with the application's own", () => {
    offerWorkspaces(WORKSPACES);
    // Ctrl+; is the Editor's Spellcheck and Notes' Spellcheck, each answered only on its own screen.
    expect(ownerOf({ key: ";", mod: true }, "notes")).toBe("Spellcheck (Notes)");
    expect(ownerOf({ key: ";", mod: true }, "editor")).toBe("Spellcheck");
    expect(ownerOf({ key: "F2" }, "plan")).toBe("Rename Card (Plan)");
    expect(ownerOf({ key: "F2" }, "notes")).toBeUndefined();
    // Escape, Ctrl+S, the tabs' Alt keys, Alt+Left and Alt+Right are the application's.
    for (const scope of ["editor", "notes", "plan", "sketch"]) {
      expect(ownerOf({ key: "Escape" }, scope)).toBe("Home");
      expect(ownerOf({ key: "s", mod: true }, scope)).toBe("Save");
      expect(ownerOf({ key: "2", alt: true }, scope)).toBe("Notes");
      expect(ownerOf({ key: "ArrowLeft", alt: true }, scope)).toBe("Previous Workspace");
    }
    expect(reservedKeys().filter((key) => key.scope === undefined).map((key) => key.label)).toEqual([
      "Home",
      "Save",
      "Previous Workspace",
      "Next Workspace",
      ...WORKSPACES.map((workspace) => workspace.name),
    ]);
  });

  it("refuses an id that settings.json could not keep", () => {
    expect(() => declareHotkeys({ id: "notes", name: "Notes" }, [{ id: "Spell Check", label: "X", chord: { key: "F7" } }])).toThrow(/cannot be kept/);
  });
});

describe("Settings ▸ Hotkeys from Home, as `main.ts` opens it, with every workspace's declared keys", () => {
  /** Settings over Home: no project open, the lists read from the shell, a change kept and used at once. */
  function openFromHome() {
    offerWorkspaces(WORKSPACES);
    let settings: Settings = DEFAULT_SETTINGS;
    const modal = openSettingsDialog(document.body, {
      settings: () => settings,
      change: async (next) => {
        settings = next;
        useKeyBindings(next.keyBindings);
        return undefined;
      },
      shortcuts: { commands: listedHotkeys(), reserved: reservedKeys() },
      dictionary: { words: async () => [], add: async () => true, remove: async () => true },
      graveyard: { list: async () => [], recover: async () => undefined, exile: async () => undefined },
      workspaces: WORKSPACES.map(({ id, name, alwaysOn }) => ({ id, name, alwaysOn: alwaysOn === true })),
      closed: () => {},
    });
    [...modal.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent!.endsWith("Hotkeys"))!.click();
    return { modal, current: () => settings };
  }
  const cellOf = (modal: HTMLElement, label: string): HTMLElement =>
    [...modal.querySelector('[aria-label="Commands and their keys"]')!.children].find(
      (cell) => cell.querySelector(".settings__row-name")!.textContent === label,
    ) as HTMLElement;
  const press = (key: string, init: KeyboardEventInit = {}): void =>
    void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  const change = (modal: HTMLElement, label: string, now: string): void =>
    modal.querySelector<HTMLButtonElement>(`[aria-label="Change ${label}: ${now}"]`)!.click();

  it("lists the Editor's, Notes' and Plan's keys, the standard ones locked", () => {
    const { modal } = openFromHome();
    const names = [...modal.querySelectorAll(".settings__row-name")].map((name) => name.textContent);
    expect(names).toEqual(expect.arrayContaining(["Spellcheck", "Spellcheck (Notes)", "Right-Click Menu (Notes)", "Rename Card (Plan)", "Delete Card (Plan)"]));
    expect(cellOf(modal, "Save (Notes)").querySelector(".settings__chip--fixed")).not.toBeNull();
    expect(cellOf(modal, "Save (Plan)").querySelector("button")).toBeNull();
  });

  it("rebinds a Notes key and keeps it under Notes' id, leaving the Editor's alone", () => {
    const { modal, current } = openFromHome();
    change(modal, "Spellcheck (Notes)", "Ctrl + ;");
    // The Editor's Hotkeys key: the Editor's alone, answered only while it is on screen, so Notes may have it.
    press("k", { ctrlKey: true });
    expect(current().keyBindings).toEqual({ "notes-spellcheck": [{ key: "k", mod: true }] });
    expect(hintOf(commandById("toggle-spellcheck")!)).toBe("[Ctrl + ;]");
    const notes = WORKSPACES.find((workspace) => workspace.id === "notes")!.hotkeys as DeclaredHotkeys;
    expect(notes.hint("spellcheck")).toBe("[Ctrl + K]");
  });

  it.each([
    ["Alt + 2", { key: "2", altKey: true }, "Notes"],
    ["Alt + Left", { key: "ArrowLeft", altKey: true }, "Previous Workspace"],
    ["Ctrl + Alt + Enter", { key: "Enter", ctrlKey: true, altKey: true }, "Right-Click Menu (Notes)"],
    ["Ctrl + S", { key: "s", ctrlKey: true }, "Save (Notes)"],
  ] as const)("refuses %s for a Notes key — an application key or Notes' own — and says whose it is, quietly", (name, chord, owner) => {
    const { modal, current } = openFromHome();
    change(modal, "Spellcheck (Notes)", "Ctrl + ;");
    const { key, ...held } = chord;
    press(key, held);
    expect(current().keyBindings).toEqual({});
    const note = cellOf(modal, "Spellcheck (Notes)").querySelector<HTMLElement>(".settings__cell-note")!;
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(`${name} is already used by ${owner}.`);
    // In the cell, and nowhere else: no trouble panel, no second dialog.
    expect(document.querySelector(".trouble")).toBeNull();
    expect(document.querySelectorAll("dialog")).toHaveLength(1);
  });
});
