/**
 * Ctrl+A, never the whole window (Noah, pre-MVP polish, 2026-12-03). With the
 * keys off any text, the webview's Ctrl+A selected everything in the window —
 * the bar, the pills, the menus' words — on a locked draft as on an open one.
 * Now: the manuscript on the paper in the Editor (a locked draft's included),
 * the open note in Notes, nothing in Plan, Home or a dialog; and every field,
 * box and editable text keeps the webview's own Ctrl+A.
 *
 * The real shell and the real workspaces, over an invented project.
 */
// @vitest-environment jsdom
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { answerSelectAll, hearSelectAll, selectAllWith, takesText } from "../../app/src/shell/select-all.ts";
import { mountShell, type MountedShell } from "../../app/src/shell/shell.ts";
import { CAPTURES_KEYS } from "../../app/src/screens/shortcuts.ts";
import type { Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { MANUSCRIPT_FILE } from "../../src/project/bundle.ts";
import { DRAFTS_INDEX } from "../../src/project/drafts.ts";
import { openWorkspacePlaces } from "../../src/project/workspace-places.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

// Every view made, so a test can read the one whose words are on screen.
const made = vi.hoisted(() => ({ views: [] as unknown[] }));
vi.mock("prosemirror-view", async (actual) => {
  const real = await actual<typeof import("prosemirror-view")>();
  class Kept extends real.EditorView {
    constructor(...args: ConstructorParameters<typeof real.EditorView>) {
      super(...args);
      // jsdom lays nothing out.
      this.coordsAtPos = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
      made.views.push(this);
    }
  }
  return { ...real, EditorView: Kept };
});
vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

/** An invented scene: a heading, an action and a line of speech, 14 words. */
const SCENE = "INT. FERRY - NIGHT\n\nThe deck rolls under MAYA.\n\nMAYA\nHold on, it turns soon.\n";
const SCENE_WORDS = 4 + 5 + 1 + 5;

let temporary: { path: string; remove: () => void };
let project: Project;
let shell: MountedShell | undefined;

beforeEach(async () => {
  made.views.length = 0;
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-ferry" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
  writeFileSync(join(project.path, MANUSCRIPT_FILE), SCENE);
  mkdirSync(join(project.path, "notes"));
  writeFileSync(join(project.path, "notes", "Ideas.md"), "A boat made of paper.\n");
  writeFileSync(join(project.path, "notes", "People.md"), "Maya, the pilot.\nSam, who waits.\n");
  writeFileSync(join(project.path, "notes", "Places.md"), "The harbour at dawn.\n");
});
afterEach(async () => {
  await shell?.unmount();
  shell = undefined;
  document.body.replaceChildren();
  window.getSelection()?.removeAllRanges();
  temporary.remove();
});

async function openProject(): Promise<HTMLElement> {
  const into = document.createElement("div");
  document.body.append(into);
  const quiet = (): (() => void) => () => {};
  shell = mountShell(into, {
    project,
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
  await vi.waitFor(() => expect(into.querySelector('[data-workspace="editor"] .ProseMirror')).not.toBeNull());
  return into;
}

/** Ctrl+A, pressed wherever the keys are (`on`), or on the body: answers whether the webview may still do its own. */
const ctrlA = (on: Element = document.activeElement ?? document.body, extra: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true, ...extra });
  on.dispatchEvent(event);
  return event;
};
const alt = (key: string): void =>
  void window.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true, cancelable: true }));

const viewOf = (dom: Element | null): EditorView => {
  const found = made.views.find((each) => (each as EditorView).dom === dom) as EditorView | undefined;
  if (found === undefined) throw new Error("no view for that text");
  return found;
};
const paper = (into: HTMLElement): EditorView => viewOf(into.querySelector('[data-workspace="editor"] .ProseMirror'));
const note = (into: HTMLElement): EditorView => viewOf(into.querySelector('[data-workspace="notes"] .ProseMirror:not([hidden])'));
const selected = (view: EditorView): string => view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, "\n");
const counts = (into: HTMLElement): HTMLElement => into.querySelector<HTMLElement>(".pills--right .pill--counts")!;
/** Somewhere in the window's chrome that takes no text: the project's name pill. */
const chrome = (into: HTMLElement): HTMLElement => into.querySelector<HTMLElement>(".pills--left .pill--project")!;

