/**
 * View ▸ Comments (Ctrl+/; 2026-12-05): every comment's card and line
 * hidden or shown at once, the tints left on the paper to say where the
 * comments are (Noah's retest, the same day). **Only what is drawn**: the script, the file saved
 * and the words counted are the same with them hidden as shown, and Add
 * Comment is refused, quietly, while they are hidden, where its card could not
 * be seen (the conservative choice). Kept with the project's place, as the
 * hidden panels are. An invented script with two comments, one across two
 * elements.
 */
// @vitest-environment jsdom
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorView } from "prosemirror-view";
import { importProject } from "../../src/project/import.ts";
import { openProject } from "../../src/project/open.ts";
import type { WorkspacePlace } from "../../src/project/workspace-places.ts";
import type { MountedWorkspace, Toolbox } from "../../app/src/shell/workspace.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { waitOnDisk } from "../support/on-disk.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { mountOnToolbox } from "../support/toolbox.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { HIDDEN_COMMENTS_KEY } from "../../app/src/workspaces/editor/panel-toggles.ts";

const paper = vi.hoisted(() => ({ view: undefined as unknown }));
vi.mock("prosemirror-view", async (actual) => {
  const real = await actual<typeof import("prosemirror-view")>();
  class Kept extends real.EditorView {
    constructor(...args: ConstructorParameters<typeof real.EditorView>) {
      super(...args);
      paper.view = this;
    }
  }
  return { ...real, EditorView: Kept };
});
vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { editorWorkspace } = await import("../../app/src/workspaces/editor/editor.ts");
const { commandById, useKeyBindings } = await import("../../app/src/workspaces/editor/commands.ts");

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");

// An invented script: a comment on an action line, and one across a cue and its speech.
const SCRIPT = [
  "INT. BOATHOUSE - NIGHT",
  "",
  "[[c:k1 Too quiet?]]Rain on the tin roof.[[/c:k1]] A lantern swings.",
  "",
  "[[c:k2 Cut this exchange]]WREN",
  "Bail faster.[[/c:k2]]",
  "",
  "OTTO",
  "I am bailing.",
  "",
].join("\n");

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

async function opening(left?: WorkspacePlace, drawn = 2) {
  const into = document.createElement("div");
  document.body.append(into);
  const source = join(temporary.path, "Boathouse.fountain");
  writeFileSync(source, SCRIPT);
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "5b1e0a77-0000-4000-8000-0123456789ab" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  const opened = await openProject(nodeFilesystem, imported.project, screenplaySurface);
  const counts: string[] = [];
  const kept: WorkspacePlace[] = [];
  const memory: Toolbox["memory"] = {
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
  mounted = mountOnToolbox(
    editorWorkspace,
    into,
    { project: opened.project, filesystem: nodeFilesystem, pills: { setStatus: (text) => counts.push(text) } },
    { memory },
  );
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  await vi.waitFor(() => expect(into.querySelectorAll(".comment-card")).toHaveLength(drawn));
  const file = join(opened.project.path, "manuscript.fountain");
  return { into, counts, kept, file, view: () => paper.view as EditorView };
}

const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};
const layer = (into: HTMLElement): HTMLElement => into.querySelector<HTMLElement>(".comments")!;
const desk = (into: HTMLElement): HTMLElement => into.querySelector<HTMLElement>(".desk")!;

