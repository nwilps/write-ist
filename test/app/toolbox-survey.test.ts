/**
 * The toolbox survey's steps 1c to 1h (`docs/TOOLBOX-SURVEY.md`): what two or
 * three workspaces each built for themselves, now built once — the spelling
 * group and its switch, the text-editing keys and the clipboard's items, one
 * Undo and Redo, Ctrl+K everywhere, the application's File rows, and the key
 * answering the registry does.
 *
 * No files, no corpus: the pieces are read directly.
 */
import { describe, expect, it, vi } from "vitest";
import {
  clipboardItems,
  MAX_SUGGESTIONS,
  spellcheckItem,
  SPELLCHECK_KEY,
  spellingItems,
  TEXT_EDITING_KEYS,
} from "../../app/src/menus/shared-items.ts";
import { declareHotkeys } from "../../app/src/shell/hotkeys.ts";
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