describe("Ctrl+A in the Editor, the keys off the paper", () => {
  it("selects the manuscript's words, and only them, on an open draft, and the counts pill says them in the total's place", async () => {
    const into = await openProject();
    const view = paper(into);
    await vi.waitFor(() => expect(counts(into).hidden).toBe(false));
    expect(counts(into).textContent).toMatch(new RegExp(`w\\. ${SCENE_WORDS}$`));
    chrome(into).focus();
    const pressed = ctrlA();
    // The window's own select-all is refused…
    expect(pressed.defaultPrevented).toBe(true);
    // …and the manuscript's words are selected, the keys back on the paper.
    expect(selected(view)).toBe("INT. FERRY - NIGHT\nThe deck rolls under MAYA.\nMAYA\nHold on, it turns soon.");
    expect(document.activeElement).toBe(view.dom);
    // The selection's words, which are all of them here, in the total's place, said to be the selection's.
    expect(counts(into).textContent).toMatch(new RegExp(`w\\. ${SCENE_WORDS}$`));
    expect(counts(into).title).toBe("Words in selection");
    expect(counts(into).dataset["holds"]).toMatch(new RegExp(`w\\. ${SCENE_WORDS}$`));
    // Nothing was written.
    expect(view.state.doc.textContent).toBe("INT. FERRY - NIGHTThe deck rolls under MAYA.MAYAHold on, it turns soon.");
  });

  it("selects from the body too, where the keys are after a click on empty chrome", async () => {
    const into = await openProject();
    const view = paper(into);
    view.dom.blur();
    expect(ctrlA(document.body).defaultPrevented).toBe(true);
    expect(selected(view)).toContain("Hold on, it turns soon.");
    expect(selected(view)).toContain("INT. FERRY - NIGHT");
  });

  it("selects a locked draft's words too, and writes nothing", async () => {
    mkdirSync(join(project.path, "drafts"));
    writeFileSync(join(project.path, "drafts", "1.fountain"), "EXT. DOCK - DAWN\n\nGulls over the water.\n");
    writeFileSync(join(project.path, DRAFTS_INDEX), ["# Drafts", "", "Writing in: manuscript.fountain", "", "## 1", "", "Locked: 2026-11-20", ""].join("\n"));
    const into = await openProject();
    const open = paper(into);
    // Draft 1 on the paper, from the Draft Tree, as the writer reads it.
    into.querySelector<HTMLButtonElement>(".pills--left .pill--draft")!.click();
    await vi.waitFor(() => expect(document.querySelector("dialog[open] .draft-tree__node")).not.toBeNull());
    document.querySelector<HTMLButtonElement>('dialog[open] .draft-tree__node[aria-label="Draft 1, locked"]')!.click();
    await vi.waitFor(() => expect(paper(into)).not.toBe(open));
    await vi.waitFor(() => expect(into.querySelector(".pills--left .pill--draft")!.getAttribute("data-draft")).toBe("locked"));
    const locked = paper(into);
    expect(locked.dom.getAttribute("aria-readonly")).toBe("true");
    chrome(into).focus();
    expect(ctrlA().defaultPrevented).toBe(true);
    expect(selected(locked)).toBe("EXT. DOCK - DAWN\nGulls over the water.");
    expect(counts(into).textContent).toMatch(/w\. 8$/);
    expect(counts(into).title).toBe("Words in selection");
    expect(locked.state.doc.textContent).toBe("EXT. DOCK - DAWNGulls over the water.");
  });

  it("leaves Ctrl+A on the paper to the webview, exactly as before", async () => {
    const into = await openProject();
    const view = paper(into);
    view.focus();
    const pressed = ctrlA(view.dom);
    expect(pressed.defaultPrevented).toBe(false);
  });
});

describe("Ctrl+A in Notes, the keys off the note", () => {
  it("selects only the open note's words, with several notes open, and the count says them", async () => {
    const into = await openProject();
    alt("2");
    await vi.waitFor(() => expect(into.querySelector('[data-workspace="notes"] .ProseMirror')).not.toBeNull());
    // Open all three, People last, so it is the one in front.
    const folder = into.querySelector<HTMLButtonElement>(".notes-bar__folder")!;
    for (const name of ["Ideas", "Places", "People"]) {
      folder.click();
      const row = await vi.waitFor(() => {
        const found = [...document.querySelectorAll<HTMLElement>("[role='menuitem'], [role='option']")].find((each) => each.textContent?.includes(name));
        expect(found).toBeDefined();
        return found!;
      });
      row.click();
      await vi.waitFor(() => expect(into.querySelector('.notes-tab[aria-selected="true"]')?.textContent).toContain(name));
    }
    expect(into.querySelectorAll(".notes-tab").length).toBe(3);
    const front = note(into);
    into.querySelector<HTMLElement>(".notes-bar__folder")!.focus();
    expect(ctrlA().defaultPrevented).toBe(true);
    expect(selected(front).trim()).toBe("Maya, the pilot.\nSam, who waits.");
    expect(document.activeElement).toBe(front.dom);
    expect(counts(into).textContent).toBe("w. 6");
    expect(counts(into).title).toBe("Words in selection");
    // Only the note in front: the paper behind keeps its caret.
    expect(paper(into).state.selection.empty).toBe(true);
  });

  it("leaves Ctrl+A in the note to the note, which selects its own words as it always did", async () => {
    const into = await openProject();
    alt("2");
    await vi.waitFor(() => expect(into.querySelector('[data-workspace="notes"] .ProseMirror')).not.toBeNull());
    const front = note(into);
    front.focus();
    const answered = vi.fn();
    const stop = selectAllWith(answered);
    try {
      ctrlA(front.dom);
      // Not this code's: the note's own keys took it.
      expect(answered).not.toHaveBeenCalled();
      expect(selected(front).trim()).toBe("A boat made of paper.");
    } finally {
      stop();
    }
  });
});

