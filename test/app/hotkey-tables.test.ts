/**
 * The Editor's command table, registered through the toolbox's contract
 * (ADR-0046, PR 2, step 7): declared in its manifest (`hotkeys`), so the
 * application lists it from launch — Settings ▸ Hotkeys from Home, before any
 * project is open — keeps the writer's own keys under the ids it always kept
 * them by, and refuses its keys to every other workspace. `main.ts` reaches it
 * only through the shell.
 */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addHotkey, listedHotkeys, offerWorkspaces, ownerOf, reservedKeys, useKeyBindings } from "../../app/src/shell/hotkeys.ts";
import { fakeEngine } from "../support/spell-engine.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { RESERVED_KEYS, chordsOf, commandById, commandForKey, hintOf, shortcutCommands } = await import("../../app/src/workspaces/editor/commands.ts");

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

afterEach(() => {
  useKeyBindings({});
  offerWorkspaces(WORKSPACES);
});

describe("the Editor's command table, through the shell", () => {
  it("is listed from launch, with no project open, exactly as the table lists itself", () => {
    // As `main.ts` does at launch, and nothing more.
    offerWorkspaces(WORKSPACES);
    expect(listedHotkeys()).toEqual(shortcutCommands());
    expect(listedHotkeys().map((row) => row.id)).toContain("toggle-spellcheck");
    expect(reservedKeys()).toEqual(RESERVED_KEYS);
  });

  it("hands the writer's own keys to the Editor, under the ids Settings has always kept them by", () => {
    offerWorkspaces(WORKSPACES);
    const spellcheck = commandById("toggle-spellcheck")!;
    expect(hintOf(spellcheck)).toBe("[Ctrl + ;]");
    // A `keyBindings` entry as settings.json holds one.
    useKeyBindings({ "toggle-spellcheck": [{ key: "l", alt: true }] });
    expect(chordsOf(spellcheck)).toEqual([{ key: "l", alt: true }]);
    expect(hintOf(spellcheck)).toBe("[Alt + L]");
    expect(commandForKey({ key: "l", altKey: true, ctrlKey: false, metaKey: false, shiftKey: false }, "editor")?.id).toBe("toggle-spellcheck");
    useKeyBindings({});
    expect(hintOf(spellcheck)).toBe("[Ctrl + ;]");
  });

  it("refuses the table's keys, the writer's included, to a workspace's toolbox.hotkeys.add", () => {
    offerWorkspaces(WORKSPACES);
    useKeyBindings({ "toggle-spellcheck": [{ key: "F7" }] });
    expect(ownerOf({ key: "F7" })).toBe("Spellcheck");
    expect(addHotkey({ id: "other", name: "Other" }, { id: "x", label: "X", chord: { key: "F7" }, act: () => {} })).toBeUndefined();
    expect(ownerOf({ key: "k", mod: true })).toBe("Hotkeys");
  });

  it("lists nothing of the Editor's once the Editor is not offered", () => {
    offerWorkspaces(WORKSPACES.filter((workspace) => workspace.id !== "editor"));
    expect(listedHotkeys()).toEqual([]);
    expect(reservedKeys()).toEqual([]);
  });

  it("is not imported by main.ts, which goes through the shell", () => {
    const main = readFileSync(join(root, "app", "src", "main.ts"), "utf8");
    expect(main).not.toMatch(/workspaces\/editor\/commands/);
    expect(main).toMatch(/listedHotkeys\(\)/);
  });
});
