/**
 * The toolbox survey's steps 1c to 1h (`docs/TOOLBOX-SURVEY.md`): what two or
 * three workspaces each built for themselves, now built once — the spelling
 * group and its switch, the text-editing keys and the clipboard's items, one
 * Undo and Redo, Ctrl+K everywhere, the application's File rows, and the key
 * answering the registry does.
 *
 * No files, no corpus: the pieces are read directly.
 */
// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { clipboardItems, MAX_SUGGESTIONS, spellcheckItem, spellingItems, undoItems } from "../../app/src/menus/shared-items.ts";
import {
  answerWindowKey,
  declareHotkeys,
  GLOBAL_KEYS,
  listenForKeys,
  listedHotkeys,
  offerWorkspaces,
  ownerOf,
  SPELLCHECK_KEY,
  TEXT_EDITING_KEYS,
  undoOrRedo,
  useKeyBindings,
} from "../../app/src/shell/hotkeys.ts";
import { settingsFrom } from "../../src/settings/settings.ts";
import { hintNow, type MenuItem } from "../../app/src/menus/drop-menu.ts";

const labels = (items: readonly MenuItem[]): string[] => items.map((item) => item.label);

describe("the spelling group, shared by the Editor and Notes (1c)", () => {
  const word = (found: () => Promise<readonly string[]>) => ({ suggestions: found, replace: vi.fn(), addToDictionary: vi.fn() });

  it("offers up to five suggestions, then Add to Dictionary", async () => {
    const asked = word(async () => ["one", "two", "three", "four", "five", "six"]);
    const items = await spellingItems(asked);
    expect(MAX_SUGGESTIONS).toBe(5);
    expect(labels(items)).toEqual(["one", "two", "three", "four", "five", "Add to Dictionary"]);
    items[1]!.act();
    expect(asked.replace).toHaveBeenCalledWith("two");
    items[5]!.act();
    expect(asked.addToDictionary).toHaveBeenCalledOnce();
  });

  it("says No Suggestions, greyed, when there are none, and when the dictionary would not answer", async () => {
    for (const found of [async () => [], () => Promise.reject(new Error("no dictionary"))]) {
      const items = await spellingItems(word(found));
      expect(labels(items)).toEqual(["No Suggestions", "Add to Dictionary"]);
      expect(items[0]!.unavailable).toBe(true);
    }
  });

  it("keeps the Spellcheck switch on Ctrl+; — the key both workspaces always had", () => {
    expect(SPELLCHECK_KEY).toEqual({ id: "spellcheck", label: "Spellcheck", chord: { key: ";", mod: true } });
    const item = spellcheckItem({ hint: () => "[Ctrl + ;]", checked: () => true, act: vi.fn() });
    expect(item.label).toBe("Spellcheck");
    expect(hintNow(item)).toBe("[Ctrl + ;]");
    expect(item.checked?.()).toBe(true);
  });
});

describe("the text-editing keys and the clipboard's items (1d)", () => {
  it("are Cut, Copy, Paste and Select All, on their usual keys", () => {
    expect(TEXT_EDITING_KEYS.map((key) => [key.label, key.chord])).toEqual([
      ["Cut", { key: "x", mod: true }],
      ["Copy", { key: "c", mod: true }],
      ["Paste", { key: "v", mod: true }],
      ["Select All", { key: "a", mod: true }],
    ]);
  });

  it("grey Cut and Copy with nothing selected, and Cut and Paste where nothing may change", () => {
    const acts = { cut: vi.fn(), copy: vi.fn(), paste: vi.fn(), selectAll: vi.fn() };
    const greyed = (items: readonly MenuItem[]): string[] => items.filter((item) => item.unavailable === true).map((item) => item.label);
    expect(greyed(clipboardItems({ ...acts, selected: true }))).toEqual([]);
    expect(greyed(clipboardItems({ ...acts, selected: false }))).toEqual(["Cut", "Copy"]);
    expect(greyed(clipboardItems({ ...acts, selected: true, writable: false }))).toEqual(["Cut", "Paste"]);
    const items = clipboardItems({ ...acts, selected: true });
    expect(items.map((item) => hintNow(item))).toEqual(["[Ctrl + X]", "[Ctrl + C]", "[Ctrl + V]", "[Ctrl + A]"]);
    items.forEach((item) => item.act());
    for (const act of Object.values(acts)) expect(act).toHaveBeenCalledOnce();
  });

  it("are listed, locked, under a workspace that says it has a writing area, and none of its keys may be one", () => {
    const table = declareHotkeys({ id: "jot", name: "Jot" }, [{ id: "go", label: "Go", chord: { key: "g", mod: true } }], { textEditing: true });
    expect(table.listed().map((row) => [row.id, row.fixed])).toEqual([
      ["jot-go", false],
      ["jot-typing-cut", true],
      ["jot-typing-copy", true],
      ["jot-typing-paste", true],
      ["jot-typing-select-all", true],
    ]);
    expect(table.reserved.map((key) => key.chord.key)).toEqual(["x", "c", "v", "a"]);
    expect(() =>
      declareHotkeys({ id: "jot", name: "Jot" }, [{ id: "copy-all", label: "Copy All", chord: { key: "c", mod: true } }], { textEditing: true }),
    ).toThrow(/Ctrl \+ C.*text-editing key/);
    // Without a writing area, the keys are the workspace's to give.
    expect(declareHotkeys({ id: "jot", name: "Jot" }, [{ id: "go", label: "Go", chord: { key: "c", mod: true } }]).listed()).toHaveLength(1);
  });
});

