/**
 * Drafts from the Editor (ADR-0002, ADR-0018, amended 2026-11-26): File ▸ Lock
 * this Draft… and File ▸ Draft Tree…, a locked draft read on the paper with its
 * card beside it, Return to live, Branch from here, and moving between open
 * drafts without losing a word.
 *
 * The real shell and Editor, wired as `main.ts` wires them, over an invented
 * screenplay in a temporary folder.
 */
// @vitest-environment jsdom
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChevronLeft, createElement, Lock } from "lucide";
import type { EditorView } from "prosemirror-view";
import { mountShell, type MountedShell } from "../../app/src/shell/shell.ts";
import { MANUSCRIPT_FILE, type Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { DRAFTS_INDEX, parseDraftIndex } from "../../src/project/drafts.ts";
import { shownComments } from "../../src/screenplay/comment-editing.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";

// The paper's view, which the Editor keeps to itself, so a test can type on it.
// A new one is made for each draft put on the paper.
const paper = vi.hoisted(() => ({ view: undefined as unknown }));
vi.mock("prosemirror-view", async (actual) => {
  const real = await actual<typeof import("prosemirror-view")>();
  class Kept extends real.EditorView {
    constructor(...args: ConstructorParameters<typeof real.EditorView>) {
      super(...args);
      // jsdom lays nothing out: the comment cards are drawn level with a line at the top.
      this.coordsAtPos = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
      paper.view = this;
    }
  }
  return { ...real, EditorView: Kept };
});
vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { editorWorkspace } = await import("../../app/src/workspaces/editor/editor.ts");

// jsdom has no modal dialog. Opening one focuses its first control, as the webview's does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
    this.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled)")?.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

/** An invented scene, with one comment on its action. */
const SCENE = "INT. FERRY - NIGHT\n\n[[c:1 too slow]]The deck rolls under MAYA.[[/c:1]]\n\nMAYA\nHold on.\n";

let temporary: { path: string; remove: () => void };
let shell: MountedShell | undefined;
let project: Project;
let reports: string[];

beforeEach(async () => {
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, newProjectId: () => "id-ferry" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
  // A project made before drafts: manuscript.fountain, and nothing about drafts at all.
  writeFileSync(join(project.path, MANUSCRIPT_FILE), SCENE);
  reports = [];
});
afterEach(async () => {
  await shell?.unmount();
  shell = undefined;
  document.body.replaceChildren();
  temporary.remove();
});

const at = (file: string): string => join(project.path, file);
const read = (file: string): string => readFileSync(at(file), "utf8");
const view = (): EditorView => paper.view as EditorView;
const dialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");
const text = (): string => view().state.doc.textContent;
/** Type at the end of the script, in MAYA's speech, where nothing is capitalised. */
const type = (words: string): void => view().dispatch(view().state.tr.insertText(` ${words}`, view().state.doc.content.size - 1));

async function editing(): Promise<HTMLElement> {
  const into = document.createElement("div");
  document.body.append(into);
  const quiet = (): (() => void) => () => {};
  shell = mountShell(into, {
    project,
    filesystem: nodeFilesystem,
    workspaces: [editorWorkspace],
    onClose: () => {},
    onHome: () => {},
    whenSwitchedAway: quiet,
    whenSwitchedBack: quiet,
    ledger: () => undefined,
    places: () => undefined,
    spellEngine: fakeEngine(),
    chooseCopyLocation: async () => undefined,
    openSettings: () => {},
    choosePdfLocation: async () => undefined,
    askToEditDetails: () => {},
    report: (words: string) => reports.push(words),
  } as never);
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  return into;
}

function fileItem(into: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...into.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((item) => item.textContent === label);
}

/** The words on the dialog's action button, without its `>` and key. */
const confirmLabel = (): string =>
  [...dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.children].find((part) => !part.hasAttribute("aria-hidden"))!.textContent!;
const carry = () => dialog()!.querySelector<HTMLButtonElement>("#lock-carry")!;
const carried = (): boolean => carry().getAttribute("aria-checked") === "true";
const kindField = () => dialog()!.querySelector<HTMLButtonElement>("#lock-kind");
const noteBox = () => dialog()!.querySelector<HTMLInputElement>("#lock-note")!;

async function openLock(into: HTMLElement): Promise<void> {
  fileItem(into, "Lock this Draft…")!.click();
  await vi.waitFor(() => expect(dialog()?.getAttribute("aria-label")).toBe("Lock this Draft"));
}

