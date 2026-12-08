/**
 * **A surface's keys, at a level of their own** (ADR-0046, amended
 * 2026-12-01): the screenplay's Ctrl+1…7 are declared to the application's
 * one registry of keys by the surface, not as rows of the Editor's own table.
 * Settings ▸ Hotkeys lists them under the surface's name, every one the
 * writer's to rebind; the fixed set stays listed and locked.
 */
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { openSettingsDialog } from "../../app/src/screens/settings.ts";
import { declareSurfaceHotkeys, listedHotkeys, offerWorkspaces, ownerOf, reservedKeys, useKeyBindings } from "../../app/src/shell/hotkeys.ts";
import { DEFAULT_SETTINGS, type Settings } from "../../src/settings/settings.ts";

const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { EDITOR_KEY_TABLE, commandById, commandForKey, hintOf } = await import("../../app/src/workspaces/editor/commands.ts");
const { SURFACES, hotkeysOf } = await import("../../app/src/surfaces/index.ts");

const ELEMENT_IDS = [
  "element-scene-heading",
  "element-action",
  "element-character",
  "element-dialogue",
  "element-parenthetical",
  "element-transition",
  "element-centered",
];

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
// The application offers no workspaces until it says so; the next file in this process starts there too.
afterAll(() => offerWorkspaces([]));

describe("the surface's level of the registry of keys", () => {
  it("lists the screenplay's keys under its name, after the Editor's own and before Notes', every one rebindable", () => {
    offerWorkspaces(WORKSPACES);
    const rows = listedHotkeys();
    const surface = rows.filter((row) => row.heading === "Screenplay");
    expect(surface.map((row) => row.id)).toEqual(ELEMENT_IDS);
    expect(surface.map((row) => row.label)).toEqual(["Scene Heading", "Action", "Character", "Dialogue", "Parenthetical", "Transition", "Centered Text"]);
    for (const row of surface) expect(row, row.id).toMatchObject({ fixed: false, scope: "editor" });
    // Not rows of the Editor's own table.
    expect(EDITOR_KEY_TABLE.listed().map((row) => row.id)).not.toContain("element-action");
    const ids = rows.map((row) => row.id);
    expect(ids.indexOf("typing-view-menu")).toBeLessThan(ids.indexOf("element-scene-heading"));
    expect(ids.indexOf("element-centered")).toBeLessThan(ids.indexOf("notes-spellcheck"));
    // Every row is under a heading now (the toolbox survey, 1f); only the surface's are under the surface's name.
    expect(rows.every((row) => row.heading !== undefined)).toBe(true);
    expect(rows.filter((row) => row.heading === "Screenplay").map((row) => row.id)).toEqual(ELEMENT_IDS);
  });

  it("is the surface's own table, which the Editor's manifest hosts", () => {
    const editor = WORKSPACES.find((workspace) => workspace.id === "editor")!;
    // The surface's own table, with the Tab order View ▸ Hotkeys draws after its keys (the toolbox survey, 1f).
    expect(editor.surfaceHotkeys!.map((table) => table.listed())).toEqual(SURFACES.map((surface) => hotkeysOf(surface).listed()));
    expect(editor.surfaceHotkeys!.map((table) => table.use)).toEqual(SURFACES.map((surface) => hotkeysOf(surface).use));
    expect(editor.surfaceHotkeys!.every((table) => table.glance !== undefined)).toBe(true);
    expect(hotkeysOf(SURFACES[0]!)).toBe(hotkeysOf(SURFACES[0]!));
    offerWorkspaces(WORKSPACES.filter((workspace) => workspace.id !== "editor"));
    expect(listedHotkeys().filter((row) => row.heading === "Screenplay")).toEqual([]);
  });

  it("answers the writer's own key for one, kept under the id it always had", () => {
    offerWorkspaces(WORKSPACES);
    const press = (key: string, ctrlKey = true) => ({ key, ctrlKey, altKey: false, metaKey: false });
    expect(commandForKey(press("2"), "editor")?.id).toBe("element-action");
    useKeyBindings({ "element-action": [{ key: "F4" }] });
    expect(commandForKey(press("F4", false), "editor")?.id).toBe("element-action");
    expect(commandForKey(press("2"), "editor")).toBeUndefined();
    expect(hintOf(commandById("element-action")!)).toBe("[F4]");
    expect(ownerOf({ key: "F4" }, "editor")).toBe("Action");
    // Answered only while the Editor is on screen.
    expect(ownerOf({ key: "F4" }, "notes")).toBeUndefined();
  });

  it("refuses a surface an application key, as it refuses a workspace one", () => {
    expect(() => declareSurfaceHotkeys({ name: "Test" }, { id: "editor" }, [{ id: "save-too", label: "Save", chord: { key: "s", mod: true } }])).toThrow(
      /application's Save key/,
    );
  });
});

describe("Settings ▸ Hotkeys", () => {
  const openKeys = (): HTMLElement => {
    offerWorkspaces(WORKSPACES);
    let settings: Settings = DEFAULT_SETTINGS;
    const into = document.createElement("div");
    document.body.append(into);
    const modal = openSettingsDialog(into, {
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
    return modal;
  };

  it("shows the screenplay's keys under a Screenplay heading, each with a chip to change it", () => {
    const modal = openKeys();
    const sections = [...modal.querySelectorAll('[aria-label="Commands and their keys"] > .settings__section')].filter(
      (each) => each.querySelector(".settings__subheading")!.textContent === "Screenplay",
    );
    expect(sections).toHaveLength(1);
    const section = sections[0]!;
    expect(section.querySelector(".settings__subheading")!.textContent).toBe("Screenplay");
    const names = [...section.querySelectorAll(".settings__row-name")].map((name) => name.textContent);
    expect(names).toEqual(["Scene Heading", "Action", "Character", "Dialogue", "Parenthetical", "Transition", "Centered Text"]);
    for (const cell of section.querySelectorAll(".settings__cell")) {
      expect(cell.classList.contains("settings__cell--fixed")).toBe(false);
      expect(cell.querySelector(".settings__lock")).toBeNull();
    }
    expect(modal.querySelector('[aria-label="Change Scene Heading: Ctrl + 1"]')).not.toBeNull();
  });

  it("rebinds one there, and keeps the application's keys locked", async () => {
    const modal = openKeys();
    modal.querySelector<HTMLButtonElement>('[aria-label="Change Action: Ctrl + 2"]')!.click();
    const listening = modal.querySelector<HTMLElement>(".settings__chip--capturing")!;
    listening.dispatchEvent(new KeyboardEvent("keydown", { key: "j", ctrlKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(commandForKey({ key: "j", ctrlKey: true, altKey: false, metaKey: false }, "editor")?.id).toBe("element-action"));
    expect(modal.querySelector('[aria-label="Change Action: Ctrl + J"]')).not.toBeNull();
    // Save is the application's, locked, and no surface key takes it.
    const save = [...modal.querySelectorAll(".settings__cell")].find((cell) => cell.querySelector(".settings__row-name")!.textContent === "Save")!;
    expect(save.classList.contains("settings__cell--fixed")).toBe(true);
    expect(save.querySelector(".settings__lock")).not.toBeNull();
  });
});