describe("one Undo and one Redo, for every workspace (1e)", () => {
  const press = (key: string, more: { ctrlKey?: boolean; shiftKey?: boolean } = {}) => ({
    key,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    ...more,
  });

  it("are Ctrl+Z and Ctrl+Y, and Ctrl+Shift+Z still redoes", () => {
    useKeyBindings({});
    expect(undoOrRedo(press("z", { ctrlKey: true }))).toBe("undo");
    expect(undoOrRedo(press("y", { ctrlKey: true }))).toBe("redo");
    expect(undoOrRedo(press("Z", { ctrlKey: true, shiftKey: true }))).toBe("redo");
    expect(undoOrRedo(press("z"))).toBeUndefined();
    expect(undoOrRedo(press("s", { ctrlKey: true }))).toBeUndefined();
  });

  it("are set once, under the ids the Editor's always were, and every workspace hears the writer's key", () => {
    try {
      useKeyBindings({ undo: [{ key: "F9" }] });
      expect(undoOrRedo(press("F9"))).toBe("undo");
      expect(undoOrRedo(press("F9", { shiftKey: true }))).toBe("redo");
      // The webview's own Ctrl+Z is swallowed, so nothing undoes by itself.
      expect(undoOrRedo(press("z", { ctrlKey: true }))).toBe("taken-away");
      expect(GLOBAL_KEYS.hint("undo")).toBe("[F9]");
      expect(undoItems({ undo: vi.fn(), redo: vi.fn() }).map((item) => hintNow(item))).toEqual(["[F9]", "[Ctrl + Y]"]);
    } finally {
      useKeyBindings({});
    }
  });

  it("are listed once in Settings ▸ Hotkeys, rebindable, and no workspace lists one of its own", () => {
    offerWorkspaces([]);
    const rows = listedHotkeys().filter((row) => ["Undo", "Redo"].includes(row.label.replace(/ \(.*\)$/, "")));
    expect(rows.map((row) => [row.id, row.fixed, row.scope])).toEqual([
      ["undo", false, undefined],
      ["redo", false, undefined],
    ]);
  });

  it("are held everywhere: no workspace's key may be one", () => {
    expect(ownerOf({ key: "z", mod: true }, "plan")).toBe("Undo");
    expect(ownerOf({ key: "y", mod: true }, "notes")).toBe("Redo");
  });

  it("quietly leave out a workspace's key that one of them has taken", () => {
    const table = declareHotkeys({ id: "jot", name: "Jot" }, [
      { id: "go", label: "Go", chord: { key: "g", mod: true } },
      { id: "stop", label: "Stop", chord: { key: "t", mod: true } },
    ]);
    offerWorkspaces([{ id: "jot", name: "Jot", key: "9", hotkeys: table }]);
    try {
      useKeyBindings({ "jot-go": [{ key: "z", mod: true }], "jot-stop": [{ key: "y", mod: true }, { key: "F4" }] });
      // Go's only key was Undo's: it has its own again. Stop keeps the one that was not Redo's.
      expect(table.chordsOf("go")).toEqual([{ key: "g", mod: true }]);
      expect(table.chordsOf("stop")).toEqual([{ key: "F4" }]);
    } finally {
      useKeyBindings({});
      offerWorkspaces([]);
    }
  });

  it("take the writer's keys for Plan's old Undo and Redo, unless they had one for the Editor's", () => {
    expect(settingsFrom({ keyBindings: { "plan-undo": [{ key: "F8", alt: true }], "plan-redo": [{ key: "F7", alt: true }] } }).keyBindings).toEqual({
      undo: [{ key: "F8", alt: true }],
      redo: [{ key: "F7", alt: true }],
    });
    expect(settingsFrom({ keyBindings: { "plan-undo": [{ key: "F8", alt: true }], undo: [{ key: "F9", alt: true }] } }).keyBindings).toEqual({
      undo: [{ key: "F9", alt: true }],
    });
  });
});

