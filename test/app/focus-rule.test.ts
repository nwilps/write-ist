/**
 * The one focus rule (`app/src/screens/dialog-focus.ts`), held for every
 * dialog kind Write-ist has (pre-MVP, keyboard and dialog feel):
 *
 * - opening puts the keys inside the dialog, and Tab and Shift+Tab stay there;
 * - Escape, the dialog's own close and a press outside its panel all put the
 *   keys back where they were — here a button standing in for the paper;
 * - a press outside is Cancel, by the same `cancel` Escape fires, so a dialog
 *   that refuses Escape refuses it too; a drag from inside that ends outside
 *   is not a press; and once the writer has typed in a field it does nothing.
 *
 * The webview's Escape is played as the browser does it: the key, then the
 * `<dialog>`'s `cancel`, then `close` unless something refused. jsdom has no
 * `showModal`, so the same small stand-in the other dialog tests use is here.
 */
// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cancelDialog } from "../../app/src/screens/dialog-focus.ts";
import { showConfirm } from "../../app/src/screens/confirm-dialog.ts";
import { openHotkeysDialog } from "../../app/src/screens/hotkeys-dialog.ts";
import { showImportProject } from "../../app/src/screens/import-project.ts";
import { showNewProject } from "../../app/src/screens/new-project.ts";
import { showDeleteProject, showProjectDetails } from "../../app/src/screens/project-dialogs.ts";
import { openSettingsDialog } from "../../app/src/screens/settings.ts";
import { listedHotkeys, reservedKeys } from "../../app/src/shell/hotkeys.ts";
import { openTitlePageDialog } from "../../app/src/surfaces/screenplay/title-page-dialog.ts";
import { openDraftTree } from "../../app/src/workspaces/editor/draft-tree-dialog.ts";
import { openExportDialog } from "../../app/src/workspaces/editor/export-dialog.ts";
import { openGoalsDialog } from "../../app/src/workspaces/editor/goals-dialog.ts";
import { openLockDialog } from "../../app/src/workspaces/editor/lock-dialog.ts";
import { openNameListDialog } from "../../app/src/workspaces/editor/name-list-dialog.ts";
import { openSearch } from "../../app/src/workspaces/editor/search-dialog.ts";
import { openProjectSearch } from "../../app/src/screens/project-search.ts";
import { NO_GOALS } from "../../src/goals/history.ts";
import { GoalsTracker } from "../../src/goals/tracker.ts";
import type { Drafts } from "../../src/project/drafts.ts";
import { EXPORT_FORMATS } from "../../src/project/export-formats.ts";
import { DEFAULT_SETTINGS } from "../../src/settings/settings.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { NameLists } from "../../src/screenplay/names.ts";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** Where the writer was: a button standing in for the paper, with the keys. */
function writerHere(): HTMLButtonElement {
  const paper = document.body.appendChild(document.createElement("button"));
  paper.textContent = "the paper";
  paper.focus();
  return paper;
}

/** A key pressed on whatever holds the focus. */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

/**
 * Escape as the webview treats it: the key, then the dialog's `cancel`, then
 * `close` unless refused. In a field being edited the first Escape only ends
 * the edit (`dialogKeys`), so it is pressed again, as a writer would.
 */
function escape(modal: HTMLDialogElement): void {
  for (let times = 0; times < 3 && isOpen(modal); times += 1) {
    const key = press("Escape");
    if (!key.defaultPrevented) cancelDialog(modal);
  }
}

/** The dialog's panel drawn at 100–500 × 100–400 on the window. */
function laidOut(modal: HTMLElement): void {
  vi.spyOn(modal, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ x: 100, y: 100, width: 400, height: 300 }));
}

/** A whole press — down, then up as a click — at a point of the window, on `down` and `up`. */
function pressAt(down: Element, up: Element, x: number, y: number): void {
  down.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
  up.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
}

const isOpen = (modal: HTMLDialogElement): boolean => modal.hasAttribute("open") && modal.isConnected;

const DRAFTS: Drafts = {
  locked: [],
  open: [{ line: "", file: "manuscript.fountain" }],
  active: { line: "", file: "manuscript.fountain" },
  index: { follows: {}, notes: {} } as never,
};