function choose(label: string): void {
  kindField()!.click();
  const option = [...dialog()!.querySelectorAll<HTMLElement>('[role="option"]')].find((each) => each.textContent === label);
  if (option === undefined) throw new Error(`No "${label}" to choose.`);
  option.click();
}

/** Confirm, and wait for the dialog to go: the lock has landed. */
async function confirm(): Promise<void> {
  dialog()!.querySelector("form")!.requestSubmit();
  await vi.waitFor(() => expect(dialog()).toBeNull());
}

async function lockAs(into: HTMLElement, kind: "first" | "Revision" | "New Draft", { note = "", carry: keep }: { note?: string; carry?: boolean } = {}): Promise<void> {
  await openLock(into);
  if (kind !== "first") choose(kind === "Revision" ? (dialog()!.querySelector('[role="option"]')!.textContent!) : [...dialog()!.querySelectorAll('[role="option"]')][1]!.textContent!);
  if (keep !== undefined && carried() !== keep) carry().click();
  noteBox().value = note;
  await confirm();
}

async function openTree(into: HTMLElement): Promise<HTMLDialogElement> {
  fileItem(into, "Draft Tree…")!.click();
  await vi.waitFor(() => expect(dialog()?.getAttribute("aria-label")).toBe("Draft Tree"));
  return dialog()!;
}

const nodes = (): HTMLButtonElement[] => [...dialog()!.querySelectorAll<HTMLButtonElement>(".draft-tree__node")];
/** What a node says, without the You are here beside the one written in. */
const nodeWords = (node: HTMLElement): string => node.querySelector(".draft-tree__name")?.textContent ?? "";
/** Each node as the map draws it: what it says, its mark, and its cell. */
const drawn = (): string[] =>
  nodes().map((node) => {
    const mark = node.querySelector(".draft-tree__dot--live") ? "●" : node.querySelector(".draft-tree__dot") ? "○" : node.querySelector("svg") ? "🔒" : "?";
    return `${mark}${nodeWords(node)}@${node.style.getPropertyValue("--draft-column")},${node.style.getPropertyValue("--draft-row")}`;
  });
