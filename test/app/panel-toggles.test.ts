/**
 * Hiding the side panels (View; `panel-toggles.ts`, 2026-12-05): each of the
 * four on its own, and All Panels together, from View's rows or their keys —
 * F6 to F9 and Ctrl+\, each the writer's to rebind. A hidden panel keeps its
 * room, so nothing else moves; its menus still drop on Alt+F, Alt+E and Alt+V;
 * and which are hidden is kept in the Editor's place in the toolbox's memory,
 * beside the draft on the paper, and read again when the project opens.
 */
// @vitest-environment jsdom
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { importProject } from "../../src/project/import.ts";
import { openProject } from "../../src/project/open.ts";
import type { WorkspacePlace } from "../../src/project/workspace-places.ts";
import type { MountedWorkspace, Toolbox } from "../../app/src/shell/workspace.ts";
import { readFixtureBytes } from "../support/files.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { mountOnToolbox } from "../support/toolbox.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import {
  HIDDEN_PANELS_KEY,
  hiddenPanelsOf,
  keptHiddenPanels,
  PANEL_IDS,
  toggledAll,
  toggledOne,
} from "../../app/src/workspaces/editor/panel-toggles.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { editorWorkspace } = await import("../../app/src/workspaces/editor/editor.ts");
const { COMMANDS, commandById, commandForKey, isRebindable, useKeyBindings } = await import("../../app/src/workspaces/editor/commands.ts");

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");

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
  useKeyBindings({});
  temporary.remove();
  document.body.replaceChildren();
});

/** A memory that recalls `left` for the Editor's own place, and records every place kept. */
function memory(left: WorkspacePlace | undefined) {
  const kept: WorkspacePlace[] = [];
  const fake: Toolbox["memory"] = {
    recall: async (item) => (item === undefined ? left : undefined),
    remember: async () => true,
    forget: async () => {},
    openedAt: () => {},
    moved: () => {},
    keep: async (place, item) => {
      if (item === undefined && place !== undefined) kept.push(place);
    },
    stop: () => {},
  };
  return { fake, kept };
}

async function opening(left?: WorkspacePlace) {
  const into = document.createElement("div");
  document.body.append(into);
  const source = join(temporary.path, "Brick-&-Steel.fountain");
  writeFileSync(source, readFixtureBytes("Brick-&-Steel.fountain"));
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "3f2a1c44-0000-4000-8000-0123456789ab" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  const opened = await openProject(nodeFilesystem, imported.project, screenplaySurface);
  const remembered = memory(left);
  mounted = mountOnToolbox(editorWorkspace, into, { project: opened.project, filesystem: nodeFilesystem }, { memory: remembered.fake });
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  return { into, kept: remembered.kept };
}

const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};
const hiddenOnScreen = (into: HTMLElement): string[] =>
  [...into.querySelectorAll<HTMLElement>(".panel--hidden")].map((panel) => panel.dataset["panel"]!);

describe("which panels are hidden", () => {
  it("All Panels hides every one while they all show, and otherwise shows every one", () => {
    expect([...toggledAll(new Set())]).toEqual(PANEL_IDS);
    expect([...toggledAll(new Set(["search"]))]).toEqual([]);
    expect([...toggledAll(new Set(PANEL_IDS))]).toEqual([]);
  });

  it("one panel's row hides it if it shows, and shows it if it is hidden", () => {
    expect([...toggledOne(new Set(), "jump-to")]).toEqual(["jump-to"]);
    expect([...toggledOne(new Set(["jump-to", "search"]), "jump-to")]).toEqual(["search"]);
  });

  it("are kept as their ids, in View's order, and read back the same; nothing is kept when none is hidden", () => {
    expect(keptHiddenPanels(new Set(["search", "formats"]))).toBe("formats,search");
    expect(keptHiddenPanels(new Set())).toBeUndefined();
    expect([...hiddenPanelsOf("formats,search")]).toEqual(["formats", "search"]);
    // What is not a panel's id is left out, quietly.
    expect([...hiddenPanelsOf("search,notes,,FORMATS")]).toEqual(["search"]);
    expect([...hiddenPanelsOf(undefined)]).toEqual([]);
    expect([...hiddenPanelsOf(3)]).toEqual([]);
  });
});

describe("View's rows and their keys", () => {
  const press_ = (key: string, ctrlKey = false) => ({ key, ctrlKey, altKey: false, metaKey: false, shiftKey: false });

  it("are a row for each panel, then All Panels, in View, each heard wherever focus is", () => {
    const rows = COMMANDS.filter((command) => command.menu?.group === "panels");
    expect(rows.map((command) => [command.id, command.label, command.menu?.name, command.keys])).toEqual([
      ["panel-formats", "Menus Panel", "View", "window"],
      ["panel-jump-to", "Scenes Panel", "View", "window"],
      ["panel-elements", "Element Types Panel", "View", "window"],
      ["panel-search", "Search Panel", "View", "window"],
      ["all-panels", "All Panels", "View", "window"],
    ]);
    for (const command of rows) expect(isRebindable(command), command.id).toBe(true);
  });

  it("are F6, F7, F8, F9 and Ctrl+\\, which no other command of the Editor's has", () => {
    const keys: [string, boolean, string][] = [
      ["F6", false, "panel-formats"],
      ["F7", false, "panel-jump-to"],
      ["F8", false, "panel-elements"],
      ["F9", false, "panel-search"],
      ["\\", true, "all-panels"],
    ];
    for (const [key, ctrl, id] of keys) {
      const claims = COMMANDS.filter((command) => (["editor", "window"] as const).some((place) => commandForKey(press_(key, ctrl), place, [command]) !== undefined));
      expect(claims.map((command) => command.id), key).toEqual([id]);
    }
  });

  it("are ticked while the panels show", () => {
    const shown = new Set(["formats", "elements"]);
    const host = { panelShown: (id: string) => shown.has(id), allPanelsShown: () => false } as never;
    expect(commandById("panel-formats")!.checked!(host)).toBe(true);
    expect(commandById("panel-jump-to")!.checked!(host)).toBe(false);
    expect(commandById("all-panels")!.checked!(host)).toBe(false);
  });
});

