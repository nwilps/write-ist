/**
 * Drafts from the Editor (ADR-0002, ADR-0018, amended 2026-11-26): File ▸ Lock
 * this Draft… and File ▸ Draft Tree…, a locked draft read on the paper with its
 * pill beside the workspace bar, Return to live, Branch from here, and moving
 * between open drafts without losing a word.
 *
 * The real shell and Editor, wired as `main.ts` wires them, over an invented
 * screenplay in a temporary folder.
 */
// @vitest-environment jsdom
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChevronLeft, CircleQuestionMark, createElement, Lock } from "lucide";
import type { EditorView } from "prosemirror-view";
import { mountShell, type MountedShell } from "../../app/src/shell/shell.ts";
import { MANUSCRIPT_FILE, type Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { DRAFTS_INDEX, parseDraftIndex } from "../../src/project/drafts.ts";
import { EARLIER_PLACES_FILE, openWorkspacePlaces, WORKSPACE_PLACES_FILE, type WorkspacePlaces } from "../../src/project/workspace-places.ts";
import { caretPlaceOf, selectionAtPlace } from "../../src/screenplay/caret-place.ts";
import { shownComments } from "../../src/screenplay/comment-editing.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { waitOnDisk } from "../support/on-disk.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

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

// jsdom has no modal dialog. Opening one focuses its first control, and
// closing it hands focus back to what had it before, as the webview's does.
const openedFrom = new WeakMap<HTMLDialogElement, Element | null>();
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    openedFrom.set(this, document.activeElement);
    this.setAttribute("open", "");
    this.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled)")?.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    const was = openedFrom.get(this);
    if (was instanceof HTMLElement && was.isConnected) was.focus();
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
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-ferry" }, join(temporary.path, "write-ist"), {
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

