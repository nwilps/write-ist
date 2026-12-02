/**
 * Add Comment's Ctrl+M through the mounted Editor (ADR-0045, amended
 * 2026-12-01): a declared command in the Editor's table, the writer's to
 * rebind, heard wherever focus is and not under a dialog. It used to be added
 * through the retired `toolbox.hotkeys.add`, locked.
 */
// @vitest-environment jsdom
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { importProject } from "../../src/project/import.ts";
import { openProject } from "../../src/project/open.ts";
import type { MountedWorkspace } from "../../app/src/shell/workspace.ts";
import { readFixtureBytes } from "../support/files.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { mountOnToolbox } from "../support/toolbox.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { editorWorkspace } = await import("../../app/src/workspaces/editor/editor.ts");
const { useKeyBindings } = await import("../../app/src/workspaces/editor/commands.ts");

// jsdom lays nothing out: a comment card asks where its words are, and is told nowhere.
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

async function opening(): Promise<HTMLElement> {
  const into = document.createElement("div");
  document.body.append(into);
  const source = join(temporary.path, "Brick-&-Steel.fountain");
  writeFileSync(source, readFixtureBytes("Brick-&-Steel.fountain"));
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "3f2a1c44-0000-4000-8000-0123456789ab" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  const opened = await openProject(nodeFilesystem, imported.project, screenplaySurface);
  mounted = mountOnToolbox(editorWorkspace, into, { project: opened.project, filesystem: nodeFilesystem });
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  return into;
}

const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};
const cards = (into: HTMLElement): number => into.querySelectorAll(".comment-card").length;

describe("Add Comment's key, declared in the Editor's table", () => {
  it("is Ctrl+M, answered by the Editor itself", async () => {
    const into = await opening();
    expect(cards(into)).toBe(0);
    expect(press("m", { ctrlKey: true }).defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(cards(into)).toBe(1));
  });

  it("is the writer's to rebind: their key adds a comment, and Ctrl+M then does nothing", async () => {
    const into = await opening();
    useKeyBindings({ "add-comment": [{ key: "F9" }] });
    // Taken away: swallowed, so nothing underneath answers it either.
    expect(press("m", { ctrlKey: true }).defaultPrevented).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(cards(into)).toBe(0);
    expect(press("F9").defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(cards(into)).toBe(1));
  });

  it("does nothing under a dialog", async () => {
    const into = await opening();
    const open = document.createElement("dialog");
    open.setAttribute("open", "");
    document.body.append(open);
    press("m", { ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(cards(into)).toBe(0);
  });
});