/** Every dialog kind, opened over the writer's place, with whatever text field it has. */
const DIALOGS: readonly { readonly name: string; readonly open: () => HTMLDialogElement; readonly field?: string }[] = [
  {
    name: "a confirm (Delete Note)",
    open: () => showConfirm(document.body, { label: "Delete Note", question: "Delete “Ideas”?", confirm: "Delete", act: async () => undefined, failed: "x" }),
  },
  {
    name: "an alarm confirm (Exile)",
    open: () => showConfirm(document.body, { label: "Exile", question: "Exile it?", confirm: "Exile", alarm: true, act: async () => undefined, failed: "x" }),
  },
  {
    name: "New Project",
    open: () => showNewProject(document.body, { onCreate: async () => undefined, onClose: () => {} }),
    field: "#new-project-title",
  },
  {
    name: "Import",
    open: () => showImportProject(document.body, { chooseSource: async () => undefined, onImport: async () => undefined, onClose: () => {} }),
    field: "#import-project-name",
  },
  {
    name: "Edit Project Details",
    open: () =>
      showProjectDetails(document.body, {
        project: { marker: { name: "Paper Boats", format: "Feature" } } as never,
        details: { targetPages: 0, workspaces: undefined },
        workspaces: [],
        onSave: async () => undefined,
        onClose: () => {},
      }),
    field: "#project-details-name",
  },
  {
    name: "Delete Project",
    open: () => showDeleteProject(document.body, { project: { marker: { name: "Paper Boats" } } as never, onDelete: async () => undefined, onClose: () => {} }),
  },
  {
    name: "Settings",
    open: () =>
      openSettingsDialog(document.body, {
        settings: () => DEFAULT_SETTINGS,
        change: async () => undefined,
        shortcuts: { commands: listedHotkeys(), reserved: reservedKeys() },
        dictionary: { words: async () => [], add: async () => true, remove: async () => true },
        graveyard: { list: async () => [], recover: async () => undefined, exile: async () => undefined },
        closed: () => {},
        workspaces: [],
      }),
  },
  {
    name: "Hotkeys (Ctrl+K)",
    open: () => openHotkeysDialog(document.body, { openSettings: () => {}, closed: () => {} }),
  },
  {
    name: "Export As",
    open: () => openExportDialog(document.body, { formats: EXPORT_FORMATS, pageCount: () => 3, write: async () => true, report: () => {}, closed: () => {} }),
  },
  {
    name: "Goals",
    open: () => {
      const tracker = new GoalsTracker(NO_GOALS, { instant: { now: () => new Date(2026, 11, 2, 21, 0) } });
      return openGoalsDialog(document.body, {
        view: () => tracker.view(1200),
        setDaily: (goal, weekdays) => tracker.setDaily(goal, weekdays),
        startSprint: (target) => tracker.startSprint(target),
        endSprint: () => tracker.endSprint(),
        closed: () => {},
      });
    },
  },
  {
    name: "a name list (Character List)",
    open: () => {
      const lists = NameLists.of([{ type: "character", text: "MARGO" }]);
      return openNameListDialog(document.body, {
        title: "Character List",
        noun: "character",
        names: () => lists.list("character"),
        add: (name) => lists.add("character", name),
        remove: (name) => lists.remove("character", name),
        closed: () => {},
      });
    },
    field: "#name-list-name",
  },
  {
    name: "Edit Title Page",
    open: () => openTitlePageDialog(document.body, { titlePage: parse("Title: Paper Boats\n\nx\n").titlePage, save: () => {}, closed: () => {} }),
    field: "textarea",
  },
  {
    name: "View Title Page",
    open: () => openTitlePageDialog(document.body, { titlePage: parse("Title: Paper Boats\n\nx\n").titlePage, save: () => {}, closed: () => {}, opensOn: "view" }),
  },
  {
    name: "Lock this Draft",
    open: () => openLockDialog(document.body, { names: { kind: "first", name: "1" }, lock: async () => undefined, closed: () => {} }),
    field: "textarea",
  },
  {
    name: "Draft Tree",
    open: () =>
      openDraftTree(document.body, {
        drafts: DRAFTS,
        live: DRAFTS.active,
        reading: undefined,
        read: async () => undefined,
        moveTo: async () => undefined,
        lock: () => {},
        closed: () => {},
      }),
  },
];

