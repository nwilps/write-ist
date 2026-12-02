/**
 * What the Editor puts in the toolbox for every workspace to read (ADR-0046,
 * PR 2, steps 5 and 6): the name lists (`toolbox.names`) and the *Jump to*
 * list (`toolbox.jumpTo`). Sketch, the test-only workspace, reads both through
 * its own toolbox while the Editor fills them; and `names.open` writes the
 * names file in the format it always had.
 *
 * Real files in a temporary folder, an invented script. No corpus.
 */
// @vitest-environment jsdom
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mountShell, type MountedShell } from "../../app/src/shell/shell.ts";
import type { Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { SCREENPLAY_NAME_KINDS } from "../../src/project/names-file.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { sketchWorkspace } from "../support/sketch-workspace.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");

const SCRIPT = "INT. KITCHEN - DAY\n\nEDWARD\nHello.\n\nEXT. HARBOUR - NIGHT\n\nSANDRA\nGoodbye.\n";

let temporary: { path: string; remove: () => void };
let opened: Project;
let shell: MountedShell | undefined;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
});
beforeEach(async () => {
  temporary = temporaryDirectory();
  opened = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-shared" }, join(temporary.path, "write-ist"), {
    title: "Shared",
    type: "Feature",
  });
  writeFileSync(join(opened.path, "manuscript.fountain"), SCRIPT);
});
afterEach(async () => {
  await shell?.unmount();
  shell = undefined;
  document.body.replaceChildren();
  temporary.remove();
});

async function withSketch(chosen?: string) {
  const into = document.body.appendChild(document.createElement("div"));
  const quiet = (): (() => void) => () => {};
  const sketch = sketchWorkspace();
  shell = mountShell(into, {
    project: opened,
    filesystem: nodeFilesystem,
    workspaces: [...WORKSPACES, sketch.manifest],
    shown: undefined,
    onClose: () => {},
    onHome: () => {},
    whenSwitchedAway: quiet,
    whenSwitchedBack: quiet,
    ledger: () => undefined,
    spellEngine: fakeEngine(),
    chooseCopyLocation: async () => chosen,
    choosePdfLocation: async () => undefined,
    openSettings: () => {},
    askToEditDetails: () => {},
  });
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "4", altKey: true, bubbles: true, cancelable: true }));
  await sketch.probe.ready;
  return sketch.probe.toolbox!;
}

describe("writing to a place the writer has just chosen (toolbox.writeChosen)", () => {
  it("writes once to the place the writer chose, and refuses any other", async () => {
    const out = join(temporary.path, "copy.fountain");
    const toolbox = await withSketch(out);
    await expect(toolbox.writeChosen(out, new TextEncoder().encode("x"))).rejects.toThrow(/nothing was written/);
    expect(await toolbox.chooseCopyLocation("copy.fountain")).toBe(out);
    await toolbox.writeChosen(out, new TextEncoder().encode("A copy.\n"));
    expect(readFileSync(out, "utf8")).toBe("A copy.\n");
    await expect(toolbox.writeChosen(out, new TextEncoder().encode("again"))).rejects.toThrow();
    await expect(toolbox.writeChosen(join(opened.path, "manuscript.fountain"), new TextEncoder().encode("over"))).rejects.toThrow();
    expect(readFileSync(join(opened.path, "manuscript.fountain"), "utf8")).toBe(SCRIPT);
  });
});

describe("the Editor's lists, read by another workspace through its toolbox", () => {
  it("reads the character and location lists the Editor keeps", async () => {
    const toolbox = await withSketch();
    expect(toolbox.names.lists()?.list("character")).toEqual(["EDWARD", "SANDRA"]);
    expect(toolbox.names.lists()?.list("location")).toEqual(["HARBOUR", "KITCHEN"]);
    expect(toolbox.names.lists()?.startingWith("character", "ed")).toEqual(["EDWARD"]);
  });

  it("reads the Jump to list the Editor fills: each scene's text and where it starts, in order", async () => {
    const toolbox = await withSketch();
    const ranges = toolbox.jumpTo.list();
    expect(ranges.map((range) => range.text)).toEqual(["INT. KITCHEN - DAY", "EXT. HARBOUR - NIGHT"]);
    expect(ranges[0]!.start).toBeLessThan(ranges[1]!.start);
    expect(ranges.every((range) => range.end - range.start === range.text.length)).toBe(true);
  });

  it("has neither once the project is closed", async () => {
    const toolbox = await withSketch();
    await shell!.unmount();
    shell = undefined;
    expect(toolbox.names.lists()).toBeUndefined();
    expect(toolbox.jumpTo.list()).toEqual([]);
  });

  it("writes the names file through names.open in the format it always had, and reads it back", async () => {
    const toolbox = await withSketch();
    const file = toolbox.names.open(SCREENPLAY_NAME_KINDS);
    await file.write({ character: ["edward"], location: [], removed: { character: [], location: ["Kitchen"] } });
    expect(readFileSync(join(opened.path, "names.txt"), "utf8")).toBe("characters\n  EDWARD\nremoved locations\n  KITCHEN\n");
    expect(await file.read()).toEqual({ character: ["EDWARD"], location: [], removed: { character: [], location: ["KITCHEN"] } });
    // Another project's place is refused.
    await expect(file.write({ character: [], location: [] }, { ...opened, marker: { ...opened.marker, projectId: "else" } })).rejects.toThrow();
  });
});