describe("Ctrl+A in Plan", () => {
  it("does nothing: the window's select-all is refused, and no text anywhere is selected", async () => {
    const into = await openProject();
    alt("3");
    await vi.waitFor(() => expect(into.querySelector('[data-workspace="plan"] .plan__board')).not.toBeNull());
    const board = into.querySelector<HTMLElement>('[data-workspace="plan"] .plan__board')!;
    board.focus();
    expect(ctrlA().defaultPrevented).toBe(true);
    expect(paper(into).state.selection.empty).toBe(true);
    expect(document.activeElement).toBe(board);
  });
});

describe("Ctrl+A where text is typed", () => {
  it("is the webview's own in a field, a box and anything editable, in a dialog or not", async () => {
    const into = await openProject();
    const field = document.createElement("input");
    const search = Object.assign(document.createElement("input"), { type: "search" });
    const box = document.createElement("textarea");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const dialog = document.createElement("dialog");
    const inDialog = document.createElement("input");
    dialog.append(inDialog);
    into.append(field, search, box, editable, dialog);
    dialog.showModal();
    for (const target of [field, search, box, editable, inDialog]) {
      expect(takesText(target), target.outerHTML).toBe(true);
      expect(ctrlA(target).defaultPrevented, target.outerHTML).toBe(false);
    }
    expect(paper(into).state.selection.empty).toBe(true);
  });

  it("is refused, and selects nothing, under a dialog whose keys are not in a field", async () => {
    const into = await openProject();
    const dialog = document.createElement("dialog");
    const button = Object.assign(document.createElement("button"), { textContent: "Cancel" });
    const check = Object.assign(document.createElement("input"), { type: "checkbox" });
    dialog.append(button, check);
    into.append(dialog);
    dialog.showModal();
    for (const target of [button, check]) {
      expect(takesText(target)).toBe(false);
      expect(ctrlA(target).defaultPrevented).toBe(true);
    }
    expect(paper(into).state.selection.empty).toBe(true);
  });

  it("is a key Settings is recording, not a select-all", async () => {
    const into = await openProject();
    const listening = document.createElement("button");
    listening.setAttribute(CAPTURES_KEYS, "");
    into.append(listening);
    expect(ctrlA(listening).defaultPrevented).toBe(false);
    expect(paper(into).state.selection.empty).toBe(true);
  });

  it("is nothing while a word is being composed, and a held Ctrl+A selects once", async () => {
    const into = await openProject();
    chrome(into).focus();
    expect(ctrlA(chrome(into), { isComposing: true }).defaultPrevented).toBe(false);
    expect(paper(into).state.selection.empty).toBe(true);
    chrome(into).focus();
    // A repeat is refused, and selects nothing more.
    expect(ctrlA(chrome(into), { repeat: true }).defaultPrevented).toBe(true);
    expect(paper(into).state.selection.empty).toBe(true);
  });
});

describe("Ctrl+A where no workspace is on screen (Home)", () => {
  it("is refused, quietly, so the whole window is never selected", () => {
    hearSelectAll();
    const row = Object.assign(document.createElement("button"), { textContent: "New Project" });
    document.body.append(row);
    row.focus();
    expect(ctrlA(row).defaultPrevented).toBe(true);
  });

  it("asks the latest that selects, and none once it has stopped", () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = selectAllWith(first);
    const stopSecond = selectAllWith(second);
    const press = (): KeyboardEvent => new KeyboardEvent("keydown", { key: "a", ctrlKey: true, cancelable: true });
    answerSelectAll(press());
    expect(second).toHaveBeenCalledOnce();
    stopSecond();
    answerSelectAll(press());
    expect(first).toHaveBeenCalledOnce();
    stopFirst();
    expect(answerSelectAll(press())).toBe(true);
    expect(first).toHaveBeenCalledOnce();
    // Not Ctrl+A: not answered.
    expect(answerSelectAll(new KeyboardEvent("keydown", { key: "b", ctrlKey: true, cancelable: true }))).toBe(false);
  });
});