describe.each(DIALOGS)("the focus rule, on $name", ({ open, field }) => {
  it("puts the keys inside it, and Tab and Shift+Tab stay there and wrap", () => {
    writerHere();
    const modal = open();
    expect(modal.contains(document.activeElement)).toBe(true);
    const forward: Element[] = [];
    for (let at = 0; at < 24; at += 1) {
      press("Tab");
      expect(modal.contains(document.activeElement)).toBe(true);
      forward.push(document.activeElement!);
    }
    // Wrapped: the walk came round to a stop it had already been on.
    expect(new Set(forward).size).toBeLessThan(forward.length);
    for (let at = 0; at < 24; at += 1) {
      press("Tab", { shiftKey: true });
      expect(modal.contains(document.activeElement)).toBe(true);
    }
  });

  it("gives the keys back where they were on Escape", () => {
    const paper = writerHere();
    const modal = open();
    escape(modal);
    expect(isOpen(modal)).toBe(false);
    expect(document.activeElement).toBe(paper);
  });

  it("is cancelled by a press outside its panel, the keys back where they were", () => {
    const paper = writerHere();
    const modal = open();
    laidOut(modal);
    const cancelled = vi.fn();
    modal.addEventListener("cancel", cancelled);
    pressAt(modal, modal, 20, 20);
    expect(cancelled).toHaveBeenCalledOnce();
    expect(isOpen(modal)).toBe(false);
    expect(document.activeElement).toBe(paper);
  });

  it("stays open for a drag that starts inside and ends outside, and for a press inside", () => {
    writerHere();
    const modal = open();
    laidOut(modal);
    const inside = modal.querySelector("button")!;
    pressAt(inside, modal, 20, 20);
    expect(isOpen(modal)).toBe(true);
    // A press on the dialog's own padding is inside its panel.
    pressAt(modal, modal, 110, 110);
    expect(isOpen(modal)).toBe(true);
    // A press that starts outside and is let go inside is not one either.
    modal.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 20, clientY: 20 }));
    modal.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0, clientX: 200, clientY: 200 }));
    expect(isOpen(modal)).toBe(true);
  });

  if (field !== undefined) {
    it("does nothing on a press outside once the writer has typed, and still closes on Escape", () => {
      const paper = writerHere();
      const modal = open();
      laidOut(modal);
      const box = modal.querySelector<HTMLInputElement | HTMLTextAreaElement>(field)!;
      box.value = "Some words";
      box.dispatchEvent(new Event("input", { bubbles: true }));
      pressAt(modal, modal, 20, 20);
      expect(isOpen(modal)).toBe(true);
      escape(modal);
      expect(isOpen(modal)).toBe(false);
      expect(document.activeElement).toBe(paper);
    });
  }
});

describe("the focus rule, beyond one dialog", () => {
  it("a dialog that refuses Escape (busy with the disk) refuses a press outside too", () => {
    writerHere();
    const modal = showConfirm(document.body, { label: "Delete Note", question: "Delete it?", confirm: "Delete", act: () => new Promise(() => {}), failed: "x" });
    laidOut(modal);
    // Delete pressed: the disk is answering, and the dialog waits for it.
    modal.querySelector<HTMLFormElement>("form")!.requestSubmit();
    pressAt(modal, modal, 20, 20);
    expect(isOpen(modal)).toBe(true);
  });

  it("does not take the keys from where a dialog handed them on purpose", () => {
    writerHere();
    const elsewhere = document.body.appendChild(document.createElement("button"));
    const modal = showConfirm(document.body, { label: "Delete Note", question: "Delete it?", confirm: "Delete", act: async () => undefined, failed: "x", closed: () => elsewhere.focus() });
    escape(modal);
    expect(document.activeElement).toBe(elsewhere);
  });

  it("does not give the keys to a place that has gone, or is out of sight", () => {
    const paper = writerHere();
    const modal = showConfirm(document.body, { label: "Delete Note", question: "Delete it?", confirm: "Delete", act: async () => undefined, failed: "x" });
    paper.closest("body")!.removeChild(paper);
    escape(modal);
    expect(document.activeElement).toBe(document.body);
    const hidden = writerHere();
    const again = showConfirm(document.body, { label: "Delete Note", question: "Delete it?", confirm: "Delete", act: async () => undefined, failed: "x" });
    hidden.hidden = true;
    escape(again);
    expect(document.activeElement).not.toBe(hidden);
  });

  it("the Draft Tree still opens with no node picked out, so the arrows do not jump to Draft 1", () => {
    writerHere();
    const modal = openDraftTree(document.body, {
      drafts: DRAFTS,
      live: DRAFTS.active,
      reading: undefined,
      read: async () => undefined,
      moveTo: async () => undefined,
      lock: () => {},
      closed: () => {},
    });
    expect(document.activeElement).toBe(modal);
  });

  it("the Editor's Search: Tab stays on it, a press on the veil closes it, and the keys go back", () => {
    const paper = writerHere();
    const into = document.body.appendChild(document.createElement("div"));
    const closed = vi.fn();
    openSearch(into, { doc: () => parse("x\n") as never, pageOf: () => 1, jump: () => {}, closed });
    const veil = into.querySelector<HTMLElement>(".search")!;
    const query = veil.querySelector("input")!;
    expect(document.activeElement).toBe(query);
    press("Tab");
    expect(document.activeElement).toBe(query);
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(query);
    // A drag from the field that ends on the veil keeps it.
    pressAt(query, veil, 1, 1);
    expect(veil.isConnected).toBe(true);
    pressAt(veil, veil, 1, 1);
    expect(veil.isConnected).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(paper);
  });

  it("Open Project's Search gives the keys back the same way", () => {
    const paper = writerHere();
    openProjectSearch(document.body, { projects: () => [], open: () => {} });
    const veil = document.querySelector<HTMLElement>(".search")!;
    press("Escape");
    expect(veil.isConnected).toBe(false);
    expect(document.activeElement).toBe(paper);
  });
});