/** A node by what it is called aloud: "Draft 2, locked", "Open draft, after Draft 3, writing in it". */
const nodeCalled = (label: string): HTMLButtonElement => {
  const found = nodes().find((node) => node.getAttribute("aria-label") === label);
  if (found === undefined) throw new Error(`No node "${label}" in ${nodes().map((node) => node.getAttribute("aria-label")).join(" | ")}.`);
  return found;
};
const card = () => dialog()!.querySelector<HTMLElement>(".draft-tree__card")!;
const cardWords = (): string[] => (card().hidden ? [] : [...card().children].map((line) => line.textContent!));
/** The card's lines by their class: which step of lightness each is drawn in. */
const cardClasses = (): string[] => [...card().children].map((line) => line.className);
const press = (key: string): void => {
  (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
};
const focusedLabel = (): string | null => (document.activeElement as HTMLElement).getAttribute("aria-label");

/**
 * An invented project's drafts, put on disk before it opens: a trunk of three
 * with a revision (1, 1.1, 2, 3 and the open draft), and two branches from 2 —
 * 2a, locked and open again, and 2b, open before its first lock. Draft 1 and
 * 2a were recorded before drafts.md said anything of comments.
 */
function inventedDrafts(): void {
  mkdirSync(at("drafts"));
  for (const name of ["1", "1.1", "2", "3", "2a"]) writeFileSync(at(`drafts/${name}.fountain`), SCENE);
  writeFileSync(at("manuscript 2a.fountain"), SCENE);
  writeFileSync(at("manuscript 2b.fountain"), SCENE);
  writeFileSync(
    at(DRAFTS_INDEX),
    [
      "# Drafts", "", "Writing in: manuscript.fountain", "",
      "## 1", "", "Locked: 2026-11-20", "", "First pass, for Sam.", "",
      "## 1.1", "", "Locked: 2026-11-21", "Comments: carried", "",
      "## 2", "", "Locked: 2026-11-22", "Comments: not carried", "", "The ferry sinks.", "",
      "## 3", "", "Locked: 2026-11-23", "Comments: carried", "",
      "## 2a", "", "Locked: 2026-11-24", "",
    ].join("\n"),
  );
}

const lockedCard = (into: HTMLElement) => into.querySelector<HTMLElement>(".locked-draft");
const cardButton = (into: HTMLElement, label: string) =>
  [...lockedCard(into)!.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === label)!;

/** Wait until a draft other than `before` is on the paper. */
async function newPaper(before: EditorView): Promise<EditorView> {
  await vi.waitFor(() => expect(paper.view).not.toBe(before));
  await vi.waitFor(() => expect(document.querySelector(".ProseMirror")).toBe(view().dom));
  return view();
}

describe("the File menu", () => {
  it("offers Lock this Draft… and Draft Tree…, and the desk has no draft pill", async () => {
    const into = await editing();
    expect(fileItem(into, "Lock this Draft…")).toBeDefined();
    expect(fileItem(into, "Draft Tree…")).toBeDefined();
    const pills = [...into.querySelectorAll(".pill")].map((pill) => pill.textContent ?? "");
    expect(pills.some((words) => /draft/i.test(words))).toBe(false);
    expect(into.querySelector(".locked-draft")).toBeNull();
  });
});

describe("Lock this Draft…", () => {
  it("first locks as Draft 1, saying so on the button, and asks nothing else", async () => {
    const into = await editing();
    await openLock(into);
    expect(confirmLabel()).toBe("Lock as Draft 1");
    expect(dialog()!.textContent).toContain("as Draft 1.");
    expect(kindField()).toBeNull();
    expect(carried()).toBe(true);
    expect(noteBox().maxLength).toBe(120);
  });

  it("locks the words on screen, saved first, with the note, and the writer goes on in the open draft", async () => {
    const into = await editing();
    type("Rain.");
    await openLock(into);
    noteBox().value = "First pass, for Sam.";
    await confirm();

    const locked = read("drafts/1.fountain");
    expect(locked).toContain("Rain.");
    expect(locked).toContain("[[c:1 too slow]]");
    expect(read(MANUSCRIPT_FILE)).toBe(locked);
    const index = parseDraftIndex(read(DRAFTS_INDEX));
    expect(index.records.get("1")?.note).toBe("First pass, for Sam.");
    expect(index.records.get("1")?.locked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Still the open draft, still written in.
    expect(view().editable).toBe(true);
    type("More.");
    await shell!.unmount();
    shell = undefined;
    expect(read(MANUSCRIPT_FILE)).toContain("More.");
    expect(read("drafts/1.fountain")).not.toContain("More.");
  });

  it("then asks Revision or New Draft, the name on the button following, and Carry comments forward its default", async () => {
    const into = await editing();
    await lockAs(into, "first");
    await openLock(into);
    expect(kindField()!.textContent).toContain("Revision · Draft 1.1");
    expect(confirmLabel()).toBe("Lock as Draft 1.1");
    expect(carried()).toBe(true);

    choose("New Draft · Draft 2");
    expect(confirmLabel()).toBe("Lock as Draft 2");
    expect(dialog()!.textContent).toContain("as Draft 2.");
    expect(carried()).toBe(false);
    // The writer's either way.
    carry().click();
    expect(carried()).toBe(true);

    choose("Revision · Draft 1.1");
    expect(confirmLabel()).toBe("Lock as Draft 1.1");
    expect(carried()).toBe(true);
    carry().click();
    expect(carried()).toBe(false);
  });

  it("after a draft's .99 hides Revision: only New Draft, said by name, with Carry comments forward off", async () => {
    mkdirSync(at("drafts"));
    for (const name of ["1", "1.98"]) writeFileSync(at(`drafts/${name}.fountain`), SCENE);
    const into = await editing();
    await openLock(into);
    // .99 is still a revision to choose.
    expect(kindField()!.textContent).toContain("Revision · Draft 1.99");
    await confirm();
    expect(existsSync(at("drafts/1.99.fountain"))).toBe(true);

    await openLock(into);
    expect(kindField()).toBeNull();
    expect(dialog()!.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(dialog()!.textContent).not.toContain("Revision");
    expect(confirmLabel()).toBe("Lock as Draft 2");
    expect(dialog()!.textContent).toContain("as Draft 2.");
    expect(carried()).toBe(false);
    // Still the writer's to flip.
    carry().click();
    expect(carried()).toBe(true);
    carry().click();
    await confirm();
    expect(existsSync(at("drafts/2.fountain"))).toBe(true);
    expect(parseDraftIndex(read(DRAFTS_INDEX)).records.get("2")?.carried).toBe(false);
    expect(shownComments(view().state)).toHaveLength(0);
  });

  it("on a branch, offers New Draft as the next letter: 2b after 2a, never 2a-2", async () => {
    inventedDrafts();
    // Writing in 2a, with no 2b beside it this time.
    writeFileSync(at(DRAFTS_INDEX), read(DRAFTS_INDEX).replace("Writing in: manuscript.fountain", "Writing in: manuscript 2a.fountain"));
    rmSync(at("manuscript 2b.fountain"));
    const into = await editing();
    await openLock(into);
    expect([...dialog()!.querySelectorAll('[role="option"]')].map((option) => option.textContent)).toEqual([
      "Revision · Draft 2a.1",
      "New Draft · Draft 2b",
    ]);
    choose("New Draft · Draft 2b");
    expect(confirmLabel()).toBe("Lock as Draft 2b");
    await confirm();
    expect(existsSync(at("drafts/2b.fountain"))).toBe(true);
    expect(read(DRAFTS_INDEX)).toMatch(/## 2b\n\nFollows: 2a\nLocked: /);
    await openLock(into);
    expect(kindField()!.textContent).toContain("Revision · Draft 2b.1");
    choose("New Draft · Draft 2c");
    expect(confirmLabel()).toBe("Lock as Draft 2c");
  });

  it("unticked, takes the comments out of the open draft only: the locked copy keeps them", async () => {
    const into = await editing();
    await lockAs(into, "first");
    expect(shownComments(view().state)).toHaveLength(1);
    await lockAs(into, "New Draft", { carry: false });

    expect(read("drafts/2.fountain")).toContain("[[c:1 too slow]]The deck rolls under MAYA.[[/c:1]]");
    expect(shownComments(view().state)).toHaveLength(0);
    expect(text()).toContain("The deck rolls under MAYA.");
    await vi.waitFor(() => expect(read(MANUSCRIPT_FILE)).not.toContain("[[c:"));
    expect(read(MANUSCRIPT_FILE)).toContain("The deck rolls under MAYA.");
  });

  it("records the checkbox in drafts.md: Comments: carried, or Comments: not carried", async () => {
    const into = await editing();
    await lockAs(into, "first");
    await lockAs(into, "Revision", { carry: false });
    await lockAs(into, "New Draft", { carry: true });
    const index = parseDraftIndex(read(DRAFTS_INDEX));
    expect([...index.records].map(([name, record]) => [name, record.carried])).toEqual([["1", true], ["1.1", false], ["2", true]]);
    expect(read(DRAFTS_INDEX)).toContain("## 1.1\n\nLocked: ");
    expect(read(DRAFTS_INDEX)).toMatch(/## 1\.1\n\nLocked: \d{4}-\d{2}-\d{2}\nComments: not carried\n/);
  });

  it("ticked, as a revision is, carries them forward", async () => {
    const into = await editing();
    await lockAs(into, "first");
    await lockAs(into, "Revision");
    expect(existsSync(at("drafts/1.1.fountain"))).toBe(true);
    expect(shownComments(view().state)).toHaveLength(1);
    expect(read(MANUSCRIPT_FILE)).toContain("[[c:1 too slow]]");
  });

  it("says a failure inside the dialog and locks nothing when drafts.md will not read", async () => {
    writeFileSync(at(DRAFTS_INDEX), "Not the index.\n");
    const into = await editing();
    await openLock(into);
    dialog()!.querySelector("form")!.requestSubmit();
    await vi.waitFor(() => expect(dialog()!.querySelector(".new-project__problem")!.textContent).toMatch(/Nothing was changed/));
    expect(existsSync(at("drafts/1.fountain"))).toBe(false);
    expect(read(DRAFTS_INDEX)).toBe("Not the index.\n");
  });
});

describe("the Draft Tree", () => {
  it("draws a map: the trunk across, revisions on from their draft, branches forked below, open drafts at each tip", async () => {
    inventedDrafts();
    const into = await editing();
    await openTree(into);
    expect(drawn()).toEqual([
      "🔒1@0,0", "🔒1.1@1,0", "🔒2@2,0", "🔒3@3,0", "●@4,0",
      "🔒2a@3,1", "○@4,1",
      "○2b@3,2",
    ]);
    // Only the number and the mark: no "Draft", no day, no note, no "Locked" on a node.
    for (const node of nodes()) expect(node.querySelector(".draft-tree__here") ? node.textContent : nodeWords(node)).toMatch(/^[\w.-]*(You are here)?$/);
    expect(nodeCalled("Draft 1.1, locked").classList).toContain("draft-tree__node--revision");
    // The open draft written in is the gold one.
    expect(nodes().filter((node) => node.getAttribute("aria-current") === "true")).toEqual([nodeCalled("Open draft, after Draft 3, writing in it")]);
    // A line between each node and the one before it: five on the trunk, two on 2a, one to 2b.
    const links = [...dialog()!.querySelectorAll<HTMLElement>(".draft-tree__link")];
    expect(links).toHaveLength(7);
    expect(links.filter((link) => link.classList.contains("draft-tree__link--fork")).map((link) => link.style.getPropertyValue("--draft-drop"))).toEqual(["1", "2"]);
    // No system tooltips anywhere in it.
    expect(dialog()!.querySelector("[title]")).toBeNull();
    expect(dialog()!.querySelector(".draft-tree__map")!.getAttribute("style")).toContain("--draft-columns: 5");
  });

  it("marks every open draft with a gold ring, filled only for the one written in, with You are here beside it", async () => {
    inventedDrafts();
    const into = await editing();
    await openTree(into);
    const open = nodes().filter((node) => node.querySelector(".draft-tree__dot") !== null);
    expect(open.map((node) => node.getAttribute("aria-label"))).toEqual([
      "Open draft, after Draft 3, writing in it",
      "Open draft, after Draft 2a",
      "Open draft 2b",
    ]);
    // One filled: the open draft being written in.
    expect(open.map((node) => node.querySelector(".draft-tree__dot--live") !== null)).toEqual([true, false, false]);
    const here = [...dialog()!.querySelectorAll<HTMLElement>(".draft-tree__here")];
    expect(here).toHaveLength(1);
    expect(here[0]!.closest(".draft-tree__node")).toBe(open[0]);
    expect(here[0]!.textContent).toBe("You are here");
    // Lucide's ChevronLeft, before the words, pointing back at the node: not a typed "<".
    expect(here[0]!.firstElementChild!.tagName.toLowerCase()).toBe("svg");
    expect(here[0]!.firstElementChild!.innerHTML).toBe(createElement(ChevronLeft).innerHTML);
    expect(here[0]!.getAttribute("aria-hidden")).toBe("true");
    // Locked nodes keep their Lock.
    expect(nodeCalled("Draft 2, locked").querySelector("svg")!.innerHTML).toBe(createElement(Lock).innerHTML);
  });

  it("opens with nothing focused and no card up; the first arrow lands on the open draft written in", async () => {
    inventedDrafts();
    const into = await editing();
    const tree = await openTree(into);
    expect(document.activeElement).toBe(tree);
    expect(nodes().some((node) => node === document.activeElement)).toBe(false);
    expect(card().hidden).toBe(true);
    // Whichever arrow it is, the first lands on the live node rather than moving from it.
    press("ArrowDown");
    expect(focusedLabel()).toBe("Open draft, after Draft 3, writing in it");
    expect(cardWords()[0]).toBe("Open draft");
  });

  it("Tab from nothing focused still reaches Close and Lock this Draft…, and Esc closes", async () => {
    inventedDrafts();
    const into = await editing();
    const tree = await openTree(into);
    const labels: string[] = [];
    for (let at = 0; at < 3; at++) {
      press("Tab");
      labels.push(focusedLabel() ?? document.activeElement!.textContent!);
    }
    expect(labels[0]).toBe("Open draft, after Draft 3, writing in it");
    expect(labels[1]).toContain("Close");
    expect(labels[2]).toContain("Lock this Draft…");
    // jsdom has no Esc on a dialog: what the webview does is send cancel, then close, unless cancel is refused.
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(escape);
    const cancel = new Event("cancel", { cancelable: true });
    tree.dispatchEvent(cancel);
    expect([escape.defaultPrevented, cancel.defaultPrevented]).toEqual([false, false]);
    tree.close();
    expect(dialog()).toBeNull();
  });

  it("shows only a node's name, note and day on its card, on focus and on hover, in three steps of lightness", async () => {
    inventedDrafts();
    const into = await editing();
    await openTree(into);

    nodeCalled("Draft 2, locked").focus();
    expect(cardWords()).toEqual(["Draft 2", "The ferry sinks.", "Locked Nov 22, 2026"]);
    expect(cardClasses()).toEqual(["draft-tree__card-title", "draft-tree__card-note", "draft-tree__card-day"]);
    expect(document.activeElement!.getAttribute("aria-describedby")).toBe(card().id);
    // No note: the line is there and empty, never filled with words.
    nodeCalled("Draft 1.1, locked").focus();
    expect(cardWords()).toEqual(["Draft 1.1", "", "Locked Nov 21, 2026"]);
    nodeCalled("Draft 1, locked").focus();
    expect(cardWords()).toEqual(["Draft 1", "First pass, for Sam.", "Locked Nov 20, 2026"]);
    // Nothing of comments, what follows what, or what a lock will be called.
    expect(card().textContent).not.toMatch(/Comments|After|From|Locks as|Reading|Writing in/);

    // Open drafts: the name, and two empty lines.
    nodeCalled("Open draft, after Draft 3, writing in it").focus();
    expect(cardWords()).toEqual(["Open draft", "", ""]);
    // Hover wins while it lasts, and the focused node's card comes back after.
    nodeCalled("Open draft 2b").dispatchEvent(new MouseEvent("mouseenter"));
    expect(cardWords()).toEqual(["Open draft 2b", "", ""]);
    nodeCalled("Open draft, after Draft 2a").dispatchEvent(new MouseEvent("mouseenter"));
    nodeCalled("Open draft 2b").dispatchEvent(new MouseEvent("mouseleave"));
    expect(cardWords()).toEqual(["Open draft", "", ""]);
    nodeCalled("Open draft, after Draft 2a").dispatchEvent(new MouseEvent("mouseleave"));
    nodeCalled("Draft 1, locked").focus();
    expect(cardWords()[0]).toBe("Draft 1");
    (document.activeElement as HTMLElement).blur();
    expect(card().hidden).toBe(true);
    // drafts.md still says whether each lock carried its comments: only the card is quiet about it.
    expect(read(DRAFTS_INDEX)).toContain("## 2\n\nLocked: 2026-11-22\nComments: not carried\n");
  });

  it("draws a branch from 2a, made in the app, as 2b forking from 2a", async () => {
    // Trunk 1, 1.1, 2, 3; 2a from 2; then Branch from here on 2a.
    inventedDrafts();
    const into = await editing();
    let before = view();
    await openTree(into);
    nodeCalled("Draft 2a, locked").click();
    await newPaper(before);
    before = view();
    rmSync(at("manuscript 2b.fountain"));
    cardButton(into, "Branch from here").click();
    await newPaper(before);
    expect(existsSync(at("manuscript 2b.fountain"))).toBe(true);
    expect(existsSync(at("manuscript 2aa.fountain"))).toBe(false);
    expect(read(DRAFTS_INDEX)).toContain("## 2b\n\nBranched from: 2a\n");
    await openTree(into);
    // Under 2a, one column on from it — not under 2, where its name alone would put it.
    expect(drawn()).toEqual([
      "🔒1@0,0", "🔒1.1@1,0", "🔒2@2,0", "🔒3@3,0", "○@4,0",
      "🔒2a@3,1", "○@4,1",
      "●2b@4,2",
    ]);
  });

  it("walks the map from the keys: left and right along a line, down to a branch and up again, Enter to open", async () => {
    inventedDrafts();
    const into = await editing();
    const live = view();
    await openTree(into);
    const walk = (key: string, to: string): void => {
      press(key);
      expect(focusedLabel(), `${key} to ${to}`).toBe(to);
    };
    // The first arrow only puts the keys on the map, on the open draft written in.
    walk("ArrowLeft", "Open draft, after Draft 3, writing in it");
    walk("ArrowLeft", "Draft 3, locked");
    walk("ArrowLeft", "Draft 2, locked");
    walk("ArrowLeft", "Draft 1.1, locked");
    walk("ArrowRight", "Draft 2, locked");
    walk("ArrowDown", "Draft 2a, locked");
    walk("ArrowRight", "Open draft, after Draft 2a");
    // The end of a line: Right stays.
    walk("ArrowRight", "Open draft, after Draft 2a");
    walk("ArrowLeft", "Draft 2a, locked");
    // Back from a branch's first draft to the draft it left.
    walk("ArrowLeft", "Draft 2, locked");
    walk("ArrowDown", "Draft 2a, locked");
    // From one branch to the next from the same draft, and back.
    walk("ArrowDown", "Open draft 2b");
    walk("ArrowUp", "Draft 2a, locked");
    walk("ArrowUp", "Draft 2, locked");
    // Tab leaves the map for the buttons, and comes back to the node it left.
    press("Tab");
    expect(document.activeElement!.textContent).toContain("Close");
    press("Tab");
    expect(document.activeElement!.textContent).toContain("Lock this Draft…");
    press("Tab");
    expect(focusedLabel()).toBe("Draft 2, locked");

    press("Enter");
    await newPaper(live);
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(lockedCard(into)!.querySelector(".locked-draft__title")!.textContent).toBe("Locked · Draft 2");
  });

  it("keeps You are here on the open draft written in while a locked draft is read", async () => {
    inventedDrafts();
    const into = await editing();
    const before = view();
    await openTree(into);
    nodeCalled("Draft 3, locked").click();
    await newPaper(before);
    const tree = await openTree(into);
    expect(document.activeElement).toBe(tree);
    // Still gold and filled: the open draft written in, though another is on the paper.
    const live = nodeCalled("Open draft, after Draft 3, writing in it");
    expect(live.getAttribute("aria-current")).toBe("true");
    expect(live.querySelector(".draft-tree__dot--live, .draft-tree__here")).not.toBeNull();
    press("ArrowUp");
    expect(document.activeElement).toBe(live);
  });

  it("dresses the map in tokens: a darker ground, more room round the tree, gold rings, three text steps (ADR-0030)", () => {
    const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
    const tokens = readFileSync(join(style, "tokens.css"), "utf8");
    const sheet = readFileSync(join(style, "drafts.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const token = (name: string): string => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim() ?? "";
    /** Every declaration made for a selector, alone or in a list. */
    const rule = (selector: string): string => {
      const found = sheet
        .split("}")
        .map((chunk) => chunk.split("{"))
        .filter(([selectors]) => selectors!.split(",").some((each) => each.trim() === selector));
      if (found.length === 0) throw new Error(`No rule for ${selector}.`);
      return found.map(([, body]) => body!).join("\n");
    };
    expect(token("--colour-draft-tree")).toBe("var(--colour-base)");
    expect(token("--space-draft-tree")).toBe("var(--space-loose)");
    expect(token("--space-loose")).toBe("24px");
    expect(rule(".draft-tree__scroll")).toMatch(/background: var\(--colour-draft-tree\);/);
    expect(rule(".draft-tree__scroll")).toMatch(/padding: var\(--space-draft-tree\);/);
    // The nodes sit on the map's ground, so the lines still stop at their edge.
    expect(rule(".draft-tree__node")).toMatch(/background: var\(--colour-draft-tree\);/);
    // Every open ring gold, only the live one filled.
    expect(rule(".draft-tree__dot::before")).toMatch(/border: var\(--rule-thin\) solid var\(--colour-accent\);/);
    expect(rule(".draft-tree__dot::before")).not.toMatch(/background/);
    expect(rule(".draft-tree__dot--live::before")).toMatch(/background: var\(--colour-accent\);/);
    expect(rule(".draft-tree__card-title")).toMatch(/color: var\(--colour-text\);/);
    expect(rule(".draft-tree__card-note")).toMatch(/color: var\(--colour-muted\);/);
    expect(rule(".draft-tree__card-day")).toMatch(/color: var\(--colour-faint\);/);
    // Brightest to dimmest on the card's ground, and each easily read there.
    const luminance = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
    const ground = token("--colour-overlay");
    const steps = ["--colour-text", "--colour-muted", "--colour-faint"].map((name) => contrast(token(name), ground));
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
    expect(steps[0]).toBeGreaterThan(7);
    expect(steps[1]).toBeGreaterThan(4.5);
    expect(steps[2]).toBeGreaterThan(3);
  });

  it("opens a locked draft read-only on the paper, from Enter on its node, with a card beside it and no bar", async () => {
    const into = await editing();
    await lockAs(into, "first", { note: "First pass." });
    type("Later.");
    const live = view();
    await openTree(into);
    const node = nodeCalled("Draft 1, locked");
    node.focus();
    node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const locked = await newPaper(live);
    await vi.waitFor(() => expect(dialog()).toBeNull());

    // The open draft's words were saved on the way.
    expect(read(MANUSCRIPT_FILE)).toContain("Later.");
    expect(text()).not.toContain("Later.");
    expect(locked.editable).toBe(false);
    expect(locked.dom.getAttribute("contenteditable")).toBe("false");
    const card = lockedCard(into)!;
    expect(card.closest(".desk__column--right")).not.toBeNull();
    expect(card.querySelector(".locked-draft__title")!.textContent).toBe("Locked · Draft 1");
    expect(card.textContent).toContain("First pass.");
    expect([...card.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Return to live", "Branch from here"]);
    expect(into.querySelector(".locked-draft-bar, header.locked")).toBeNull();
  });

  it("moves to another open draft, saving the words in the one before", async () => {
    const into = await editing();
    await lockAs(into, "first");
    // A branch from Draft 1, then back to the trunk's open draft from the tree.
    let before = view();
    await openTree(into);
    nodeCalled("Draft 1, locked").click();
    await newPaper(before);
    before = view();
    cardButton(into, "Branch from here").click();
    await newPaper(before);
    type("On the branch.");

    before = view();
    await openTree(into);
    expect(drawn()).toEqual(["🔒1@0,0", "○@1,0", "●1a@1,1"]);
    nodeCalled("Open draft, after Draft 1").click();
    await newPaper(before);
    expect(read("manuscript 1a.fountain")).toContain("On the branch.");
    expect(read(MANUSCRIPT_FILE)).not.toContain("On the branch.");
    expect(text()).not.toContain("On the branch.");
    expect(parseDraftIndex(read(DRAFTS_INDEX)).writingIn).toBe(MANUSCRIPT_FILE);
    // Moving between drafts is not closing the project: nothing is said about the ledger.
    expect(into.textContent).not.toMatch(/ledger/);
  });

  it("Lock this Draft… in the tree opens the lock for the open draft written in", async () => {
    const into = await editing();
    await openTree(into);
    [...dialog()!.querySelectorAll("button")].find((button) => button.textContent!.includes("Lock this Draft…"))!.click();
    await vi.waitFor(() => expect(dialog()?.getAttribute("aria-label")).toBe("Lock this Draft"));
    expect(confirmLabel()).toBe("Lock as Draft 1");
  });
});

describe("a locked draft on the paper", () => {
  async function reading(into: HTMLElement): Promise<void> {
    await lockAs(into, "first");
    const before = view();
    await openTree(into);
    nodeCalled("Draft 1, locked").click();
    await newPaper(before);
  }

  it("takes no typing, no paste, no command: nothing edits it and nothing branches", async () => {
    const into = await editing();
    await reading(into);
    const doc = view().state.doc;
    view().dispatch(view().state.tr.insertText("TYPED"));
    view().dispatch(view().state.tr.delete(1, 5));
    fileItem(into, "Undo")?.click();
    expect(view().state.doc).toBe(doc);
    // Lock this Draft… is for an open draft: nothing opens.
    fileItem(into, "Lock this Draft…")!.click();
    await new Promise((settled) => setTimeout(settled, 20));
    expect(dialog()).toBeNull();
    expect(existsSync(at("manuscript 1a.fountain"))).toBe(false);
    expect(read("drafts/1.fountain")).toBe(SCENE);
    await shell!.unmount();
    shell = undefined;
    // Leaving wrote nothing over the locked draft or the open one.
    expect(read("drafts/1.fountain")).toBe(SCENE);
    expect(read(MANUSCRIPT_FILE)).toBe(SCENE);
  });

  it("shows its comments, read and never written: no caret in a card, no Resolve, no Add Comment", async () => {
    const into = await editing();
    await reading(into);
    await vi.waitFor(() => expect(into.querySelectorAll(".comment-card")).toHaveLength(1));
    const card = into.querySelector<HTMLElement>(".comment-card")!;
    expect(card.textContent).toContain("too slow");
    expect(card.querySelector("[contenteditable]")).toBeNull();
    expect(card.querySelector(".comment-card__resolve")).toBeNull();
    into.querySelector<HTMLButtonElement>('[aria-label="Add comment"]')!.click();
    expect(shownComments(view().state)).toHaveLength(1);
  });

  it("Return to live puts the open draft back, written in, and the card away", async () => {
    const into = await editing();
    type("Live words.");
    await reading(into);
    const before = view();
    cardButton(into, "Return to live").click();
    await newPaper(before);
    expect(view().editable).toBe(true);
    expect(text()).toContain("Live words.");
    expect(lockedCard(into)).toBeNull();
  });

  it("Branch from here makes 1a, a new open draft written in at once, and leaves the trunk's open", async () => {
    const into = await editing();
    await reading(into);
    const before = view();
    cardButton(into, "Branch from here").click();
    await newPaper(before);
    expect(view().editable).toBe(true);
    expect(lockedCard(into)).toBeNull();
    expect(read("manuscript 1a.fountain")).toBe(SCENE);
    type("Branch words.");
    await shell!.unmount();
    shell = undefined;
    expect(read("manuscript 1a.fountain")).toContain("Branch words.");
    expect(read(MANUSCRIPT_FILE)).toBe(SCENE);
    expect(read("drafts/1.fountain")).toBe(SCENE);
    // And the project opens in it next time.
    await editing();
    expect(text()).toContain("Branch words.");
  });
});