describe("in the Editor", () => {
  it("hides a panel on its key, keeping its room and the panels beside it where they were, and shows it again", async () => {
    const { into, kept } = await opening();
    const scenes = into.querySelector<HTMLElement>('[data-panel="jump-to"]')!;
    const column = scenes.parentElement!;
    expect(press("F7").defaultPrevented).toBe(true);
    expect(hiddenOnScreen(into)).toEqual(["jump-to"]);
    // Still in its column, in its place: only made invisible.
    expect(scenes.parentElement).toBe(column);
    expect(scenes.hidden).toBe(false);
    expect(kept.at(-1)?.[HIDDEN_PANELS_KEY]).toBe("jump-to");
    press("F7");
    expect(hiddenOnScreen(into)).toEqual([]);
    // Nothing hidden is nothing kept for it: the place is the draft on the paper only.
    expect(kept.at(-1)).toEqual({ paper: "manuscript.fountain" });
  });

  it("hides them all on Ctrl+\\ and shows them all again; with one hidden, Ctrl+\\ shows it", async () => {
    const { into } = await opening();
    press("\\", { ctrlKey: true });
    expect(hiddenOnScreen(into)).toEqual(["formats", "jump-to", "elements", "search"]);
    press("\\", { ctrlKey: true });
    expect(hiddenOnScreen(into)).toEqual([]);
    press("F9");
    press("\\", { ctrlKey: true });
    expect(hiddenOnScreen(into)).toEqual([]);
  });

  it("still drops View from its hidden panel on Alt+V, so the way back is never out of reach", async () => {
    const { into } = await opening();
    press("F6");
    expect(hiddenOnScreen(into)).toEqual(["formats"]);
    press("v", { altKey: true });
    const view = into.querySelector<HTMLElement>('.drop-menu[aria-label="View"]')!;
    expect(view.hidden).toBe(false);
    const row = [...view.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"], [role="menuitem"]')].find((item) => item.textContent?.startsWith("Menus Panel"))!;
    expect(row.getAttribute("aria-checked")).toBe("false");
    row.click();
    expect(hiddenOnScreen(into)).toEqual([]);
  });

  it("opens with the panels the writer hid in this project hidden", async () => {
    const { into, kept } = await opening({ paper: "manuscript.fountain", [HIDDEN_PANELS_KEY]: "elements,search" });
    await vi.waitFor(() => expect(hiddenOnScreen(into)).toEqual(["elements", "search"]));
    // Read, not written again: opening keeps nothing.
    expect(kept).toEqual([]);
  });

  it("is the stylesheet's: a hidden panel is invisible and keeps its room; an open menu in it still shows", () => {
    const sheet = readFileSync(join(style, "panels.css"), "utf8");
    expect(sheet).toMatch(/\.panel--hidden \{\s*visibility: hidden;\s*\}/);
    expect(sheet).toMatch(/\.panel--hidden \.drop-menu:not\(\[hidden\]\) \{\s*visibility: visible;\s*\}/);
    expect(sheet).not.toMatch(/\.panel--hidden \{[^}]*display/);
  });

  /**
   * Noah's retest (2026-12-05): shown again after View hid it, the Scenes panel
   * came back as a square patch of its contents, cut short of its padding,
   * rounded edge and shadow — 38 and 40 times in 40 on Xvfb with F7 and
   * Ctrl+\\. It was the one panel that clipped (`overflow: hidden`), and
   * WebKitGTK repaints only a clipping box's contents when its visibility comes
   * back. No panel may clip: the scenes list scrolls in its own box.
   */
  it("lets no panel clip its overflow, or WebKitGTK draws it cut short when it is shown again", () => {
    const sheet = readFileSync(join(style, "panels.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const panelRules = [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, selector]) =>
      selector!.split(",").some((one) => /^\s*\.(?:panel(?:--[\w-]+)?|desk__column(?:--[\w-]+)?)\s*$/.test(one)),
    );
    expect(panelRules.map(([, selector]) => selector!.trim())).toEqual(
      expect.arrayContaining([".desk__column", ".panel", ".panel--scenes", ".panel--hidden"]),
    );
    for (const [, selector, body] of panelRules) {
      expect(body, selector!.trim()).not.toMatch(/(?:^|;|\s)(?:overflow(?:-[xy])?|clip-path|contain)\s*:/);
    }
    // The list is what scrolls, in a box of its own.
    expect(sheet).toMatch(/\.panel__scenes \{[^}]*overflow-y: auto;/);
  });

  it("hides and shows a panel by its class alone: the same box, never drawn afresh", async () => {
    const { into } = await opening();
    const before = [...into.querySelectorAll<HTMLElement>("[data-panel]")];
    press("\\", { ctrlKey: true });
    press("\\", { ctrlKey: true });
    press("F7");
    press("F7");
    const after = [...into.querySelectorAll<HTMLElement>("[data-panel]")];
    expect(after).toHaveLength(4);
    after.forEach((panel, index) => {
      expect(panel).toBe(before[index]);
      expect(panel.getAttribute("style")).toBeNull();
    });
    expect(hiddenOnScreen(into)).toEqual([]);
  });
});
