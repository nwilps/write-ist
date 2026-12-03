/**
 * The one focus rule across workspaces and the menus (pre-MVP, keyboard and
 * dialog feel): after a switch the keys are on the workspace's own place — the
 * paper, the note being written, the Plan's board — with no click; and a menu
 * or a dialog closed with Escape gives them back to where the writer was.
 *
 * The real shell, wired as `main.ts` wires it, over an invented project.
 */
// @vitest-environment jsdom
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { answerKey } from "../../app/src/screens/shortcuts.ts";
import { useKeyBindings } from "../../app/src/shell/hotkeys.ts";
import { mountShell, type MountedShell } from "../../app/src/shell/shell.ts";
import type { Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { openWorkspacePlaces } from "../../src/project/workspace-places.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");

beforeAll(() => {
  window.addEventListener("keydown", (event) => {
    if (shell !== undefined && answerKey(event, { dialogOpen: document.querySelector("dialog[open]") !== null, gestures: shell.gestures })) event.preventDefault();
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

let temporary: { path: string; remove: () => void };
let opened: Project;
let shell: MountedShell | undefined;

beforeEach(async () => {
  temporary = temporaryDirectory();
  opened = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-paper-boats" }, join(temporary.path, "write-ist"), {
    title: "Paper Boats",
    type: "Feature",
  });
  // A note to write in, so Notes has a text to give the keys to.
  mkdirSync(join(opened.path, "notes"));
  writeFileSync(join(opened.path, "notes", "Ideas.md"), "A boat made of paper.\n");
});
afterEach(async () => {
  useKeyBindings({});
  await shell?.unmount();
  shell = undefined;
  document.body.replaceChildren();
  temporary.remove();
});

async function openProject(): Promise<HTMLElement> {
  const into = document.createElement("div");
  document.body.append(into);
  const quiet = (): (() => void) => () => {};
  shell = mountShell(into, {
    project: opened,
    filesystem: nodeFilesystem,
    workspaces: WORKSPACES,
    onClose: () => {},
    onHome: () => {},
    whenSwitchedAway: quiet,
    whenSwitchedBack: quiet,
    ledger: () => undefined,
    workspacePlaces: () => openWorkspacePlaces(nodeFilesystem, join(temporary.path, "app-data")),
    spellEngine: fakeEngine(),
    chooseCopyLocation: async () => undefined,
    choosePdfLocation: async () => undefined,
    openSettings: () => {},
    askToEditDetails: () => {},
  });
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  return into;
}

const alt = (key: string): boolean =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true, cancelable: true }));
const ctrl = (key: string): boolean =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, bubbles: true, cancelable: true }));
const press = (key: string): void =>
  void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

const paperOf = (into: HTMLElement): HTMLElement => into.querySelector<HTMLElement>('[data-workspace="editor"] .ProseMirror')!;
const noteOf = (into: HTMLElement): HTMLElement | null => into.querySelector<HTMLElement>('[data-workspace="notes"] .notes__text:not([hidden]) .ProseMirror, [data-workspace="notes"] .ProseMirror');
const boardOf = (into: HTMLElement): HTMLElement | null => into.querySelector<HTMLElement>('[data-workspace="plan"] .plan__board');

describe("the keys after a workspace switch", () => {
  it("land on the paper, the note and the board, with no click, every way round", async () => {
    const into = await openProject();
    expect(document.activeElement).toBe(paperOf(into));

    alt("2");
    await vi.waitFor(() => expect(noteOf(into)).not.toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(noteOf(into)));

    alt("3");
    await vi.waitFor(() => expect(boardOf(into)).not.toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(boardOf(into)));

    alt("1");
    expect(document.activeElement).toBe(paperOf(into));
    alt("2");
    expect(document.activeElement).toBe(noteOf(into));
    alt("3");
    expect(document.activeElement).toBe(boardOf(into));
    alt("2");
    expect(document.activeElement).toBe(noteOf(into));
  });
});

describe("the keys after a menu or a dialog closes", () => {
  it("the Editor's File menu, opened with Alt+F from the paper, gives them back to the paper on Escape", async () => {
    const into = await openProject();
    const paper = paperOf(into);
    expect(document.activeElement).toBe(paper);
    alt("f");
    expect(into.querySelector('[role="menu"]:not([hidden])')).not.toBeNull();
    expect(paper.contains(document.activeElement)).toBe(false);
    press("Escape");
    expect(into.querySelector('.drop-menu:not([hidden]):not(.autocomplete__list)')).toBeNull();
    expect(document.activeElement).toBe(paper);
  });

  it("Ctrl+K over Notes gives them back to the note", async () => {
    const into = await openProject();
    alt("2");
    await vi.waitFor(() => expect(document.activeElement).toBe(noteOf(into)));
    ctrl("k");
    const glance = document.querySelector<HTMLDialogElement>("dialog.shortcuts[open]")!;
    expect(glance).not.toBeNull();
    expect(glance.contains(document.activeElement)).toBe(true);
    ctrl("k");
    expect(document.querySelector("dialog.shortcuts[open]")).toBeNull();
    expect(document.activeElement).toBe(noteOf(into));
  });

  it("Ctrl+K over Plan gives them back to the board", async () => {
    const into = await openProject();
    alt("3");
    await vi.waitFor(() => expect(document.activeElement).toBe(boardOf(into)));
    ctrl("k");
    const glance = document.querySelector<HTMLDialogElement>("dialog.shortcuts[open]")!;
    glance.querySelector<HTMLButtonElement>(".dialog-action:last-child")!.click();
    expect(document.querySelector("dialog.shortcuts[open]")).toBeNull();
    expect(document.activeElement).toBe(boardOf(into));
  });
});
