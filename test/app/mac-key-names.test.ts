// @vitest-environment jsdom
/**
 * **On a Mac, no key is named the PC's way** (2026-12-06).
 *
 * Every row Settings ▸ Hotkeys lists and View ▸ Hotkeys shows, in every
 * workspace, and every command's hint in a menu, read as a Mac draws keys:
 * ⌘ ⌃ ⌥ ⇧, never Ctrl, Alt or Shift, and never a key a Mac keyboard does not
 * have. The one that did was the Editor's "Right-Click Menu (Menu key,
 * Shift + F10)" row: a Mac has no Menu key, and Shift+F10 there is ⇧F10.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chordName, useKeyboard } from "../../app/src/screens/shortcuts.ts";
import { glanceAt, listedHotkeys, offerWorkspaces } from "../../app/src/shell/hotkeys.ts";
import { fakeEngine } from "../support/spell-engine.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { COMMANDS, hintsOf } = await import("../../app/src/workspaces/editor/commands.ts");

/** A PC's name for a key or modifier, as a word. */
const PC = /\b(Ctrl|Control|Alt|Shift|Cmd|Command|Win|Super|Meta)\b|Menu key|\+ /;

beforeEach(() => {
  useKeyboard("mac");
  offerWorkspaces(WORKSPACES);
});
afterEach(() => {
  useKeyboard("other");
});

describe("on a Mac", () => {
  it("every key Settings ▸ Hotkeys lists is named a Mac's way, label and key both", () => {
    const rows = listedHotkeys();
    expect(rows.length).toBeGreaterThan(40);
    const wrong = rows.flatMap((row) =>
      [row.label, ...row.defaults.map((chord) => chordName(chord))].filter((text) => PC.test(text)).map((text) => `${row.id}: ${text}`),
    );
    expect(wrong).toEqual([]);
  });

  it("every key View ▸ Hotkeys shows, in every workspace and on Home, is named a Mac's way", () => {
    const wrong = [undefined, ...WORKSPACES.map((workspace) => workspace.id)].flatMap((scope) =>
      glanceAt(scope).flatMap((group) =>
        group.rows.flatMap((row) =>
          [row.label, ...row.chords.map((chord) => chordName(chord))].filter((text) => PC.test(text)).map((text) => `${scope ?? "home"}: ${text}`),
        ),
      ),
    );
    expect(wrong).toEqual([]);
  });

  it("every command's hint in a menu is a Mac's: [⌘S], never [Ctrl + S]", () => {
    const hints = COMMANDS.flatMap((command) => hintsOf(command));
    expect(hints.length).toBeGreaterThan(20);
    expect(hints.filter((hint) => PC.test(hint))).toEqual([]);
  });

  it("lists the right-click menu's key as ⇧F10, which the app answers itself", () => {
    const row = listedHotkeys().find((each) => each.id === "typing-menu-key")!;
    expect(row.label).toBe("Right-Click Menu (⇧F10)");
    expect(row.defaults.map((chord) => chordName(chord))).toEqual(["⇧F10"]);
  });
});

describe("on every other keyboard", () => {
  it("still lists the Menu key and Shift+F10, as before", () => {
    useKeyboard("other");
    const row = listedHotkeys().find((each) => each.id === "typing-menu-key")!;
    expect(row.label).toBe("Right-Click Menu (Menu key, Shift + F10)");
  });
});