/**
 * The count follows the selection the writer can see (Noah, 2026-12-03). A
 * click away from the paper or the note — on the desk, on chrome, into a
 * dialog, to another workspace — takes the highlight off the words, but the
 * editor still held the range, and the pill went on saying its words until
 * the caret came back. Now the selection's words show only while the keys are
 * in its text; the total comes back the moment they leave. The window losing
 * focus (alt-tab) is not leaving: the keys and the highlight are still there.
 */
describe("the selection count, when the selection is no longer shown", () => {
  /** Words selected in a text, with the keys in it, as a drag would leave them. */
  const selectIn = (view: EditorView, from: number, to: number): void => {
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
  };
  /** A click on the empty desk: the keys leave the text for the body. */
  const clickDesk = (view: EditorView): void => {
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    view.dom.blur();
  };
  /** The window put behind another (alt-tab): the text keeps the keys, and hears blur. */
  const windowAway = (view: EditorView): void => {
    view.dom.dispatchEvent(new FocusEvent("blur"));
    window.dispatchEvent(new FocusEvent("blur"));
  };
  const total = (into: HTMLElement, words: number): void => {
    expect(counts(into).textContent).toMatch(new RegExp(`w\\. ${words}$`));
    expect(counts(into).hasAttribute("title")).toBe(false);
  };
  const ofSelection = (into: HTMLElement, words: number): void => {
    expect(counts(into).textContent).toMatch(new RegExp(`w\\. ${words}$`));
    expect(counts(into).title).toBe("Words in selection");
  };
  /** "The deck rolls" on the paper: 3 words. */
  const threeWords = (view: EditorView): [number, number] => {
    let at = 0;
    view.state.doc.descendants((node, pos) => {
      if (at === 0 && node.isText && node.text!.startsWith("The deck")) at = pos;
    });
    return [at, at + "The deck rolls".length];
  };

  describe("in the Editor", () => {
    it("says the total again after a click outside the paper, and the selection's words when the keys come back", async () => {
      const into = await openProject();
      const view = paper(into);
      await vi.waitFor(() => expect(counts(into).hidden).toBe(false));
      selectIn(view, ...threeWords(view));
      ofSelection(into, 3);
      clickDesk(view);
      total(into, SCENE_WORDS);
      // The editor still holds the range; the count follows what is shown.
      expect(view.state.selection.empty).toBe(false);
      view.focus();
      ofSelection(into, 3);
    });

    it("says the total when the keys go to chrome (the name pill)", async () => {
      const into = await openProject();
      const view = paper(into);
      selectIn(view, ...threeWords(view));
      ofSelection(into, 3);
      chrome(into).focus();
      total(into, SCENE_WORDS);
    });

    it("says the total on a plain blur", async () => {
      const into = await openProject();
      const view = paper(into);
      selectIn(view, ...threeWords(view));
      view.dom.blur();
      total(into, SCENE_WORDS);
    });

    it("says the total while a dialog has the keys, and the selection's words when Escape puts it away", async () => {
      const into = await openProject();
      const view = paper(into);
      selectIn(view, ...threeWords(view));
      // The Goals dialog, from the Goal… the counts pill.
      counts(into).click();
      const dialog = await vi.waitFor(() => {
        const open = document.querySelector<HTMLDialogElement>("dialog[open]");
        expect(open).not.toBeNull();
        return open!;
      });
      expect(dialog.contains(document.activeElement)).toBe(true);
      total(into, SCENE_WORDS);
      // Esc, as the webview does it: cancel, then close; the keys go back to the paper.
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      dialog.close();
      await vi.waitFor(() => expect(document.activeElement).toBe(view.dom));
      ofSelection(into, 3);
    });

    it("says the total while another workspace is on screen, and the selection's words when the paper is back", async () => {
      const into = await openProject();
      const view = paper(into);
      selectIn(view, ...threeWords(view));
      alt("2");
      await vi.waitFor(() => expect(into.querySelector('[data-workspace="notes"] .ProseMirror')).not.toBeNull());
      alt("1");
      await vi.waitFor(() => expect(document.activeElement).toBe(view.dom));
      // The paper takes the keys back with its selection drawn again: so is its count.
      ofSelection(into, 3);
      clickDesk(view);
      total(into, SCENE_WORDS);
    });

    it("keeps the selection's words while the window is behind another, where the keys and the highlight stay", async () => {
      const into = await openProject();
      const view = paper(into);
      selectIn(view, ...threeWords(view));
      windowAway(view);
      ofSelection(into, 3);
      window.dispatchEvent(new FocusEvent("focus"));
      view.dom.dispatchEvent(new FocusEvent("focus"));
      ofSelection(into, 3);
    });

    it("lets go of a Ctrl+A selection's count with a click away, as of any other", async () => {
      const into = await openProject();
      const view = paper(into);
      chrome(into).focus();
      ctrlA();
      ofSelection(into, SCENE_WORDS);
      expect(counts(into).dataset["holds"]).toBeDefined();
      chrome(into).focus();
      total(into, SCENE_WORDS);
      expect(view.state.selection.empty).toBe(false);
    });

    it("counts nothing more while typing: the keys in the paper and a caret, the count is the total's", async () => {
      const into = await openProject();
      const view = paper(into);
      view.focus();
      view.dispatch(view.state.tr.insertText("Rain. ", threeWords(view)[0]));
      total(into, SCENE_WORDS + 1);
    });
  });

  describe("in Notes", () => {
    const openNotes = async (into: HTMLElement): Promise<EditorView> => {
      alt("2");
      await vi.waitFor(() => expect(into.querySelector('[data-workspace="notes"] .ProseMirror:not([hidden])')).not.toBeNull());
      return note(into);
    };
    /** "A boat made": 3 words of Ideas. */
    const inNote = (view: EditorView): void => selectIn(view, 1, 1 + "A boat made".length);

    it("says the total again after a click outside the note, and the selection's words when the keys come back", async () => {
      const into = await openProject();
      const view = await openNotes(into);
      inNote(view);
      expect(counts(into).textContent).toBe("w. 3");
      expect(counts(into).title).toBe("Words in selection");
      clickDesk(view);
      expect(counts(into).textContent).toBe("w. 5");
      expect(counts(into).hasAttribute("title")).toBe(false);
      view.focus();
      expect(counts(into).textContent).toBe("w. 3");
    });

    it("says the total when the keys go to chrome, or on a plain blur", async () => {
      const into = await openProject();
      const view = await openNotes(into);
      inNote(view);
      into.querySelector<HTMLElement>(".notes-bar__folder")!.focus();
      expect(counts(into).textContent).toBe("w. 5");
      inNote(view);
      expect(counts(into).textContent).toBe("w. 3");
      view.dom.blur();
      expect(counts(into).textContent).toBe("w. 5");
    });

    it("says the total while a dialog has the keys, and the selection's words when Escape puts it away", async () => {
      const into = await openProject();
      const view = await openNotes(into);
      inNote(view);
      // Any dialog over the note: one with a button that takes the keys.
      const dialog = document.createElement("dialog");
      const cancel = Object.assign(document.createElement("button"), { textContent: "Cancel" });
      dialog.append(cancel);
      into.append(dialog);
      dialog.showModal();
      cancel.focus();
      expect(counts(into).textContent).toBe("w. 5");
      cancel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      dialog.close();
      view.focus();
      expect(counts(into).textContent).toBe("w. 3");
    });

    it("says the total while another workspace is on screen, and the selection's words when the note is back", async () => {
      const into = await openProject();
      const view = await openNotes(into);
      inNote(view);
      alt("1");
      await vi.waitFor(() => expect(document.activeElement).toBe(paper(into).dom));
      alt("2");
      await vi.waitFor(() => expect(document.activeElement).toBe(view.dom));
      expect(counts(into).textContent).toBe("w. 3");
      chrome(into).focus();
      expect(counts(into).textContent).toBe("w. 5");
    });

    it("keeps the selection's words while the window is behind another", async () => {
      const into = await openProject();
      const view = await openNotes(into);
      inNote(view);
      windowAway(view);
      expect(counts(into).textContent).toBe("w. 3");
    });

    it("lets go of a Ctrl+A selection's count with a click away", async () => {
      const into = await openProject();
      const view = await openNotes(into);
      into.querySelector<HTMLElement>(".notes-bar__folder")!.focus();
      ctrlA();
      expect(counts(into).textContent).toBe("w. 5");
      expect(counts(into).title).toBe("Words in selection");
      clickDesk(view);
      expect(counts(into).textContent).toBe("w. 5");
      expect(counts(into).hasAttribute("title")).toBe(false);
    });
  });
});