describe("the application's File rows (1g)", () => {
  it("are one list: the Editor's File menu writes them, and every other workspace's File menu is made of them", async () => {
    const { FILE_ROWS, fileMenuItems } = await import("../../app/src/menus/file-rows.ts");
    const { commandById } = await import("../../app/src/workspaces/editor/commands.ts");
    expect(FILE_ROWS.map((row) => row.label)).toEqual(["Save Project", "Edit Project Details…", "Settings…", "Open Project…", "Go Home"]);
    for (const row of FILE_ROWS) {
      const command = commandById(row.id)!;
      expect([command.label, command.icon, command.menu], row.id).toEqual([row.label, row.icon, { name: "File", group: row.group }]);
    }
    const acts = { save: vi.fn(), toProjects: vi.fn(), editProjectDetails: vi.fn(), openSettings: vi.fn(), toHome: vi.fn() };
    const entries = fileMenuItems(acts);
    expect(entries.map((entry) => ("divider" in entry ? "—" : (entry as MenuItem).label))).toEqual([
      "Save Project",
      "—",
      "Edit Project Details…",
      "—",
      "Settings…",
      "—",
      "Open Project…",
      "Go Home",
    ]);
    const items = entries.filter((entry): entry is MenuItem => "label" in entry);
    expect(items.map((item) => hintNow(item))).toEqual(["[Ctrl + S]", undefined, undefined, undefined, "[Esc]"]);
    items.forEach((item) => item.act());
    for (const act of Object.values(acts)) expect(act).toHaveBeenCalledOnce();
  });
});

describe("key answering, in the registry (1h)", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });

  it("asks only the workspace on screen, in the order its answers were given, and keeps a used press from the rest of the window", () => {
    const heard: string[] = [];
    const stops = [
      listenForKeys("jot", (event) => (heard.push(`jot:${event.key}`), event.key === "j")),
      listenForKeys("jot", (event) => (heard.push(`jot-2:${event.key}`), true)),
      listenForKeys("pad", (event) => (heard.push(`pad:${event.key}`), true)),
    ];
    try {
      const used = key({ key: "j" });
      expect(answerWindowKey("jot", used, false)).toBe(true);
      expect(used.defaultPrevented).toBe(true);
      expect(heard).toEqual(["jot:j"]);
      heard.length = 0;
      expect(answerWindowKey("jot", key({ key: "q" }), false)).toBe(true);
      expect(heard).toEqual(["jot:q", "jot-2:q"]);
    } finally {
      for (const stop of stops) stop();
    }
    heard.length = 0;
    expect(answerWindowKey("jot", key({ key: "j" }), false)).toBe(false);
    expect(heard).toEqual([]);
  });

  it("asks no one under a dialog, or with no workspace on screen", () => {
    const answer = vi.fn(() => true);
    const stop = listenForKeys("jot", answer);
    try {
      expect(answerWindowKey("jot", key({ key: "j" }), true)).toBe(false);
      expect(answerWindowKey(undefined, key({ key: "j" }), false)).toBe(false);
      expect(answer).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it("keeps a zoom key no one answered from the webview, so the window never zooms — under a dialog too (1a)", () => {
    for (const dialogOpen of [false, true]) {
      const zoom = key({ key: "=", ctrlKey: true });
      expect(answerWindowKey("jot", zoom, dialogOpen)).toBe(false);
      expect(zoom.defaultPrevented).toBe(true);
    }
    const typed = key({ key: "a" });
    answerWindowKey("jot", typed, false);
    expect(typed.defaultPrevented).toBe(false);
  });

  it("is the only way a workspace hears the window's keys: none listens to the window itself", () => {
    const workspaces = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "workspaces");
    const files: string[] = [];
    const walk = (directory: string): void => {
      for (const name of readdirSync(directory)) {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith(".ts")) files.push(path);
      }
    };
    walk(workspaces);
    const listening = files.filter((path) => /(window|document)\.addEventListener\(\s*"keydown"/.test(readFileSync(path, "utf8")));
    expect(listening).toEqual([]);
  });
});