describe("View ▸ Comments", () => {
  it("is a View row, ticked while they show, on Ctrl+/, the writer's to rebind", () => {
    const command = commandById("comments")!;
    expect([command.label, command.menu?.name, command.keys, command.chord]).toEqual(["Comments", "View", "window", { key: "/", mod: true }]);
    expect(command.checked!({ commentsShown: () => false } as never)).toBe(false);
    expect(command.checked!({} as never)).toBe(true);
  });

  it("hides every card and line at once, and shows them again, without a transaction", async () => {
    const { into, view } = await opening();
    const before = view().state;
    expect(press("/", { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(layer(into).hidden).toBe(true);
    expect(desk(into).classList.contains("desk--comments-hidden")).toBe(true);
    // The tints stay on the paper, where the comments are: both comments' words, still marked.
    const tinted = [...into.querySelectorAll(".manuscript .comment-highlight")];
    expect(tinted.length).toBeGreaterThanOrEqual(2);
    expect(new Set(tinted.map((span) => span.textContent)).size).toBeGreaterThan(1);
    // The script was not touched: the very same state, the comments in it.
    expect(view().state).toBe(before);
    expect(view().state.doc.attrs["comments"]).toHaveLength(2);
    press("/", { ctrlKey: true });
    expect(layer(into).hidden).toBe(false);
    expect(desk(into).classList.contains("desk--comments-hidden")).toBe(false);
    await vi.waitFor(() => expect(into.querySelectorAll(".comment-card")).toHaveLength(2));
  });

  it("saves the same bytes with them hidden as shown", async () => {
    const { view, file } = await opening();
    const original = readFileSync(file);
    // Shown: a word typed at the end of the last speech, and saved.
    const typeAndSave = async (text: string): Promise<Buffer> => {
      const end = view().state.doc.content.size - 1;
      view().dispatch(view().state.tr.insertText(text, end));
      press("s", { ctrlKey: true });
      let saved = readFileSync(file);
      await waitOnDisk(() => {
        saved = readFileSync(file);
        expect(saved.toString("utf8")).toContain(text);
      });
      return saved;
    };
    const shown = await typeAndSave(" Now.");
    press("/", { ctrlKey: true });
    // Hidden: taken back out, and saved — the file is the one the writer started with, byte for byte.
    const end = view().state.doc.content.size - 1;
    view().dispatch(view().state.tr.delete(end - " Now.".length, end));
    press("s", { ctrlKey: true });
    await waitOnDisk(() => expect(readFileSync(file).equals(original)).toBe(true));
    // And the comments are in it, as written.
    expect(readFileSync(file, "utf8")).toContain("[[c:k1 Too quiet?]]Rain on the tin roof.[[/c:k1]]");
    expect(shown.toString("utf8").replace(" Now.", "")).toBe(original.toString("utf8"));
  });

  it("counts the words as it did: a comment's remark is never counted, hidden or shown", async () => {
    const { counts, view } = await opening();
    await vi.waitFor(() => expect(counts.length).toBeGreaterThan(0));
    const shown = counts.at(-1)!;
    // "Too quiet?" and "Cut this exchange" are not in it.
    expect(shown).toMatch(/w\. 19$/);
    press("/", { ctrlKey: true });
    view().dispatch(view().state.tr.setSelection(view().state.selection));
    expect(counts.at(-1)).toBe(shown);
  });

  it("refuses Add Comment quietly while they are hidden, and offers it again once they show", async () => {
    const { into, view } = await opening();
    press("/", { ctrlKey: true });
    const action = view().state.doc.child(1);
    expect(action.textContent).toContain("A lantern swings.");
    press("m", { ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(view().state.doc.attrs["comments"]).toHaveLength(2);
    expect(document.querySelector(".toast, [role='alert']")).toBeNull();
    // Greyed in the menus: not available.
    const add = commandById("add-comment")!;
    expect(add.available!({ view: () => view(), commentsShown: () => false, readOnly: () => false } as never, 30)).toBe(false);
    press("/", { ctrlKey: true });
    press("m", { ctrlKey: true });
    await vi.waitFor(() => expect(into.querySelectorAll(".comment-card").length).toBe(3));
  });

  it("is kept with the project's place while they are hidden, and nothing is kept for it while they show", async () => {
    const first = await opening();
    press("/", { ctrlKey: true });
    expect(first.kept.at(-1)?.[HIDDEN_COMMENTS_KEY]).toBe("yes");
    press("/", { ctrlKey: true });
    expect(first.kept.at(-1)?.[HIDDEN_COMMENTS_KEY]).toBeUndefined();
  });

  it("opens with them hidden where the writer left them so in this project", async () => {
    const { into } = await opening({ paper: "manuscript.fountain", [HIDDEN_COMMENTS_KEY]: "yes" }, 0);
    await vi.waitFor(() => expect(layer(into).hidden).toBe(true));
    expect(desk(into).classList.contains("desk--comments-hidden")).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Nothing measured or drawn for them while hidden.
    expect(into.querySelectorAll(".comment-card")).toHaveLength(0);
    press("/", { ctrlKey: true });
    await vi.waitFor(() => expect(into.querySelectorAll(".comment-card")).toHaveLength(2));
  });

  it("is the stylesheet's: the cards' layer and its lines are not drawn, and the tints are", () => {
    const sheet = readFileSync(join(style, "comments.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(sheet).toMatch(/\.comments\[hidden\] \{\s*display: none;\s*\}/);
    // Nothing in any stylesheet takes the tint or its underline away while they are hidden.
    for (const file of ["comments.css", "editor.css", "panels.css"]) {
      const rules = readFileSync(join(style, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(rules, file).not.toMatch(/\.desk--comments-hidden[^{]*\{/);
    }
    expect(sheet).toMatch(/\.manuscript \.comment-highlight \{[^}]*background-color:/);
  });
});
