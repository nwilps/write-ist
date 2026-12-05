/**
 * **The keys polish pass 2 added clash with nothing** (2026-12-05, YUG-22):
 * Down/Up Five Lines (Ctrl+Down, Ctrl+Up) in the Editor and in Notes, a View
 * row for each side panel (F6–F9) and All Panels (Ctrl+\), and Comments
 * (Ctrl+/). Each is declared, so Settings ▸ Hotkeys lists it and the writer
 * may rebind it; none shares a default with another key heard in the same
 * place — the workspace's own, its surface's, the application's — nor with a
 * key the application holds back, nor with one the desktop or the webview
 * keeps for itself.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { listedHotkeys, offerWorkspaces, reservedKeys } from "../../app/src/shell/hotkeys.ts";
import { chordsOverlap, type Chord } from "../../app/src/screens/shortcuts.ts";
import type { ListedHotkey } from "../../app/src/shell/workspace.ts";
import { fakeEngine } from "../support/spell-engine.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");

const NEW_KEYS = [
  "five-lines-down",
  "five-lines-up",
  "notes-five-lines-down",
  "notes-five-lines-up",
  "panel-formats",
  "panel-jump-to",
  "panel-elements",
  "panel-search",
  "all-panels",
  "comments",
];

/** Keys the window manager or the webview keeps, which no command should take by default. */
const OUTSIDE_KEYS: readonly Chord[] = [
  { key: "w", mod: true },
  { key: "q", mod: true },
  { key: "i", mod: true },
  { key: "r", mod: true },
  { key: "F5" },
  { key: "F11" },
  { key: "F12" },
  { key: "Tab", alt: true },
  { key: "F4", alt: true },
];

/** Whether two rows are ever heard in the same place: the same workspace, or one of them everywhere. */
const sameRoom = (one: ListedHotkey, other: ListedHotkey): boolean =>
  one.scope === undefined || other.scope === undefined || one.scope === other.scope;

afterEach(() => offerWorkspaces(WORKSPACES));

describe("the keys added on 2026-12-05", () => {
  offerWorkspaces(WORKSPACES);
  const rows = listedHotkeys();
  const added = NEW_KEYS.map((id) => rows.find((row) => row.id === id));

  it("are each declared once, rebindable, with a default", () => {
    expect(added.map((row) => row?.id)).toEqual(NEW_KEYS);
    for (const row of added) {
      expect(row!.fixed).toBe(false);
      expect(row!.defaults.length).toBeGreaterThan(0);
    }
  });

  it.each(NEW_KEYS)("%s shares its default with no other key heard where it is", (id) => {
    const row = rows.find((each) => each.id === id)!;
    const clashes = rows.filter(
      (other) =>
        other.id !== id &&
        sameRoom(row, other) &&
        other.defaults.some((chord) => row.defaults.some((mine) => chordsOverlap(mine, chord))),
    );
    expect(clashes.map((other) => `${other.id} (${other.scope ?? "everywhere"})`)).toEqual([]);
  });

  it.each(NEW_KEYS)("%s is none of the keys the application holds back", (id) => {
    const row = rows.find((each) => each.id === id)!;
    const held = reservedKeys().filter((taken) => row.defaults.some((mine) => chordsOverlap(mine, taken.chord)));
    expect(held.map((taken) => taken.label)).toEqual([]);
  });

  it.each(NEW_KEYS)("%s is none of the keys the desktop or the webview keeps", (id) => {
    const row = rows.find((each) => each.id === id)!;
    expect(OUTSIDE_KEYS.filter((outside) => row.defaults.some((mine) => chordsOverlap(mine, outside)))).toEqual([]);
  });
});
