/**
 * The Editor's command table, registered through the toolbox's contract
 * (ADR-0046, PR 2, step 7): declared in its manifest (`hotkeys`), so the
 * application lists it from launch — Settings ▸ Hotkeys from Home, before any
 * project is open — keeps the writer's own keys under the ids it always kept
 * them by. `main.ts` reaches it only through the shell.
 *
 * And the one rule beside it (ADR-0045, amended 2026-12-01): Notes and Plan
 * declare their keys the same way (`declareHotkeys`), so they are listed and
 * rebindable from launch too. **Every declared key is rebindable**; the only
 * locked keys are the application's fixed set — its own keys and the
 * Editor's typing keys — and Settings lists every one of them, greyed, with a
 * lock. A key is a workspace's own, answered only while it is on screen, and
 * the application's keys are no workspace's.
 */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HOTKEY_NOTE_FADES, HOTKEY_NOTE_STAYS, openSettingsDialog } from "../../app/src/screens/settings.ts";
import {
  applicationRows,
  declareHotkeys,
  GLOBAL_KEYS,
  listedHotkeys,
  offerWorkspaces,
  ownerOf,
  reservedKeys,
  undoOrRedo,
  useKeyBindings,
  type DeclaredHotkeys,
} from "../../app/src/shell/hotkeys.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../src/settings/settings.ts";
import { fakeEngine } from "../support/spell-engine.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { COMMANDS, RESERVED_KEYS, TYPING_KEYS, chordsOf, commandById, commandForKey, hintOf, isFixed, shortcutCommands } = await import("../../app/src/workspaces/editor/commands.ts");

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
    // After the application's own keys and its global keys (the toolbox survey, 1e); first of the workspaces, as its tab is.
    const app = [...applicationRows(), ...GLOBAL_KEYS.listed()];
    expect(listedHotkeys().slice(0, app.length)).toEqual(app);
    expect(listedHotkeys().slice(app.length, app.length + editors.length)).toEqual(editors);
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

  it("knows the table's keys, the writer's included, as the Editor's — and as no other workspace's", () => {
    offerWorkspaces(WORKSPACES);
    useKeyBindings({ "toggle-spellcheck": [{ key: "F7" }] });
    expect(ownerOf({ key: "F7" })).toBe("Spellcheck");
    expect(ownerOf({ key: "F7" }, "editor")).toBe("Spellcheck");
    // Another workspace's key answers only while that one is on screen, where the Editor's F7 does not.
    expect(ownerOf({ key: "F7" }, "other")).toBeUndefined();
    expect(ownerOf({ key: "k", mod: true })).toBe("Hotkeys");
    expect(ownerOf({ key: "m", mod: true }, "editor")).toBe("Add Comment");
    expect(ownerOf({ key: "Tab" }, "editor")).toBe("Next or Previous Element Type");
  });

  it("has no command the writer may not rebind but one whose key is of the fixed set — and lists every key of that set, locked", () => {
    offerWorkspaces(WORKSPACES);
    // Fixed by its key, never by a flag: the application's keys and the Editor's typing keys.
    const fixed = COMMANDS.filter(isFixed).map((command) => command.id);
    expect(fixed).toEqual(["save", "to-home", "previous-workspace", "next-workspace", "cut", "copy", "paste", "select-all"]);
    // A key other code answers (`elsewhere`) is only ever one of the fixed set — or a global key, which the
    // application answers wherever focus is: Hotkeys (Ctrl+K, the toolbox survey, 1f).
    for (const command of COMMANDS.filter((each) => each.keys === "elsewhere")) {
      expect(isFixed(command) || command.declaredKeys === GLOBAL_KEYS, command.id).toBe(true);
    }
    // Add Comment is the writer's now; so are Undo and Redo, set once for every
    // workspace (the toolbox survey, 1e), so no longer rows of the Editor's own.
    expect(shortcutCommands().find((row) => row.id === "add-comment")).toMatchObject({ fixed: false, scope: "editor" });
    for (const id of ["undo", "redo"]) {
      expect(shortcutCommands().find((row) => row.id === id), id).toBeUndefined();
      const row = listedHotkeys().find((each) => each.id === id)!;
      expect(row.fixed, id).toBe(false);
      expect(row.scope, id).toBeUndefined();
    }
    // Every listed row of the Editor's is rebindable, but the typing keys', which are all there, locked.
    const locked = shortcutCommands().filter((row) => row.fixed);
    expect(locked.map((row) => row.id)).toEqual(TYPING_KEYS.map((key) => key.id));
    expect(locked.flatMap((row) => row.defaults)).toEqual(RESERVED_KEYS.map((key) => key.chord));
    // And the application's own, first, all locked.
    expect(applicationRows().map((row) => [row.label, row.fixed])).toEqual([
      ["Home", true],
      ["Save", true],
      ...WORKSPACES.map((workspace) => [workspace.name, true]),
      ["Previous Workspace", true],
      ["Next Workspace", true],
    ]);
  });

  it("answers Undo and Redo, the writer's own keys included, and Undo's key with Shift redoes", () => {
    offerWorkspaces(WORKSPACES);
    const press = (key: string, more: { shiftKey?: boolean } = {}) => ({ key, ctrlKey: true, altKey: false, metaKey: false, ...more });
    expect(commandForKey(press("z"), "editor")?.id).toBe("undo");
    expect(commandForKey(press("y"), "editor")?.id).toBe("redo");
    useKeyBindings({ undo: [{ key: "F9" }] });
    expect(commandForKey({ key: "F9", ctrlKey: false, altKey: false, metaKey: false }, "editor")?.id).toBe("undo");
    expect(commandForKey(press("z"), "editor")).toBeUndefined();
    expect(hintOf(commandById("undo")!)).toBe("[F9]");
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

  it("are listed from launch, with no project open, under each workspace's name, every one rebindable", () => {
    offerWorkspaces(WORKSPACES);
    expect(rowsOf("notes")).toEqual([
      { id: "notes-spellcheck", label: "Spellcheck", defaults: [{ key: ";", mod: true }], fixed: false, scope: "notes", heading: "Notes" },
      // The caret five lines up or down, as on the paper (2026-12-05); with Option too on a Mac, where ⌘Up is the start (2026-12-06).
      {
        id: "notes-five-lines-up",
        label: "Up Five Lines",
        defaults: [{ key: "ArrowUp", mod: true, mac: { key: "ArrowUp", mod: true, alt: true } }],
        fixed: false,
        scope: "notes",
        heading: "Notes",
      },
      {
        id: "notes-five-lines-down",
        label: "Down Five Lines",
        defaults: [{ key: "ArrowDown", mod: true, mac: { key: "ArrowDown", mod: true, alt: true } }],
        fixed: false,
        scope: "notes",
        heading: "Notes",
      },
      { id: "notes-context-menu", label: "Right-Click Menu", defaults: [{ key: "Enter", mod: true, alt: true }], fixed: false, scope: "notes", heading: "Notes" },
      // Notes has a writing area: the text-editing keys are listed under it, locked (the toolbox survey, 1d).
      { id: "notes-typing-cut", label: "Cut", defaults: [{ key: "x", mod: true }], fixed: true, scope: "notes", heading: "Notes" },
      { id: "notes-typing-copy", label: "Copy", defaults: [{ key: "c", mod: true }], fixed: true, scope: "notes", heading: "Notes" },
      { id: "notes-typing-paste", label: "Paste", defaults: [{ key: "v", mod: true }], fixed: true, scope: "notes", heading: "Notes" },
      { id: "notes-typing-select-all", label: "Select All", defaults: [{ key: "a", mod: true }], fixed: true, scope: "notes", heading: "Notes" },
    ]);
    // Plan's Undo and Redo are the application's now, one key each for every workspace (the toolbox survey, 1e).
    expect(rowsOf("plan").map((row) => [row.id, row.fixed])).toEqual([
      ["plan-context-menu", false],
      ["plan-open", false],
      ["plan-rename", false],
      ["plan-delete", false],
    ]);
    // Save is the application's, listed once, locked, before them all.
    expect(listedHotkeys().filter((row) => row.label.startsWith("Save"))).toEqual([{ id: "app-save", label: "Save", defaults: [{ key: "s", mod: true }], fixed: true, heading: "Everywhere" }]);
    // After the Editor's, in the bar's order.
    const ids = listedHotkeys().map((row) => row.id);
    expect(ids.indexOf("toggle-spellcheck")).toBeLessThan(ids.indexOf("notes-spellcheck"));
    expect(ids.indexOf("notes-context-menu")).toBeLessThan(ids.indexOf("plan-context-menu"));
  });

  it("answer the writer's own keys once Settings hands them in, Plan's Undo included", () => {
    offerWorkspaces(WORKSPACES);
    const notes = WORKSPACES.find((workspace) => workspace.id === "notes")!.hotkeys as DeclaredHotkeys;
    const press = (key: string, more: { ctrlKey?: boolean; altKey?: boolean } = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...more });
    expect(notes.matches("spellcheck", press(";", { ctrlKey: true }))).toBe(true);
    useKeyBindings({ "notes-spellcheck": [{ key: "F7" }] });
    expect(notes.matches("spellcheck", press(";", { ctrlKey: true }))).toBe(false);
    expect(notes.matches("spellcheck", press("F7"))).toBe(true);
    expect(notes.hint("spellcheck")).toBe("[F7]");
    // Plan's Undo, which a workspace once locked, is the writer's: the one Undo, set once for every workspace (1e).
    useKeyBindings({ undo: [{ key: "F8" }] });
    expect(undoOrRedo({ ...press("F8"), shiftKey: false })).toBe("undo");
    expect(undoOrRedo({ ...press("z", { ctrlKey: true }), shiftKey: false })).toBe("taken-away");
    useKeyBindings({ "notes-spellcheck": [{ key: "F7" }] });
    // Only Notes' own: the Editor's Spellcheck keeps its key.
    expect(hintOf(commandById("toggle-spellcheck")!)).toBe("[Ctrl + ;]");
    useKeyBindings({ "notes-spellcheck": [] });
    expect(notes.hint("spellcheck")).toBeUndefined();
  });

  it("may share a key with another workspace, never with the application's own", () => {
    offerWorkspaces(WORKSPACES);
    // Ctrl+; is the Editor's Spellcheck and Notes' Spellcheck, each answered only on its own screen.
    // Listed under each workspace's heading, so named plainly (the toolbox survey, 1f).
    expect(ownerOf({ key: ";", mod: true }, "notes")).toBe("Spellcheck");
    expect(ownerOf({ key: ";", mod: true }, "editor")).toBe("Spellcheck");
    expect(ownerOf({ key: "F2" }, "plan")).toBe("Rename Card");
    expect(ownerOf({ key: "F2" }, "notes")).toBeUndefined();
    // Escape, Ctrl+S, the tabs' Alt keys, Alt+Left and Alt+Right are the application's.
    for (const scope of ["editor", "notes", "plan", "sketch"]) {
      expect(ownerOf({ key: "Escape" }, scope)).toBe("Home");
      expect(ownerOf({ key: "s", mod: true }, scope)).toBe("Save");
      expect(ownerOf({ key: "2", alt: true }, scope)).toBe("Notes");
      expect(ownerOf({ key: "ArrowLeft", alt: true }, scope)).toBe("Previous Workspace");
      // And the global keys, everywhere (the toolbox survey, 1e and 1f).
      expect(ownerOf({ key: "k", mod: true }, scope)).toBe("Hotkeys");
      expect(ownerOf({ key: "z", mod: true }, scope)).toBe("Undo");
    }
    expect(reservedKeys().filter((key) => key.scope === undefined).map((key) => key.label)).toEqual([
      "Home",
      "Save",
      "Previous Workspace",
      "Next Workspace",
      "Full Screen",
      ...WORKSPACES.map((workspace) => workspace.name),
    ]);
  });

  it("refuses an id that settings.json could not keep", () => {
    expect(() => declareHotkeys({ id: "notes", name: "Notes" }, [{ id: "Spell Check", label: "X", chord: { key: "F7" } }])).toThrow(/cannot be kept/);
  });

  it("has no way to lock a key: a declared key with Save's chord is refused, as the application's", () => {
    expect(() => declareHotkeys({ id: "notes", name: "Notes" }, [{ id: "save", label: "Save", chord: { key: "s", mod: true } }])).toThrow(
      /Ctrl \+ S\] is the application's Save key, so Notes cannot declare it/,
    );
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
  /** A cell by its name, and its heading where the name is under more than one: "Spellcheck (Notes)". */
  const cellOf = (modal: HTMLElement, label: string): HTMLElement => {
    const [, name, heading] = /^(.*?)(?: \((.+)\))?$/.exec(label)!;
    const cells = [...modal.querySelector('[aria-label="Commands and their keys"]')!.querySelectorAll<HTMLElement>(".settings__cell")];
    const under = (cell: HTMLElement): string | undefined =>
      cell.closest(".settings__section")?.querySelector(".settings__subheading")?.textContent ?? undefined;
    return cells.find((cell) => cell.querySelector(".settings__row-name")!.textContent === name && (heading === undefined || under(cell) === heading))!;
  };
  const press = (key: string, init: KeyboardEventInit = {}): void =>
    void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  const change = (modal: HTMLElement, label: string, now: string): void =>
    modal.querySelector<HTMLButtonElement>(`[aria-label="Change ${label}: ${now}"]`)!.click();

  it("lists every key: the Editor's, Notes' and Plan's, rebindable, and the fixed set greyed with a lock", () => {
    const { modal } = openFromHome();
    const names = [...modal.querySelector('[aria-label="Commands and their keys"]')!.querySelectorAll(".settings__row-name")].map((name) => name.textContent);
    expect(names).toEqual(listedHotkeys().map((row) => row.label));
    expect(names).toEqual(expect.arrayContaining(["Spellcheck", "Add Comment", "Undo", "Hotkeys", "Rename Card"]));
    // Grouped under headings (the toolbox survey, 1f): Everywhere first, then each workspace, then the screenplay's.
    const headings = [...modal.querySelector('[aria-label="Commands and their keys"]')!.querySelectorAll(".settings__subheading")].map((heading) => heading.textContent);
    expect(headings).toEqual(["Everywhere", "Editor", "Screenplay", "Notes", "Plan"]);
    // One Undo, for every workspace (the toolbox survey, 1e).
    expect(names.filter((name) => name?.startsWith("Undo"))).toEqual(["Undo"]);
    // Nothing hidden: the application's keys and the Editor's typing keys are there, locked.
    for (const label of ["Home", "Save", "Notes", "Previous Workspace", "New Element", "Next or Previous Element Type", "Bold", "Paste"]) {
      const cell = cellOf(modal, label);
      expect(cell, label).toBeDefined();
      expect(cell.classList.contains("settings__cell--fixed"), label).toBe(true);
      expect(cell.querySelector(".settings__chip--fixed"), label).not.toBeNull();
      expect(cell.querySelector('.settings__lock[aria-label="Locked"] svg'), label).not.toBeNull();
      expect(cell.querySelector("button"), label).toBeNull();
    }
    // A declared key is the writer's: no lock, and a chip to change it.
    for (const label of ["Add Comment", "Undo", "Spellcheck (Notes)"]) {
      const cell = cellOf(modal, label);
      expect(cell.classList.contains("settings__cell--fixed"), label).toBe(false);
      expect(cell.querySelector(".settings__lock"), label).toBeNull();
      expect(cell.querySelector("button"), label).not.toBeNull();
    }
  });

  it("rebinds a Notes key and keeps it under Notes' id, leaving the Editor's alone", () => {
    const { modal, current } = openFromHome();
    change(modal, "Spellcheck (Notes)", "Ctrl + ;");
    // The Editor's Add Comment key: the Editor's alone, answered only while it is on screen, so Notes may have it.
    press("m", { ctrlKey: true });
    expect(current().keyBindings).toEqual({ "notes-spellcheck": [{ key: "m", mod: true }] });
    expect(hintOf(commandById("toggle-spellcheck")!)).toBe("[Ctrl + ;]");
    const notes = WORKSPACES.find((workspace) => workspace.id === "notes")!.hotkeys as DeclaredHotkeys;
    expect(notes.hint("spellcheck")).toBe("[Ctrl + M]");
  });

  it("keeps Notes' Spellcheck on Ctrl+; and refuses it Ctrl+K, which is Hotkeys everywhere now (the toolbox survey, 1f)", () => {
    const { modal, current } = openFromHome();
    expect(cellOf(modal, "Spellcheck (Notes)").querySelector(".settings__chip")!.textContent).toBe("Ctrl + ;");
    change(modal, "Spellcheck (Notes)", "Ctrl + ;");
    press("k", { ctrlKey: true });
    expect(current().keyBindings).toEqual({});
    const note = cellOf(modal, "Spellcheck (Notes)").querySelector<HTMLElement>(".settings__cell-note")!;
    expect(note.textContent).toBe("Ctrl + K is already used by Hotkeys.");
  });

  it("quietly leaves out a Ctrl+K a writer once gave Notes' Spellcheck: Hotkeys keeps it, Spellcheck has its own again", () => {
    useKeyBindings({ "notes-spellcheck": [{ key: "k", mod: true }] });
    const notes = WORKSPACES.find((workspace) => workspace.id === "notes")!.hotkeys as DeclaredHotkeys;
    expect(notes.hint("spellcheck")).toBe("[Ctrl + ;]");
    expect(ownerOf({ key: "k", mod: true }, "notes")).toBe("Hotkeys");
  });

  describe("the note that says a key is taken (pre-MVP polish, 2026-12-03)", () => {
    afterEach(() => void vi.useRealTimers());

    const refuse = (modal: HTMLElement): HTMLElement => {
      change(modal, "Spellcheck (Notes)", "Ctrl + ;");
      press("k", { ctrlKey: true });
      return cellOf(modal, "Spellcheck (Notes)").querySelector<HTMLElement>(".settings__cell-note")!;
    };

    it("stays a few seconds, then fades and goes, by itself", () => {
      vi.useFakeTimers();
      const { modal } = openFromHome();
      const note = refuse(modal);
      expect(note.hidden).toBe(false);
      expect(note.dataset["fading"]).toBeUndefined();
      vi.advanceTimersByTime(HOTKEY_NOTE_STAYS - 1);
      expect(note.hidden).toBe(false);
      expect(note.dataset["fading"]).toBeUndefined();
      vi.advanceTimersByTime(1);
      // Fading: still there for a screen reader to have heard, going for the eye.
      expect(note.dataset["fading"]).toBe("true");
      expect(note.hidden).toBe(false);
      vi.advanceTimersByTime(HOTKEY_NOTE_FADES);
      expect(note.hidden).toBe(true);
      expect(note.textContent).toBe("");
      expect(note.dataset["fading"]).toBeUndefined();
    });

    it("starts its time again when another key is refused while it is up", () => {
      vi.useFakeTimers();
      const { modal } = openFromHome();
      const note = refuse(modal);
      vi.advanceTimersByTime(HOTKEY_NOTE_STAYS - 10);
      change(modal, "Spellcheck (Notes)", "Ctrl + ;");
      press("s", { ctrlKey: true });
      expect(note.textContent).toBe("Ctrl + S is already used by Save.");
      vi.advanceTimersByTime(HOTKEY_NOTE_STAYS - 1);
      expect(note.hidden).toBe(false);
      expect(note.dataset["fading"]).toBeUndefined();
      vi.advanceTimersByTime(1 + HOTKEY_NOTE_FADES);
      expect(note.hidden).toBe(true);
    });

    it("is said politely, with an icon as well as a colour", () => {
      const { modal } = openFromHome();
      const note = refuse(modal);
      expect(note.getAttribute("role")).toBe("status");
      expect(note.getAttribute("aria-live")).toBe("polite");
      expect(note.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    });

    it("is red, and floats: the cell and its row keep their size and place", () => {
      const css = readFileSync(join(root, "app", "src", "style", "settings.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const body = (selector: string): string => {
        const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const found = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css);
        if (found === null) throw new Error(`no rule for ${selector}`);
        return found[1]!.replace(/\s+/g, " ");
      };
      const note = body(".settings__cell-note");
      expect(note).toContain("position: absolute");
      expect(note).toContain("color: var(--colour-alarm)");
      expect(note).toContain("pointer-events: none");
      expect(body(".settings__cell:has(.settings__cell-line)")).toContain("position: relative");
      const fading = body('.settings__cell-note[data-fading="true"]');
      expect(fading).toContain("opacity: 0");
      expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.settings__cell-note \{\s*transition: none;/);
      // The code's durations are the stylesheet's.
      const tokens = readFileSync(join(root, "app", "src", "style", "tokens.css"), "utf8");
      expect(tokens).toContain(`--duration-hotkey-note: ${HOTKEY_NOTE_STAYS / 1000}s;`);
      expect(tokens).toContain(`--duration-hotkey-note-fade: ${HOTKEY_NOTE_FADES}ms;`);
    });
  });

  it("refuses a global key a workspace's key has, naming the workspace", () => {
    const { modal, current } = openFromHome();
    change(modal, "Hotkeys", "Ctrl + K");
    press(";", { ctrlKey: true });
    expect(current().keyBindings).toEqual({});
    expect(cellOf(modal, "Hotkeys").querySelector(".settings__cell-note")!.textContent).toBe("Ctrl + ; is already used by Spellcheck (Editor).");
  });

  it.each([
    ["Alt + 2", { key: "2", altKey: true }, "Notes"],
    ["Alt + Left", { key: "ArrowLeft", altKey: true }, "Previous Workspace"],
    ["Ctrl + Alt + Enter", { key: "Enter", ctrlKey: true, altKey: true }, "Right-Click Menu"],
    ["Ctrl + S", { key: "s", ctrlKey: true }, "Save"],
    ["Ctrl + Z", { key: "z", ctrlKey: true }, "Undo"],
    ["Ctrl + C", { key: "c", ctrlKey: true }, "Copy"],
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