async function editing({ places }: { places?: WorkspacePlaces } = {}): Promise<HTMLElement> {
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
    workspacePlaces: () => places,
    spellEngine: fakeEngine(),
    chooseCopyLocation: async () => undefined,
    openSettings: () => {},
    choosePdfLocation: async () => undefined,
    askToEditDetails: () => {},
    report: (words: string) => reports.push(words),
  } as never);
  await waitOnDisk(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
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
const noteBox = () => dialog()!.querySelector<HTMLTextAreaElement>("#lock-note")!;
/** The dialog's one line, the name it locks as: "Lock as 1.1?". */
const lockTitle = (): string => dialog()!.querySelector(".project-dialog__line--lead")!.textContent!;
/** Every line of words above the fields. */
const lockLines = (): string[] => [...dialog()!.querySelectorAll(".project-dialog__message > *")].map((line) => line.textContent!);
const noteCount = (): string => dialog()!.querySelector(".lock-draft__count")!.textContent!;

async function openLock(into: HTMLElement): Promise<void> {
  fileItem(into, "Lock this Draft…")!.click();
  await waitOnDisk(() => expect(dialog()?.getAttribute("aria-label")).toBe("Lock this Draft"));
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
  await waitOnDisk(() => expect(dialog()).toBeNull());
}

async function lockAs(into: HTMLElement, kind: "first" | "Revision" | "New Draft", { note = "", carry: keep }: { note?: string; carry?: boolean } = {}): Promise<void> {
  await openLock(into);
  if (kind !== "first") choose(kind === "Revision" ? (dialog()!.querySelector('[role="option"]')!.textContent!) : [...dialog()!.querySelectorAll('[role="option"]')][1]!.textContent!);
  if (keep !== undefined && carried() !== keep) carry().click();
  noteBox().value = note;
  await confirm();
}

async function openTree(into: HTMLElement): Promise<HTMLDialogElement> {
  fileItem(into, "Show Draft Tree…")!.click();
  await waitOnDisk(() => expect(dialog()?.getAttribute("aria-label")).toBe("Draft Tree"));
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
  await waitOnDisk(() => expect(paper.view).not.toBe(before));
  await waitOnDisk(() => expect(document.querySelector(".ProseMirror")).toBe(view().dom));
  return view();
}

describe("the File menu", () => {
  it("offers Lock this Draft… and Draft Tree…", async () => {
    const into = await editing();
    expect(fileItem(into, "Lock this Draft…")).toBeDefined();
    expect(fileItem(into, "Show Draft Tree…")).toBeDefined();
    expect(into.querySelector(".locked-draft")).toBeNull();
  });
});

/**
 * The draft pill at the foot (pre-MVP polish, 2026-12-03; Noah: "A way to see
 * which Draft you are in at a glance"), which replaces "no draft pill on the
 * desk": after the name pill and before the Goal pill, on every draft.
 */
describe("the draft pill", () => {
  const draftPill = (into: HTMLElement) => into.querySelector<HTMLButtonElement>(".pills--left .pill--draft")!;
  const says = (into: HTMLElement): string => `${draftPill(into).dataset["draft"]} ${draftPill(into).textContent}`;

  it("sits above the project's name, the name and the Goal pill a row below, and names the draft a lock would make", async () => {
    const into = await editing();
    await waitOnDisk(() => expect(draftPill(into).hidden).toBe(false));
    // Stacked a row up (2026-12-04): the draft, then the row the name and the Goal pill share.
    const left = into.querySelector(".pills--left")!;
    expect([...left.children].map((part) => part.classList[1] ?? part.className)).toEqual(["pill--draft", "pills__row"]);
    expect([...left.querySelector(".pills__row")!.children].map((pill) => pill.classList[1])).toEqual(["pill--project", "pill--goal"]);
    // Never locked: the one name its first lock takes, with a question mark.
    expect(says(into)).toBe("open 1");
    expect(draftPill(into).querySelector("svg")!.innerHTML).toBe(createElement(CircleQuestionMark).innerHTML);
    // And after the lock, the next: the revision, which the dialog starts on.
    await lockAs(into, "first");
    await waitOnDisk(() => expect(says(into)).toBe("open 1.1"));
    await openLock(into);
    expect(lockTitle()).toBe("Lock as 1.1?");
  });

  it("shows a lock and the draft's name while a locked draft is read, and the open draft's again after", async () => {
    inventedDrafts();
    const into = await editing();
    await waitOnDisk(() => expect(says(into)).toBe("open 3.1"));
    const before = view();
    await openTree(into);
    nodeCalled("Draft 1, locked").click();
    await newPaper(before);
    await waitOnDisk(() => expect(says(into)).toBe("locked 1"));
    expect(draftPill(into).querySelector("svg")!.innerHTML).toBe(createElement(Lock).innerHTML);
    expect(draftPill(into).getAttribute("aria-label")).toBe("Locked draft: Draft 1. Open the Draft Tree");
    // The tooltip says it in full too: the pill itself shows only the icon and "1".
    expect(draftPill(into).title).toBe("Locked draft: Draft 1. Open the Draft Tree");
    const reading = view();
    cardButton(into, "Return to live").click();
    await newPaper(reading);
    await waitOnDisk(() => expect(says(into)).toBe("open 3.1"));
  });

  it("opens the Draft Tree when pressed, as its neighbours open what they name", async () => {
    const into = await editing();
    await waitOnDisk(() => expect(draftPill(into).hidden).toBe(false));
    draftPill(into).click();
    await waitOnDisk(() => expect(dialog()?.getAttribute("aria-label")).toBe("Draft Tree"));
  });

  it("writes nothing to say what it says: the drafts are only read", async () => {
    inventedDrafts();
    const index = read(DRAFTS_INDEX);
    const into = await editing();
    await waitOnDisk(() => expect(says(into)).toBe("open 3.1"));
    expect(read(DRAFTS_INDEX)).toBe(index);
  });
});

describe("Lock this Draft…", () => {
  it("first locks as 1, asking only Lock as 1?, saying so on the button, and asks nothing else", async () => {
    const into = await editing();
    await openLock(into);
    // One line, the name it locks as, and no paragraph about what locking does.
    expect(lockLines()).toEqual(["Lock as 1?"]);
    expect(dialog()!.textContent).not.toMatch(/never changes|kept, as it is now|stays open/);
    expect(confirmLabel()).toBe("Lock as 1");
    expect(kindField()).toBeNull();
    expect(dialog()!.textContent).not.toContain("Draft or Revision");
    expect(carried()).toBe(true);
    expect(noteBox().maxLength).toBe(120);
  });

  it("gives the note a box for all 120 characters, a dim used/max in its corner, and a quiet cap", async () => {
    const into = await editing();
    await openLock(into);
    const note = noteBox();
    expect(note.tagName).toBe("TEXTAREA");
    expect(note.rows).toBe(4);
    expect(noteCount()).toBe("0/120");
    // The count is inside the note's own box, after it.
    expect(dialog()!.querySelector(".lock-draft__count")!.parentElement).toBe(note.parentElement);
    const typeInto = (words: string): void => {
      note.value = words;
      note.dispatchEvent(new Event("input", { bubbles: true }));
    };
    typeInto("First pass.");
    expect(noteCount()).toBe("11/120");
    // A line break pasted in is a space: the note is one line.
    typeInto("First pass,\nfor Sam.");
    expect(note.value).toBe("First pass, for Sam.");
    expect(noteCount()).toBe("20/120");
    // The cap is the field's own: typing and pasting stop at NOTE_MAX, nothing said.
    expect(note.maxLength).toBe(120);
    typeInto("W".repeat(120));
    expect(noteCount()).toBe("120/120");
    expect(dialog()!.querySelector(".new-project__problem")!.textContent).toBe("");
    await confirm();
    expect(parseDraftIndex(read(DRAFTS_INDEX)).records.get("1")?.note).toBe("W".repeat(120));
  });

  it("sizes the note's box in tokens to four lines and a line for the count, never scrolling (ADR-0030)", () => {
    const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
    const tokens = readFileSync(join(style, "tokens.css"), "utf8");
    const sheet = readFileSync(join(style, "drafts.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string): string => new RegExp(`${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(sheet)?.[1] ?? "";
    expect(tokens).toMatch(/--size-lock-note: calc\(var\(--leading-lock-note\) \* 5 \+ var\(--space-tight\) \* 2 \+ var\(--rule-thin\) \* 2\);/);
    expect(rule(".lock-draft .lock-draft__note")).toMatch(/height: var\(--size-lock-note\);/);
    expect(rule(".lock-draft .lock-draft__note")).toMatch(/line-height: var\(--leading-lock-note\);/);
    expect(rule(".lock-draft__count")).toMatch(/color: var\(--colour-faint\);/);
    expect(rule(".lock-draft__count")).toMatch(/font-size: var\(--size-caption\);/);
    // No numbers of its own, and no min(), max() or clamp() inside a calc().
    for (const body of [rule(".lock-draft .lock-draft__note"), rule(".lock-draft__count")]) expect(body).not.toMatch(/\d+px|min\(|max\(|clamp\(/);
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

  it("then asks Draft or Revision, the line and the button following, and Carry comments forward its default", async () => {
    const into = await editing();
    await lockAs(into, "first");
    await openLock(into);
    expect(dialog()!.querySelector('label[for="lock-kind"]')!.textContent).toBe("Draft or Revision");
    expect([...dialog()!.querySelectorAll('[role="option"]')].map((option) => option.textContent)).toEqual(["Revision · 1.1", "Draft · 2"]);
    expect(kindField()!.textContent).toContain("Revision · 1.1");
    expect(lockLines()).toEqual(["Lock as 1.1?"]);
    expect(confirmLabel()).toBe("Lock as 1.1");
    expect(carried()).toBe(true);

    choose("Draft · 2");
    expect(lockTitle()).toBe("Lock as 2?");
    expect(confirmLabel()).toBe("Lock as 2");
    expect(carried()).toBe(false);
    // The writer's either way.
    carry().click();
    expect(carried()).toBe(true);

    choose("Revision · 1.1");
    expect(lockTitle()).toBe("Lock as 1.1?");
    expect(confirmLabel()).toBe("Lock as 1.1");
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
    expect(kindField()!.textContent).toContain("Revision · 1.99");
    expect(lockTitle()).toBe("Lock as 1.99?");
    await confirm();
    expect(existsSync(at("drafts/1.99.fountain"))).toBe(true);

    await openLock(into);
    expect(kindField()).toBeNull();
    expect(dialog()!.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(dialog()!.textContent).not.toContain("Revision");
    expect(lockLines()).toEqual(["Lock as 2?"]);
    expect(confirmLabel()).toBe("Lock as 2");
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
      "Revision · 2a.1",
      "Draft · 2b",
    ]);
    choose("Draft · 2b");
    expect(lockTitle()).toBe("Lock as 2b?");
    expect(confirmLabel()).toBe("Lock as 2b");
    await confirm();
    expect(existsSync(at("drafts/2b.fountain"))).toBe(true);
    expect(read(DRAFTS_INDEX)).toMatch(/## 2b\n\nFollows: 2a\nLocked: /);
    await openLock(into);
    expect(kindField()!.textContent).toContain("Revision · 2b.1");
    choose("Draft · 2c");
    expect(confirmLabel()).toBe("Lock as 2c");
  });

  it("unticked, takes the comments out of the open draft only: the locked copy keeps them", async () => {
    const into = await editing();
    await lockAs(into, "first");
    expect(shownComments(view().state)).toHaveLength(1);
    await lockAs(into, "New Draft", { carry: false });

    expect(read("drafts/2.fountain")).toContain("[[c:1 too slow]]The deck rolls under MAYA.[[/c:1]]");
    expect(shownComments(view().state)).toHaveLength(0);
    expect(text()).toContain("The deck rolls under MAYA.");
    await waitOnDisk(() => expect(read(MANUSCRIPT_FILE)).not.toContain("[[c:"));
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
    await waitOnDisk(() => expect(dialog()!.querySelector(".new-project__problem")!.textContent).toMatch(/Nothing was changed/));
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
    await waitOnDisk(() => expect(dialog()).toBeNull());
    expect(lockedCard(into)!.querySelector(".locked-draft__name")!.textContent).toBe("Draft 2");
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

  it("opens a locked draft read-only on the paper, from Enter on its node, with a pill beside the workspace bar", async () => {
    const into = await editing();
    await lockAs(into, "first", { note: "First pass." });
    type("Later.");
    const live = view();
    await openTree(into);
    const node = nodeCalled("Draft 1, locked");
    node.focus();
    node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const locked = await newPaper(live);
    await waitOnDisk(() => expect(dialog()).toBeNull());

    // The open draft's words were saved on the way.
    expect(read(MANUSCRIPT_FILE)).toContain("Later.");
    expect(text()).not.toContain("Later.");
    // Read-only, with a caret to read with (amended 2026-11-29): the keys are
    // on the paper, and typing is refused (below).
    expect(locked.dom.getAttribute("aria-readonly")).toBe("true");
    expect(document.activeElement).toBe(locked.dom);
    const pill = lockedCard(into)!;
    // Not in the right-hand column, or any panel: beside the tabs, in the workspace bar.
    expect(pill.closest(".desk__column--right, .panel, .desk")).toBeNull();
    expect(pill.parentElement!.classList).toContain("workspace-bar__beside");
    expect(pill.parentElement!.previousElementSibling!.classList).toContain("workspace-bar__pill");
    expect(into.querySelectorAll(".locked-draft")).toHaveLength(1);
    // Lock · Draft 1 · Return to live · Branch from here, and nothing more on the pill itself.
    expect(pill.firstElementChild!.querySelector("svg")!.innerHTML).toBe(createElement(Lock).innerHTML);
    const words = [...pill.children].filter((part) => !part.classList.contains("locked-draft__card")).map((part) => part.textContent);
    expect(words).toEqual(["Draft 1", "·", "Return to live", "·", "Branch from here"]);
    expect([...pill.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Return to live", "Branch from here"]);
    expect(into.querySelector(".locked-draft-bar, header.locked")).toBeNull();
    expect(pill.querySelector("[title]")).toBeNull();
    // The note and the day are on its card, not on the pill.
    const hover = pill.querySelector<HTMLElement>(".locked-draft__card")!;
    expect(hover.hidden).toBe(true);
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
    await waitOnDisk(() => expect(dialog()?.getAttribute("aria-label")).toBe("Lock this Draft"));
    expect(confirmLabel()).toBe("Lock as 1");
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

  it("shows the name, the note and the day only on a card under the lock and the name, on hover or from the keys", async () => {
    const into = await editing();
    await lockAs(into, "first", { note: "First pass, for Sam." });
    const before = view();
    await openTree(into);
    nodeCalled("Draft 1, locked").click();
    await newPaper(before);
    const pill = lockedCard(into)!;
    const identity = pill.querySelector<HTMLElement>(".locked-draft__identity")!;
    const hover = pill.querySelector<HTMLElement>(".locked-draft__card")!;
    const lines = (): string[] => (hover.hidden ? [] : [...hover.children].map((line) => line.textContent!));
    const day = parseDraftIndex(read(DRAFTS_INDEX)).records.get("1")!.locked!;
    const dayShown = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    // Not on the pill itself.
    expect(pill.textContent!.replace(hover.textContent!, "")).not.toMatch(/First pass|Locked/);

    identity.dispatchEvent(new MouseEvent("mouseenter"));
    expect(lines()).toEqual(["Draft 1", "First pass, for Sam.", `Locked ${dayShown}`]);
    // The Draft Tree's three steps of lightness, and nothing of comments or branches.
    expect([...hover.children].map((line) => line.className)).toEqual(["draft-tree__card-title", "draft-tree__card-note", "draft-tree__card-day"]);
    expect(hover.textContent).not.toMatch(/Branched from|Comments|Return|Branch from here/);
    identity.dispatchEvent(new MouseEvent("mouseleave"));
    expect(hover.hidden).toBe(true);
    // A press on a button is not the identity side: no card.
    pill.querySelector<HTMLButtonElement>(".locked-draft__action")!.dispatchEvent(new MouseEvent("mouseenter"));
    expect(hover.hidden).toBe(true);

    // From the keys: the lock and the name are a stop of their own, before the two buttons.
    expect(identity.tabIndex).toBe(0);
    const stops = [...pill.querySelectorAll<HTMLElement>("[tabindex='0'], button")];
    expect(stops.map((stop) => stop.textContent)).toEqual(["Draft 1", "Return to live", "Branch from here"]);
    identity.focus();
    expect(lines()[0]).toBe("Draft 1");
    expect(identity.getAttribute("aria-describedby")).toBe(hover.id);
    identity.blur();
    expect(hover.hidden).toBe(true);
  });

  it("keeps an empty note an empty line on the card, with no words put in its place", async () => {
    const into = await editing();
    await reading(into);
    const pill = lockedCard(into)!;
    pill.querySelector(".locked-draft__identity")!.dispatchEvent(new MouseEvent("mouseenter"));
    const lines = [...pill.querySelector(".locked-draft__card")!.children].map((line) => line.textContent);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe("Draft 1");
    expect(lines[1]).toBe("");
    expect(lines[2]).toMatch(/^Locked \w{3} \d{1,2}, \d{4}$/);
  });

  it("drops to a row of its own under the bar when the window has no room beside it, and goes back when it has", async () => {
    // jsdom lays nothing out: say how wide the pill is and how much room the bar leaves it.
    let room = 100;
    const widths = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("locked-draft") ? 300 : 0;
    });
    const rooms = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("workspace-bar__beside") ? room : 0;
    });
    try {
      const into = await editing();
      await reading(into);
      const strip = into.querySelector(".workspace-bar")!;
      expect(strip.classList).toContain("workspace-bar--stacked");
      // Room again: beside the tabs.
      room = 400;
      let before = view();
      cardButton(into, "Return to live").click();
      await newPaper(before);
      expect(into.querySelector(".workspace-bar__beside")!.hasAttribute("hidden")).toBe(true);
      before = view();
      await openTree(into);
      nodeCalled("Draft 1, locked").click();
      await newPaper(before);
      expect(strip.classList).not.toContain("workspace-bar--stacked");
    } finally {
      widths.mockRestore();
      rooms.mockRestore();
    }
  });

  it("is the workspace bar's shape, the panels' gap from it, in tokens (ADR-0030)", () => {
    const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
    const strip = (name: string): string => readFileSync(join(style, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (file: string, selector: string): string =>
      [...strip(file).matchAll(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "gm"))].map((match) => match[1]).join("\n");
    const bar = rule("editor.css", ".workspace-bar__pill");
    const pill = rule("drafts.css", ".locked-draft");
    for (const shape of ["height: var(--size-pill)", "padding: 0 var(--space-roomy)", "background: var(--colour-raised)", "border: var(--rule-thin) solid var(--colour-border-strong)", "border-radius: var(--radius-float)", "box-shadow: var(--shadow-float)"]) {
      expect(bar).toContain(shape);
      expect(pill).toContain(shape);
    }
    // Beside the tabs by the gap between the paper and a panel, and the same gap above it when it drops a row.
    expect(rule("editor.css", ".workspace-bar")).toContain("column-gap: var(--space-panel-gap)");
    expect(rule("editor.css", ".workspace-bar")).toContain("row-gap: var(--space-panel-gap)");
    expect(rule("editor.css", ".workspace-bar__beside")).toContain("grid-column: 3");
    expect(rule("editor.css", ".workspace-bar--stacked .workspace-bar__beside")).toContain("grid-row: 2");
    // The card is the Draft Tree's.
    expect(rule("drafts.css", ".locked-draft__card")).toContain("background: var(--colour-overlay)");
    expect(rule("drafts.css", ".locked-draft__card")).toContain("max-width: var(--measure-draft-card)");
    for (const body of [pill, rule("drafts.css", ".locked-draft__card"), rule("editor.css", ".workspace-bar")]) expect(body).not.toMatch(/\d+px|calc\([^;]*(min|max|clamp)\(/);
  });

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
    await waitOnDisk(() => expect(into.querySelectorAll(".comment-card")).toHaveLength(1));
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

describe("the caret when a draft goes on the paper (amended 2026-11-29)", () => {
  // The one place store (ADR-0045, amended 2026-11-30): the Editor's caret is its item for each draft's file.
  let places: WorkspacePlaces;
  beforeEach(() => {
    places = openWorkspacePlaces(nodeFilesystem, join(temporary.path, "app data"));
  });
  afterEach(() => document.head.querySelector("style[data-column]")?.remove());
  const placesFile = (): string => {
    const path = join(temporary.path, "app data", WORKSPACE_PLACES_FILE);
    return existsSync(path) ? readFileSync(path, "utf8") : "";
  };
  const caretNow = () => caretPlaceOf(view().state.doc, view().state.selection.head);
  /** Put the caret in an element of SCENE (a heading, an action, a cue, a speech), so far in. */
  const caretTo = (element: number, offset: number): void =>
    view().dispatch(view().state.tr.setSelection(selectionAtPlace(view().state.doc, { element, offset, elements: 4 })!));
  const fileRow = (into: HTMLElement): HTMLButtonElement =>
    [...into.querySelectorAll<HTMLButtonElement>(".panel__row")].find((row) => row.textContent!.startsWith("File"))!;

  /** As the writer does it: File, Draft Tree…, then Draft 1 — the File row has the keys when the tree opens. */
  async function readDraft1(into: HTMLElement): Promise<void> {
    fileRow(into).focus();
    const before = view();
    await openTree(into);
    nodeCalled("Draft 1, locked").click();
    await newPaper(before);
    await waitOnDisk(() => expect(dialog()).toBeNull());
  }
  async function returnToLive(into: HTMLElement): Promise<void> {
    const before = view();
    cardButton(into, "Return to live").click();
    await newPaper(before);
  }

  it("opens a locked draft never read with the caret at the start of its first line, the keys on the paper and not on File", async () => {
    const into = await editing({ places });
    await lockAs(into, "first");
    caretTo(3, 4);
    await readDraft1(into);
    // Not where the caret was in the open draft: this draft's own start.
    expect(caretNow()).toEqual({ element: 0, offset: 0, elements: 4 });
    expect(document.activeElement).toBe(view().dom);
    expect(document.activeElement).not.toBe(fileRow(into));
    // Only looked at, the caret never moved: no place is made up for it.
    await returnToLive(into);
    // Waited for: the write that takes the draft off the paper is the store's, on
    // its own time, and a slow disk (the Windows runner) lands it after the paper.
    await waitOnDisk(() => expect(placesFile()).not.toContain("drafts/1.fountain"));
  });

  it("puts the caret back where the writer left it in each draft, the locked one read and the open one, on Return to live too", async () => {
    const into = await editing({ places });
    await lockAs(into, "first");
    caretTo(1, 5);
    await readDraft1(into);
    caretTo(3, 2);

    await returnToLive(into);
    expect(caretNow()).toEqual({ element: 1, offset: 5, elements: 4 });
    expect(document.activeElement).toBe(view().dom);
    expect(lockedCard(into)).toBeNull();

    await readDraft1(into);
    expect(caretNow()).toEqual({ element: 3, offset: 2, elements: 4 });
    expect(document.activeElement).toBe(view().dom);

    // One line each in app data, the Editor's, each draft named by its file: the trunk's and the locked draft's;
    // and the Editor's own, which draft is on the paper, so the project opens on it again (2026-12-02).
    // Waited for, as above: the store's write lands on its own time.
    await returnToLive(into);
    await waitOnDisk(() =>
      expect(placesFile().split("\n").filter(Boolean).sort()).toEqual([
        'id-ferry\teditor\t"drafts/1.fountain"\telement=3\toffset=2\telements=4',
        'id-ferry\teditor\t"manuscript.fountain"\telement=1\toffset=5\telements=4',
        'id-ferry\teditor\tpaper="manuscript.fountain"',
      ]),
    );
    // Nothing of it in the bundle, and no second store beside it.
    expect(existsSync(at(WORKSPACE_PLACES_FILE))).toBe(false);
    expect(existsSync(at(EARLIER_PLACES_FILE))).toBe(false);
    expect(existsSync(join(temporary.path, "app data", EARLIER_PLACES_FILE))).toBe(false);
  });

  /** The window's column scrolls, as the stylesheet makes it; jsdom has to be told, from before the paper is up. */
  const scrolling = (into: HTMLElement): HTMLElement => {
    if (document.head.querySelector("style[data-column]") === null) {
      document.head.append(Object.assign(document.createElement("style"), { textContent: ".shell__view { overflow-y: auto; }" }));
      document.head.lastElementChild!.setAttribute("data-column", "");
    }
    return into.querySelector<HTMLElement>(".shell__view")!;
  };
  const scrollTo = (column: HTMLElement, top: number): void => {
    column.scrollTop = top;
    column.dispatchEvent(new Event("scroll"));
  };
  async function closeAndReopen(): Promise<HTMLElement> {
    expect(await shell!.unmount()).toBe(true);
    shell = undefined;
    document.body.replaceChildren();
    const before = view();
    const into = await editing({ places });
    await waitOnDisk(() => expect(view()).not.toBe(before));
    return into;
  }

  /**
   * **Reopening puts the writer exactly where they left** (pre-MVP trust
   * fixes, 2026-12-02): the same draft — here a locked one, read — the same
   * caret, and the same scroll. It used to open on the open draft written in,
   * whatever was on the paper. Reading writes nothing in the project.
   */
  it("reopens on the locked draft left on the paper, read-only, at its caret and its scroll", async () => {
    let into = await editing({ places });
    await lockAs(into, "first");
    await readDraft1(into);
    caretTo(3, 2);
    scrollTo(scrolling(into), 340);
    const index = read(DRAFTS_INDEX);
    const manuscript = read(MANUSCRIPT_FILE);

    into = await closeAndReopen();
    const column = scrolling(into);
    await waitOnDisk(() => expect(lockedCard(into) ?? into.querySelector(".manuscript--locked")).not.toBeNull());
    expect(view().dom.classList.contains("manuscript--locked")).toBe(true);
    expect(view().dom.getAttribute("aria-readonly")).toBe("true");
    expect(caretNow()).toEqual({ element: 3, offset: 2, elements: 4 });
    expect(Math.abs(column.scrollTop - 340)).toBeLessThanOrEqual(1);
    // Read, never changed: nothing typed reaches it, and nothing in the project was written.
    type("Not here.");
    expect(text()).not.toContain("Not here.");
    expect(read(DRAFTS_INDEX)).toBe(index);
    expect(read(MANUSCRIPT_FILE)).toBe(manuscript);

    // Back to the open draft: the next opening is on it, where it was.
    caretTo(0, 0);
    await returnToLive(into);
    caretTo(1, 3);
    into = await closeAndReopen();
    expect(view().dom.classList.contains("manuscript--locked")).toBe(false);
    expect(caretNow()).toEqual({ element: 1, offset: 3, elements: 4 });
  });

  it("opens the open draft written in when the draft left on the paper has gone", async () => {
    await editing({ places });
    await places.remember("id-ferry", "editor", { paper: "drafts/9.fountain" });
    caretTo(1, 3);
    await closeAndReopen();
    expect(view().dom.classList.contains("manuscript--locked")).toBe(false);
    expect(caretNow()).toEqual({ element: 1, offset: 3, elements: 4 });
    expect(reports).toEqual([]);
  });

  it("reads the older places file, from before drafts, as the trunk's place, and never copies it into a locked draft", async () => {
    mkdirSync(join(temporary.path, "app data"), { recursive: true });
    const earlier = join(temporary.path, "app data", EARLIER_PLACES_FILE);
    writeFileSync(earlier, "id-other\t0\t2\t9\nid-ferry\t3\t1\t4\n");
    const into = await editing({ places });
    await waitOnDisk(() => expect(caretNow()).toEqual({ element: 3, offset: 1, elements: 4 }));
    await lockAs(into, "first");
    await readDraft1(into);
    expect(caretNow()).toEqual({ element: 0, offset: 0, elements: 4 });
    await returnToLive(into);
    expect(caretNow()).toEqual({ element: 3, offset: 1, elements: 4 });
    // The older file is left as it was; the other project's place is still the other project's.
    expect(readFileSync(earlier, "utf8")).toBe("id-other\t0\t2\t9\nid-ferry\t3\t1\t4\n");
    expect(await places.recall("id-other", "editor", "manuscript.fountain")).toEqual({ element: 0, offset: 2, elements: 9 });
    expect(await places.recall("id-ferry", "editor", "drafts/1.fountain")).toBeUndefined();
  });

  it("Branch from here lands the keys on the paper, at the start of the new draft", async () => {
    const into = await editing({ places });
    await lockAs(into, "first");
    await readDraft1(into);
    caretTo(3, 2);
    const before = view();
    cardButton(into, "Branch from here").click();
    await newPaper(before);
    expect(read("manuscript 1a.fountain")).toBe(SCENE);
    expect(caretNow()).toEqual({ element: 0, offset: 0, elements: 4 });
    expect(document.activeElement).toBe(view().dom);
  });

  it("takes no typing on a locked draft, though the caret is in it: every input the webview asks for is refused", async () => {
    const into = await editing({ places });
    await lockAs(into, "first");
    // On an open draft, the webview's input goes ahead.
    const writing = new Event("beforeinput", { bubbles: true, cancelable: true });
    view().dom.dispatchEvent(writing);
    expect(writing.defaultPrevented).toBe(false);

    await readDraft1(into);
    const doc = view().state.doc;
    const asked = new Event("beforeinput", { bubbles: true, cancelable: true });
    view().dom.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
    // A paste, a drop and text the webview read back from the paper are taken by the Editor and come to nothing.
    expect(view().someProp("handleTextInput", (refuse) => refuse(view(), 1, 1, "x", () => view().state.tr))).toBe(true);
    expect(view().someProp("handlePaste", (refuse) => refuse(view(), new Event("paste") as ClipboardEvent, view().state.doc.slice(1, 3)))).toBe(true);
    expect(view().someProp("handleDrop", (refuse) => refuse(view(), new Event("drop") as DragEvent, view().state.doc.slice(1, 3), false))).toBe(true);
    // Enter, Backspace and a letter, from the keys: nothing changes.
    for (const key of ["Enter", "Backspace", "x"]) {
      view().dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    expect(view().state.doc).toBe(doc);
    expect(read("drafts/1.fountain")).toBe(SCENE);
  });
});

describe("the locked pill's lock and name (amended 2026-11-29)", () => {
  async function reading(into: HTMLElement): Promise<HTMLElement> {
    await lockAs(into, "first", { note: "First pass, for Sam." });
    const before = view();
    await openTree(into);
    nodeCalled("Draft 1, locked").click();
    await newPaper(before);
    await waitOnDisk(() => expect(dialog()).toBeNull());
    return lockedCard(into)!.querySelector<HTMLElement>(".locked-draft__identity")!;
  }
  async function closeTree(): Promise<void> {
    dialog()!.close();
    await waitOnDisk(() => expect(dialog()).toBeNull());
  }

  it("opens the Draft Tree on a click, and on Enter or Space while the keys are on it", async () => {
    const into = await editing();
    const identity = await reading(into);
    expect(identity.getAttribute("role")).toBe("button");

    identity.click();
    await waitOnDisk(() => expect(dialog()?.getAttribute("aria-label")).toBe("Draft Tree"));
    await closeTree();
    // Closed, the keys go back to the paper.
    expect(document.activeElement).toBe(view().dom);

    for (const key of ["Enter", " "]) {
      identity.focus();
      const pressed = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      identity.dispatchEvent(pressed);
      expect(pressed.defaultPrevented, `"${key}"`).toBe(true);
      await waitOnDisk(() => expect(dialog()?.getAttribute("aria-label")).toBe("Draft Tree"));
      await closeTree();
    }
    // Another key on it does nothing.
    identity.focus();
    identity.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }));
    await new Promise((settled) => setTimeout(settled, 20));
    expect(dialog()).toBeNull();
  });

  it("keeps its card on hover, and the two buttons never open the tree", async () => {
    const into = await editing();
    const identity = await reading(into);
    const hover = lockedCard(into)!.querySelector<HTMLElement>(".locked-draft__card")!;
    identity.dispatchEvent(new MouseEvent("mouseenter"));
    expect(hover.hidden).toBe(false);
    expect(hover.textContent).toContain("First pass, for Sam.");
    identity.dispatchEvent(new MouseEvent("mouseleave"));
    expect(hover.hidden).toBe(true);

    const before = view();
    cardButton(into, "Return to live").click();
    await newPaper(before);
    expect(dialog()).toBeNull();
    expect(lockedCard(into)).toBeNull();
  });
});

describe("the gold, on hover and for Tab (amended 2026-11-29)", () => {
  const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
  const strip = (name: string): string => readFileSync(join(style, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (file: string, selector: string): string =>
    [...strip(file).matchAll(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "gm"))].map((match) => match[1]).join("\n");

  it("lights Return to live and Branch from here in the accent under the pointer", () => {
    expect(rule("drafts.css", ".locked-draft__action:hover")).toContain("color: var(--colour-accent)");
    expect(rule("drafts.css", ".locked-draft__action:hover")).not.toMatch(/#[0-9a-f]{3,8}\b|rgb/i);
  });

  it("draws the keys' ring only for :focus-visible, in the accent token, and no ring of its own on File or the pill", () => {
    const ring = rule("app.css", ":focus-visible");
    expect(ring).toContain("outline: var(--focus-width) solid var(--colour-accent)");
    expect(ring).toContain("outline-offset: var(--focus-offset)");
    for (const file of ["panels.css", "menus.css", "drafts.css", "editor.css"]) {
      expect(strip(file), file).not.toMatch(/(\.panel__row|\.locked-draft[\w-]*):focus(?!-visible)[^{]*\{[^}]*outline:\s*(?!none)/);
    }
  });
});
