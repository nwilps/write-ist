/**
 * View ▸ Hotkeys (the toolbox survey, 1f): a read-only glance at the keys of
 * the workspace on screen, its surfaces' and the keys that are everyone's,
 * opened and closed with Ctrl+K — the application's global key — and from the
 * Editor's View menu.
 *
 * The rows are checked against the one registry (`glanceAt`), not against a
 * second copy of it. The Tab order is checked against the surface's
 * `TAB_CYCLE`. Ctrl+K in each workspace, through the shell, is checked in
 * `notes-and-plan.test.ts`.
 */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHome } from "../../app/src/screens/home.ts";
import { answerKey, chordHint } from "../../app/src/screens/shortcuts.ts";
import { columnsOf, hotkeysTitle, openHotkeysDialog, toggleHotkeysDialog } from "../../app/src/screens/hotkeys-dialog.ts";
import { COMMANDS, commandById, type CommandHost } from "../../app/src/workspaces/editor/commands.ts";
import { tabCircuit } from "../../app/src/workspaces/editor/keyboard-shortcuts-dialog.ts";
import { editorMenus } from "../../app/src/workspaces/editor/menus.ts";
import { hintNow, type MenuItem } from "../../app/src/menus/drop-menu.ts";
import { TAB_CYCLE } from "../../src/screenplay/element-keys.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import type { KeyGroup } from "../../app/src/shell/hotkeys.ts";

// The Rust dictionary is not here; the fake stands in for it.
vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { glanceAt, offerWorkspaces, useKeyBindings } = await import("../../app/src/shell/hotkeys.ts");
// The workspaces the application offers, as `main.ts` says them at launch.
beforeEach(() => offerWorkspaces(WORKSPACES));

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const style = join(root, "app", "src", "style");
const css = (name: string): string => readFileSync(join(style, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sheet: string, selector: string): string =>
  new RegExp(`(?:^|\\})\\s*${selector.replace(/[.+:()]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(sheet)![1]!;
/** A token's size in pixels. */
const px = (token: string): number => Number(new RegExp(`${token}: ([\\d.]+)px;`).exec(css("tokens.css"))![1]);
const leadingTight = (): number => Number(/--leading-tight: ([\d.]+);/.exec(css("tokens.css"))![1]);

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};

afterEach(() => {
  useKeyBindings({});
  document.body.replaceChildren();
});

const EDITOR = { id: "editor", name: "Editor" };

function opened(workspace: { id: string; name: string } | "home" = EDITOR) {
  const into = document.createElement("div");
  document.body.append(into);
  const closed = vi.fn();
  const openSettings = vi.fn();
  const modal = openHotkeysDialog(into, { workspace: workspace === "home" ? undefined : workspace, openSettings, closed });
  return { into, modal, closed, openSettings };
}
/** A key pressed on whatever holds the focus. */
const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};
/** Escape as the webview treats it: the `<dialog>` cancels unless the key was used. */
const escape = (modal: HTMLDialogElement): void => {
  const event = press("Escape");
  const cancel = new Event("cancel", { cancelable: true });
  modal.dispatchEvent(cancel);
  if (!event.defaultPrevented && !cancel.defaultPrevented) modal.close();
};
const buttons = (modal: HTMLElement): HTMLButtonElement[] => [...modal.querySelectorAll<HTMLButtonElement>(".dialog-action")];
const closeButton = (modal: HTMLElement): HTMLButtonElement => buttons(modal).find((button) => button.textContent!.includes("Close"))!;
const settingsButton = (modal: HTMLElement): HTMLButtonElement => buttons(modal).find((button) => button.textContent!.includes("Settings"))!;
/** The rows drawn, section by section: `[label, keys]`. */
const drawnSections = (modal: HTMLElement): Record<string, [string, string][]> => {
  const drawn: Record<string, [string, string][]> = {};
  // A section run on into the other column is drawn twice under one heading: read as one, in order.
  for (const group of modal.querySelectorAll(".shortcuts__group")) {
    const heading = group.querySelector(".shortcuts__label")!.textContent!;
    const rows = [...group.querySelectorAll(":scope > .shortcuts__rows > .shortcuts__row")].map((row): [string, string] => [
      row.firstElementChild!.textContent!,
      row.querySelector(".shortcuts__keys")!.textContent!,
    ]);
    drawn[heading] = [...(drawn[heading] ?? []), ...rows];
  }
  return drawn;
};
/** What the registry says, in the same shape. */
const glanced = (scope: string | undefined): Record<string, [string, string][]> =>
  Object.fromEntries(glanceAt(scope).map((section) => [section.heading, section.rows.map((row) => [row.label, row.chords.map(chordHint).join("")])]));

describe("the list, read from the one registry, for the workspace on screen", () => {
  it("draws exactly what the registry gives, in its sections and order, for each workspace", () => {
    for (const workspace of WORKSPACES) {
      const { modal } = opened(workspace);
      expect(drawnSections(modal), workspace.id).toEqual(glanced(workspace.id));
      modal.close();
    }
  });

  it("is titled for the workspace: Hotkeys: Editor, Hotkeys: Notes, Hotkeys: Plan", () => {
    for (const workspace of WORKSPACES) {
      const { modal } = opened(workspace);
      expect(modal.querySelector(".shortcuts__title")!.textContent).toBe(`Hotkeys: ${workspace.name}`);
      expect(modal.getAttribute("aria-label")).toBe(`Hotkeys: ${workspace.name}`);
      modal.close();
    }
    expect(hotkeysTitle(undefined)).toBe("Hotkeys");
  });

  it("lists the workspace's own keys, then its surfaces', then Everywhere's", () => {
    expect(glanceAt("editor").map((section) => section.heading)).toEqual(["Editor", "Screenplay", "Everywhere"]);
    expect(glanceAt("notes").map((section) => section.heading)).toEqual(["Notes", "Everywhere"]);
    expect(glanceAt("plan").map((section) => section.heading)).toEqual(["Plan", "Everywhere"]);
    // On Home, only the keys that are everyone's.
    expect(glanceAt(undefined).map((section) => section.heading)).toEqual(["Everywhere"]);
  });

  it("lists Notes' and Plan's keys when either is on screen — and never another workspace's", () => {
    expect(glanced("notes")["Notes"]).toEqual([
      ["Spellcheck", "[Ctrl + ;]"],
      ["Up Five Lines", "[Ctrl + Up]"],
      ["Down Five Lines", "[Ctrl + Down]"],
      ["Right-Click Menu", "[Ctrl + Alt + Enter]"],
    ]);
    expect(glanced("plan")["Plan"]!.map(([label]) => label)).toEqual(["Right-Click Menu", "Open Card", "Rename Card", "Delete Card"]);
    const notesLabels = Object.values(glanced("notes")).flat().map(([label]) => label);
    expect(notesLabels).not.toContain("Rename Card");
    expect(notesLabels).not.toContain("Add Comment");
  });

  it("lists Everywhere's keys the same in every workspace: the application's own and its global keys", () => {
    const everywhere = glanced("plan")["Everywhere"];
    expect(everywhere).toEqual([
      ["Home", "[Esc]"],
      ["Save", "[Ctrl + S]"],
      ...WORKSPACES.map((workspace) => [workspace.name, `[Alt + ${workspace.key}]`]),
      ["Previous Workspace", "[Alt + Left]"],
      ["Next Workspace", "[Alt + Right]"],
      ["Undo", "[Ctrl + Z]"],
      ["Redo", "[Ctrl + Y]"],
      ["Hotkeys", "[Ctrl + K]"],
    ]);
    expect(glanced("editor")["Everywhere"]).toEqual(everywhere);
    expect(glanced(undefined)["Everywhere"]).toEqual(everywhere);
  });

  it("lists both of Search's keys, Alt+Enter and Ctrl+F, each in a key of its own", () => {
    const { modal } = opened();
    const search = [...modal.querySelectorAll(".shortcuts__row")].find((row) => row.firstElementChild!.textContent === "Search")!;
    expect([...search.querySelectorAll(".shortcuts__key")].map((key) => key.textContent)).toEqual(["[Alt + Enter]", "[Ctrl + F]"]);
  });

  it("lists the writer's own keys when they have changed them, and leaves out a command they took every key from", () => {
    useKeyBindings({ "toggle-spellcheck": [{ key: "l", alt: true }], "reset-zoom": [], "notes-spellcheck": [{ key: "F7", mod: true }], undo: [{ key: "u", alt: true }] });
    expect(glanced("editor")["Editor"]).toContainEqual(["Spellcheck", "[Alt + L]"]);
    expect(glanced("editor")["Editor"]!.map(([label]) => label)).not.toContain("Reset Zoom");
    expect(glanced("notes")["Notes"]).toContainEqual(["Spellcheck", "[Ctrl + F7]"]);
    expect(glanced("notes")["Everywhere"]).toContainEqual(["Undo", "[Alt + U]"]);
  });

  it("leaves out every command with no key, and the locked typing keys, which Settings lists", () => {
    const labels = Object.values(glanced("editor")).flat().map(([label]) => label);
    for (const id of ["export-as", "edit-project-details", "edit-title-page", "view-title-page", "make-dual-dialogue"]) {
      expect(labels, id).not.toContain(commandById(id)!.label);
    }
    for (const label of ["Bold", "New Element", "Cut", "Paste"]) expect(labels, label).not.toContain(label);
    expect(Object.values(glanced("notes")).flat().map(([label]) => label)).not.toContain("Cut");
  });

  it("does not say Ctrl+Shift+Z: it is Undo's key with Shift, not a key of its own", () => {
    const { modal } = opened();
    expect(modal.textContent).not.toContain("Shift + Z");
  });
});

describe("Tab Order", () => {
  /** The section, and its names top to bottom. */
  const tabOrder = (modal: HTMLElement) => {
    const section = modal.querySelector<HTMLElement>(".shortcuts-tab-order")!;
    const steps = [...section.querySelectorAll(".shortcuts-loop__step")];
    return { section, steps, names: steps.map((step) => step.querySelector(".shortcuts-loop__name")!.textContent) };
  };

  it("is TAB_CYCLE in order, by the command table's names", () => {
    expect(tabCircuit()).toEqual(TAB_CYCLE.map((type) => commandById(`element-${type}`)!.label));
    expect(tabCircuit()).toEqual(["Scene Heading", "Action", "Character", "Dialogue", "Parenthetical", "Transition"]);
  });

  it("sits inside the screenplay's keys, after its rows, and is not one of them", () => {
    const { modal } = opened();
    const { section } = tabOrder(modal);
    const writing = section.closest(".shortcuts__group")!;
    expect(writing.querySelector(".shortcuts__label")!.textContent).toBe("Screenplay");
    expect(writing.lastElementChild).toBe(section);
    expect(section.closest(".shortcuts__row")).toBeNull();
    expect(modal.querySelectorAll(".shortcuts-tab-order")).toHaveLength(1);
  });

  it("has no heading of its own: the rows come first, and no label reads Tab Order", () => {
    const { modal } = opened();
    const { section } = tabOrder(modal);
    expect(section.querySelector(".shortcuts__label, h1, h2, h3, h4, h5, h6")).toBeNull();
    expect(section.firstElementChild!.classList.contains("shortcuts-tab-order__keys")).toBe(true);
    expect(modal.textContent).not.toContain("Tab Order");
    // The only labels in the dialog are the headings', column by column: the Editor's and Everywhere, then the
    // screenplay's and Everywhere's again, run on (2026-12-05).
    expect([...modal.querySelectorAll(".shortcuts__group > .shortcuts__label")].map((label) => label.textContent)).toEqual([
      "Editor",
      "Everywhere",
      "Screenplay",
      "Everywhere",
    ]);
    expect(css("shortcuts.css")).not.toContain("shortcuts-tab-order__head");
  });

  it("teaches the keys first, as two ordinary rows: Next element [Tab], then Previous element (reverse) [Shift + Tab]", () => {
    const { modal } = opened();
    const { section } = tabOrder(modal);
    const list = section.querySelector(".shortcuts-tab-order__keys")!;
    expect(list.tagName).toBe("UL");
    expect(list.classList.contains("shortcuts__rows")).toBe(true);
    const rows = [...list.children];
    expect(rows.map((row) => row.className)).toEqual(["shortcuts__row", "shortcuts__row"]);
    expect(rows.map((row) => [row.firstElementChild!.textContent, row.lastElementChild!.textContent])).toEqual([
      ["Next element", "[Tab]"],
      ["Previous element (reverse)", "[Shift + Tab]"],
    ]);
    // The keys are the rows' own, in the same dim span as every other row's.
    for (const row of rows) expect(row.lastElementChild!.className).toBe("shortcuts__key");
    // The reverse aside is on Previous only.
    expect(rows[0]!.querySelector(".shortcuts__aside")).toBeNull();
    expect(rows[1]!.querySelector(".shortcuts__aside")!.textContent).toBe("(reverse)");
    expect(section.querySelectorAll(".shortcuts__aside")).toHaveLength(1);
    // Above the loop, and the only keys in the section.
    expect(list.nextElementSibling!.classList.contains("shortcuts-loop")).toBe(true);
    expect([...section.querySelectorAll(".shortcuts__key")].map((key) => key.textContent)).toEqual(["[Tab]", "[Shift + Tab]"]);
  });

  it("is not a command: no row of the table is Next or Previous element, and the generator does not list them", () => {
    for (const label of ["Next element", "Previous element"]) {
      expect(COMMANDS.some((command) => command.label.startsWith(label)), label).toBe(false);
      expect(glanceAt("editor").flatMap((section) => section.rows).some((row) => row.label.startsWith(label)), label).toBe(false);
    }
  });

  it("sets Next and Previous one straight after the other, on the rows' own 24px, and dims the reverse aside", () => {
    const sheet = css("shortcuts.css");
    // No rule of their own: the pair is an ordinary `.shortcuts__rows` list, which has no gap.
    expect(sheet).not.toContain("shortcuts-tab-order__keys");
    expect(sheet).not.toContain("shortcuts-pair");
    expect(css("tokens.css")).not.toContain("--space-shortcuts-pair");
    expect(rule(sheet, ".shortcuts__rows")).not.toMatch(/gap|margin/);
    expect(rule(sheet, ".shortcuts__row")).not.toMatch(/margin/);
    expect(rule(sheet, ".shortcuts__row")).toContain("height: var(--size-row)");
    expect(rule(sheet, ".shortcuts__aside")).toContain("color: var(--colour-faint)");
    expect(rule(sheet, ".shortcuts__aside")).not.toMatch(/background|border|padding|radius/);
  });

  it("leaves one blank row, 24px, above Next element and one below Previous element", () => {
    const sheet = css("shortcuts.css");
    // Above: Writing's group gap (6px) and the section's margin (18px), with nothing drawn between.
    expect(rule(sheet, ".shortcuts__group")).toContain("gap: var(--space-tight)");
    const section = rule(sheet, ".shortcuts-tab-order");
    expect(section).toContain("margin-block-start: calc(var(--space-loose) - var(--space-tight))");
    expect(px("--space-tight") + (px("--space-loose") - px("--space-tight"))).toBe(px("--size-row"));
    // Below: the section's own gap, and nothing else; the loop has no margin of its own.
    expect(section).toContain("gap: var(--space-loose)");
    expect(rule(sheet, ".shortcuts-loop")).not.toMatch(/margin/);
    expect(px("--space-loose")).toBe(px("--size-row"));
    expect(px("--size-row")).toBe(24);
    // The section holds just the two rows and the loop, so those are the only two gaps in it.
    const { modal } = opened();
    expect([...tabOrder(modal).section.children].map((child) => child.className)).toEqual([
      "shortcuts__rows shortcuts-tab-order__keys",
      "shortcuts-loop",
    ]);
  });

  it("stacks TAB_CYCLE top to bottom and does not pretend Tab reaches Centered", () => {
    const { modal } = opened();
    const { section, names } = tabOrder(modal);
    expect(names).toEqual(tabCircuit());
    expect(section.querySelector("ol")).not.toBeNull();
    expect(section.textContent).not.toContain("Centered");
    expect(TAB_CYCLE).not.toContain("centered");
  });

  it("draws a separate step arrow out of each name into the next, five of them, and no rail", () => {
    const { modal } = opened();
    const { section, steps } = tabOrder(modal);
    const last = steps.length - 1;
    const arrows = [...section.querySelectorAll(".shortcuts-loop__step-arrow")];
    // One for each pair TAB_CYCLE steps through: Scene Heading → Action, … Parenthetical → Transition.
    expect(arrows).toHaveLength(TAB_CYCLE.length - 1);
    expect(arrows).toHaveLength(5);
    const pairs = arrows.map((arrow) => {
      const from = arrow.closest(".shortcuts-loop__step")!;
      const to = from.nextElementSibling!;
      return [from, to].map((step) => step.querySelector(".shortcuts-loop__name")!.textContent);
    });
    expect(pairs).toEqual(tabCircuit().slice(0, -1).map((name, at) => [name, tabCircuit()[at + 1]]));
    expect(pairs).toEqual([
      ["Scene Heading", "Action"],
      ["Action", "Character"],
      ["Character", "Dialogue"],
      ["Dialogue", "Parenthetical"],
      ["Parenthetical", "Transition"],
    ]);
    // Each its own piece, with its own arrowhead, after its name; none out of the last.
    steps.forEach((step, at) => {
      const own = step.querySelectorAll(".shortcuts-loop__step-arrow");
      expect(own, String(at)).toHaveLength(at === last ? 0 : 1);
      if (at !== last) {
        expect(step.lastElementChild).toBe(own[0]);
        expect(own[0]!.querySelectorAll(".shortcuts-loop__head"), String(at)).toHaveLength(1);
      }
    });
    // Not one rail with ticks: no line runs the length of the list on the right, and no start arrow of its own.
    expect(section.querySelector("[class*='rail'], [class*='tie'], [class*='lead']")).toBeNull();
    expect(section.querySelectorAll(".shortcuts-loop__head")).toHaveLength(TAB_CYCLE.length);
  });

  it("draws one longer return arrow, apart from the steps, from the last back into the first", () => {
    const { modal } = opened();
    const { section } = tabOrder(modal);
    const loop = section.querySelector(".shortcuts-loop")!;
    const returns = loop.querySelectorAll(".shortcuts-loop__return");
    expect(returns).toHaveLength(1);
    const back = returns[0]!;
    // Beside the list, not inside any one name's row, and not one of the steps.
    expect(back.parentElement).toBe(loop);
    expect(back.closest(".shortcuts-loop__step")).toBeNull();
    expect(back.classList.contains("shortcuts-loop__step-arrow")).toBe(false);
    // Its one arrowhead points back into the first.
    expect([...back.querySelectorAll(".shortcuts-loop__head")].map((head) => head.className)).toEqual([
      "shortcuts-loop__head shortcuts-loop__head--back",
    ]);
    // The drawing is for the eye: a screen reader hears the names and the list's label.
    for (const piece of section.querySelectorAll("[class*='shortcuts-loop__']:not(.shortcuts-loop__steps):not(.shortcuts-loop__step):not(.shortcuts-loop__name)")) {
      expect(piece.closest("[aria-hidden='true']"), piece.className).not.toBeNull();
    }
    expect(section.querySelector("ol")!.getAttribute("aria-label")).toContain("go round");
  });

  it("draws its arrows thin and dim, sized to the rows, each step stopping short of the next, the return the whole list long", () => {
    const sheet = css("shortcuts.css");
    const line = "var(--rule-thin) solid var(--colour-faint)";
    const step = rule(sheet, ".shortcuts-loop__step-arrow");
    for (const side of ["top", "right", "bottom"]) expect(step).toContain(`border-${side}: ${line}`);
    expect(step).not.toContain("border-left");
    // Out a little below one name's middle, in a little above the next one's: a gap between neighbours.
    expect(step).toContain("top: calc(50% + var(--space-shortcuts-arrows) / 2)");
    expect(step).toContain("height: calc(var(--size-row) - var(--space-shortcuts-arrows))");
    expect(step).toContain("width: calc(var(--size-shortcuts-arrowhead) * 2)");
    const gap = px("--space-tight");
    expect(css("tokens.css")).toContain("--space-shortcuts-arrows: var(--space-tight);");
    // The names sit on the rows' own rhythm, one menu row apart, with no gap of their own.
    expect(rule(sheet, ".shortcuts-loop__step")).toContain("height: var(--size-row)");
    expect(rule(sheet, ".shortcuts-loop__steps")).not.toContain("gap");
    // Each arrow is 18px tall and 8px wide where one name's middle is 24px from the next: 6px of nothing between
    // neighbours. Smaller than the 20 × 10 it was beside 30px steps, so it is not oversized next to the rows.
    const pitch = px("--size-row");
    const head = px("--size-shortcuts-arrowhead");
    expect([pitch, pitch - gap, head * 2, gap]).toEqual([24, 18, 8, 6]);
    expect(pitch - gap).toBeLessThan(20);
    expect(head * 2).toBeLessThan(10);
    // The arrowhead, a 4px square turned on end, smaller than the 6px it was, stays inside that gap and does not
    // touch the next arrow.
    const head_ = rule(sheet, ".shortcuts-loop__head");
    expect(head_).toContain("width: var(--size-shortcuts-arrowhead)");
    expect(head_).toContain("height: var(--size-shortcuts-arrowhead)");
    expect(head).toBeLessThan(px("--space-tight"));
    expect((head * Math.SQRT2) / 2).toBeLessThan(gap);

    const back = rule(sheet, ".shortcuts-loop__return");
    for (const side of ["top", "left", "bottom"]) expect(back).toContain(`border-${side}: ${line}`);
    expect(back).not.toContain("border-right");
    expect(back).toContain("top: calc(var(--size-row) / 2)");
    expect(back).toContain("bottom: calc(var(--size-row) / 2)");
    expect(rule(sheet, ".shortcuts-loop__head")).toContain(`border-left: ${line}`);
    expect(rule(sheet, ".shortcuts-loop__head")).toContain(`border-bottom: ${line}`);
    expect(sheet).not.toMatch(/rail|__tie|__lead/);
  });
});

describe("the layout: two columns and a divider stood on end", () => {
  const columns = (modal: HTMLElement): Element[] => [...modal.querySelectorAll(".shortcuts__column")];
  const names = (column: Element): string[] =>
    [...column.querySelectorAll(".shortcuts__group > .shortcuts__label")].map((label) => label.textContent!);

  it("lays each section into the shorter column: the Editor and Everywhere on one side, the screenplay and its Tab order on the other, Everywhere run on under it", () => {
    expect(opened().modal && columns(document.querySelector("dialog.shortcuts")!).map(names)).toEqual([["Editor", "Everywhere"], ["Screenplay", "Everywhere"]]);
  });

  it("puts Notes' and Plan's own keys on one side, and Everywhere on the other", () => {
    for (const workspace of WORKSPACES.filter((each) => each.id !== "editor")) {
      const { modal } = opened(workspace);
      expect(columns(modal).map(names), workspace.id).toEqual([[workspace.name], ["Everywhere"]]);
      modal.close();
    }
  });

  it("is one column, with no divider, where only Everywhere is shown (Home)", () => {
    const { modal } = opened("home");
    expect(columns(modal).map(names)).toEqual([["Everywhere"]]);
    expect(modal.querySelector("[role='separator']")).toBeNull();
    expect(modal.classList.contains("shortcuts--single")).toBe(true);
    const sheet = css("shortcuts.css");
    expect(rule(sheet, ".shortcuts__columns--single")).toContain("grid-template-columns: minmax(0, 1fr)");
    // Noah's hand test of #176: held to exactly one column's width, the dialog
    // was narrower than its two buttons side by side, which stretched every row
    // past its right edge and cut the keys off. It is as wide as what is in it,
    // one column at the least — never a fixed width its contents can outgrow.
    const single = rule(sheet, ".new-project-dialog.shortcuts--single").replace(/\s+/g, " ");
    expect(single).toMatch(/(^|[ ;])width: max-content;/);
    expect(single).toContain(
      "min-width: calc(var(--measure-shortcuts-column) + var(--space-shortcuts-edge) * 2 + var(--rule-thin) * 2)",
    );
    expect(single).not.toMatch(/(^|[ ;])width: calc\(/);
    // Still never wider or taller than the window: what is too big for it scrolls inside the dialog's own frame.
    const frame = rule(sheet, ".new-project-dialog.shortcuts");
    expect(frame).toContain("max-width: 100%");
    expect(frame).toContain("max-height: 100%");
  });

  it("balances by height, rows counted: a section goes into whichever column is shorter so far", () => {
    const section = (heading: string, rows: number) => ({ heading, rows: Array.from({ length: rows }, () => ({ label: "x", chords: [] })) });
    const placed = columnsOf([section("A", 3), section("B", 10), section("C", 2), section("D", 4)]).map((column) => column.map((each) => each.heading));
    expect(placed).toEqual([["A", "C", "D"], ["B"]]);
  });

  it("runs the last section on into the other column, under its heading again, when it would leave its own the taller by more than a row", () => {
    const section = (heading: string, rows: number) => ({ heading, rows: Array.from({ length: rows }, (_, at) => ({ label: `${heading}${at}`, chords: [] })) });
    const placed = columnsOf([section("A", 16), section("B", 18), section("C", 10)]);
    // A (17 tall) left, B (19) right; C (11) would make the left 28: 6 of its rows stay, 4 run on.
    expect(placed.map((column) => column.map((each) => [each.heading, each.rows.length]))).toEqual([
      [["A", 16], ["C", 6]],
      [["B", 18], ["C", 4]],
    ]);
    expect(placed[1]![1]!.rows[0]!.label).toBe("C6");
    // Not a section with a drawing of its own, and never a short one: at least two rows go each way.
    expect(columnsOf([section("A", 16), section("B", 18), { ...section("C", 10), glance: { rows: 2, draw: () => document.createElement("div") } }]).map((column) => column.length)).toEqual([2, 1]);
    expect(columnsOf([section("A", 16), section("B", 18), section("C", 3)]).map((column) => column.length)).toEqual([2, 1]);
  });

  it("has one divider, vertical, between the two columns, and no horizontal one", () => {
    const { modal } = opened();
    expect(modal.querySelectorAll(".drop-menu__divider")).toHaveLength(0);
    const dividers = modal.querySelectorAll("[role='separator']");
    expect(dividers).toHaveLength(1);
    const divider = dividers[0]!;
    expect(divider.classList.contains("shortcuts__divider")).toBe(true);
    expect(divider.getAttribute("aria-orientation")).toBe("vertical");
    const [left, right] = columns(modal);
    expect(divider.previousElementSibling).toBe(left);
    expect(divider.nextElementSibling).toBe(right);
  });

  it("draws the divider as the right-click menu's, stood on end, held in equally at each end", () => {
    const sheet = css("shortcuts.css");
    expect(rule(sheet, ".shortcuts__columns")).toContain("grid-template-columns: minmax(0, 1fr) var(--rule-thin) minmax(0, 1fr)");
    expect(rule(sheet, ".shortcuts__columns")).toContain("gap: var(--space-shortcuts-columns)");
    expect(rule(sheet, ".shortcuts__divider")).toContain("align-self: stretch");
    const line = rule(sheet, ".shortcuts__divider::before");
    expect(line).toContain("position: absolute");
    expect(line).toContain("width: var(--rule-thin)");
    expect(line).toContain("background: var(--colour-border)");
    expect(line).toContain("top: var(--space-shortcuts-divider-end)");
    expect(line).toContain("bottom: var(--space-shortcuts-divider-end)");
    for (const selector of [".shortcuts__columns", ".shortcuts__column", ".new-project-dialog.shortcuts"]) {
      expect(rule(sheet, selector), selector).not.toContain("position");
    }
  });

  it("puts All Hotkeys in Settings at the bottom left and Close at the bottom right", () => {
    expect(rule(css("shortcuts.css"), ".shortcuts .new-project-dialog__actions")).toContain("justify-content: space-between");
    const { modal } = opened();
    const actions = modal.querySelector(".new-project-dialog__actions")!;
    expect([...actions.children]).toEqual([settingsButton(modal), closeButton(modal)]);
  });
});

describe("the keys, drawn as the menus' hints", () => {
  it("are plain text, in the rows and beside Tab Order: no `.pill`, and none is a button", () => {
    const { modal } = opened();
    const keys = [...modal.querySelectorAll(".shortcuts__key")];
    // One for each key of each command (Search has two), and Tab and Shift+Tab.
    expect(keys).toHaveLength(glanceAt("editor").reduce((count, section) => count + section.rows.reduce((sum, row) => sum + row.chords.length, 0), 0) + 2);
    expect(keys.map((key) => key.textContent)).toEqual(expect.arrayContaining(["[Ctrl + S]", "[Tab]", "[Shift + Tab]"]));
    for (const key of keys) {
      expect(key.className, key.textContent!).toBe("shortcuts__key");
      expect(key.tagName).toBe("SPAN");
      expect(key.children).toHaveLength(0);
    }
    expect(modal.querySelector(".pill")).toBeNull();
  });

  it("take the dim of the menus' own hints, with no background, edge or height of a pill", () => {
    const sheet = css("shortcuts.css");
    const key = rule(sheet, ".shortcuts__key");
    expect(key).toContain("color: var(--colour-faint)");
    expect(rule(css("menus.css"), ".drop-menu__hint")).toContain("color: var(--colour-faint)");
    expect(key).not.toMatch(/background|border|height|padding|radius/);
    // Nothing of the pill anywhere in the dialog's sheet.
    expect(sheet).not.toMatch(/\.pill|--size-pill|--radius-float|--colour-border-strong/);
  });

  it("set each row a menu row tall, one straight after the next", () => {
    const sheet = css("shortcuts.css");
    expect(rule(sheet, ".shortcuts__row")).toContain("height: var(--size-row)");
    expect(rule(css("menus.css"), ".drop-menu__item")).toContain("height: var(--size-row)");
    expect(rule(sheet, ".shortcuts__rows")).not.toContain("gap");
    expect(css("tokens.css")).not.toContain("--space-shortcuts-rows");
    // 24px from one row to the next, where it was a 32px pill and a 10px gap.
    expect(px("--size-row")).toBe(24);
    expect(px("--size-row")).toBeLessThan(px("--size-pill") + px("--space-snug"));
  });

  it("sit further from their names than before", () => {
    expect(rule(css("shortcuts.css"), ".shortcuts__row")).toContain("gap: var(--space-shortcuts-key)");
    expect(css("tokens.css")).toContain("--space-shortcuts-key: var(--space-loose);");
    // Was --space-panel, 12px.
    expect(px("--space-loose")).toBeGreaterThan(px("--space-panel"));
  });
});

describe("the dialog", () => {
  it("is named for a screen reader and titled for the workspace, the columns and the two buttons under it", () => {
    const { modal } = opened();
    expect(modal.getAttribute("aria-label")).toBe("Hotkeys: Editor");
    expect(modal.classList.contains("new-project-dialog")).toBe(true);
    expect([...modal.firstElementChild!.children].map((child) => child.className)).toEqual([
      "new-project-dialog__label shortcuts__title",
      "shortcuts__columns",
      "new-project-dialog__actions shortcuts__actions",
    ]);
    expect(rule(css("shortcuts.css"), ".shortcuts__title")).toContain("font-size: var(--size-label)");
  });

  it("opens with nothing focused: the dialog itself holds the focus", () => {
    const { modal } = opened();
    expect(document.activeElement).toBe(modal);
  });

  it("has two buttons, All Hotkeys in Settings and Close [Esc], and Tab reaches them in that order", () => {
    const { modal } = opened();
    expect([...modal.querySelectorAll("button")]).toEqual([settingsButton(modal), closeButton(modal)]);
    expect(settingsButton(modal).textContent).toContain("All Hotkeys in Settings");
    expect(closeButton(modal).textContent).toContain("[Esc]");
    press("Tab");
    expect(document.activeElement).toBe(settingsButton(modal));
    press("Tab");
    expect(document.activeElement).toBe(closeButton(modal));
  });

  it("opens Settings at Hotkeys from All Hotkeys in Settings, once it has closed", () => {
    const { modal, openSettings, closed } = opened();
    settingsButton(modal).click();
    expect(modal.isConnected).toBe(false);
    expect(openSettings).toHaveBeenCalledOnce();
    // Settings is handed what to do when it closes.
    expect(closed).not.toHaveBeenCalled();
    openSettings.mock.calls[0]![0]();
    expect(closed).toHaveBeenCalledOnce();
  });

  it("closes on Escape and on Close", () => {
    const first = opened();
    escape(first.modal);
    expect(first.closed).toHaveBeenCalledOnce();
    expect(first.modal.isConnected).toBe(false);
    const second = opened();
    closeButton(second.modal).click();
    expect(second.closed).toHaveBeenCalledOnce();
  });

  it("toggles: open, then closed again; and never over another dialog", () => {
    const into = document.createElement("div");
    document.body.append(into);
    const options = { workspace: EDITOR, openSettings: vi.fn(), closed: vi.fn() };
    expect(toggleHotkeysDialog(into, options)).toBe(true);
    expect(into.querySelector("dialog.shortcuts[open]")).not.toBeNull();
    expect(toggleHotkeysDialog(into, options)).toBe(true);
    expect(into.querySelector("dialog.shortcuts")).toBeNull();
    const other = document.createElement("dialog");
    into.append(other);
    other.showModal();
    expect(toggleHotkeysDialog(into, options)).toBe(false);
    expect(into.querySelector("dialog.shortcuts")).toBeNull();
  });
});

describe("View ▸ Hotkeys", () => {
  it("is in the View menu with Ctrl+K, in its own group, and runs the toggle", () => {
    const keyboardShortcuts = vi.fn();
    const host = { keyboardShortcuts, spellcheckOn: () => false, view: () => undefined } as unknown as CommandHost;
    const view = editorMenus(host)["View"]!;
    const item = view.find((entry) => "label" in entry && entry.label === "Show Hotkeys…");
    expect(hintNow(item as MenuItem)).toBe("[Ctrl + K]");
    expect(view[view.indexOf(item!) - 1]).toEqual({ divider: true });
    // The application answers its key, wherever focus is: the Editor only offers the item.
    expect(commandById("keyboard-shortcuts")).toMatchObject({ keys: "elsewhere", menu: { name: "View", group: "shortcuts" } });
    (item as { act: () => void }).act();
    expect(keyboardShortcuts).toHaveBeenCalledOnce();
  });

  it("shows the writer's own key for it in the menu, set once for every workspace", () => {
    useKeyBindings({ "keyboard-shortcuts": [{ key: "h", alt: true }] });
    const host = { keyboardShortcuts: vi.fn(), spellcheckOn: () => false, view: () => undefined } as unknown as CommandHost;
    const item = editorMenus(host)["View"]!.find((entry) => "label" in entry && entry.label === "Show Hotkeys…");
    expect(hintNow(item as MenuItem)).toBe("[Alt + H]");
  });
});

describe("on Home", () => {
  it("Ctrl+K is no letter of Home's: the application answers it (`main.ts`), with the keys that are everyone's", () => {
    const into = document.createElement("div");
    document.body.append(into);
    const drawn = renderHome(into, { onNewProject: vi.fn(), onOpenProject: vi.fn(), onQuit: vi.fn() });
    const ctrlK = { key: "k", altKey: false, ctrlKey: true, metaKey: false };
    expect(answerKey(ctrlK, { dialogOpen: false, gestures: drawn.gestures, navigate: drawn.navigate })).toBe(false);
    const main = readFileSync(join(root, "app", "src", "main.ts"), "utf8");
    expect(main).toMatch(/GLOBAL_KEYS\.matches\(HOTKEYS_KEY, event\)/);
    expect(main).toMatch(/toggleHotkeysDialog\(document\.body/);
  });

  it("is opened by the application alone: the shell and main.ts, never a workspace", () => {
    const shell = readFileSync(join(root, "app", "src", "shell", "shell.ts"), "utf8");
    expect(shell).toMatch(/toggleHotkeysDialog\(/);
    for (const workspace of ["editor/editor.ts", "notes/notes.ts", "plan/plan.ts"]) {
      const source = readFileSync(join(root, "app", "src", "workspaces", workspace), "utf8");
      expect(source, workspace).not.toMatch(/HotkeysDialog/);
    }
  });
});

describe("one page, nothing scrolled, in the app's window", () => {
  /** The default window (`src-tauri/tauri.conf.json`). */
  const conf = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8")) as {
    app: { windows: { width: number; height: number }[] };
  };
  const appWindow = conf.app.windows[0]!;

  /** The packed size from the tokens, for the Editor, the tallest of the glances: jsdom lays nothing out. */
  const packed = () => {
    const frame = (px("--space-vast") + px("--rule-thin")) * 2;
    const columns = px("--space-vast") + px("--space-loose");
    const width = px("--measure-shortcuts-column") * 2 + columns * 2 + px("--rule-thin") + frame;
    const label = px("--size-caption") * leadingTight();
    const section = (rows: number): number => label + px("--space-tight") + rows * px("--size-row");
    const sections = glanceAt("editor");
    // The screenplay's keys are followed by its Tab order: one blank row; Next and Previous; one blank row; a row for each type.
    const tabOrder = px("--space-loose") + px("--size-row") * 2 + px("--space-loose") + TAB_CYCLE.length * px("--size-row");
    const tall = (one: KeyGroup): number => section(one.rows.length) + (one.glance === undefined ? 0 : tabOrder);
    const column = (groups: readonly KeyGroup[]): number => groups.reduce((sum, one, at) => sum + (at === 0 ? 0 : px("--space-loose")) + tall(one), 0);
    const [leftColumn, rightColumn] = columnsOf(sections);
    const left = column(leftColumn!);
    const right = column(rightColumn!);
    const title = px("--size-label") * leadingTight() + px("--space-roomy");
    const actions = px("--space-dialog-actions") + px("--size-row");
    const height = frame + title + Math.max(left, right) + actions;
    return { width, height, left, right };
  };

  it("is the window the app opens at", () => {
    expect([appWindow.width, appWindow.height]).toEqual([1100, 820]);
  });

  it("packs inside 1100 by 820 with room to spare, as wide as it was", () => {
    // Editor: 17 keys of its own; the screenplay's 7 and the Tab order; Everywhere's 10, run on across both columns.
    expect(glanceAt("editor").map((one) => [one.heading, one.rows.length])).toEqual([
      ["Editor", 17],
      ["Screenplay", 7],
      // Home, Save, Previous and Next Workspace, Undo, Redo and Hotkeys, and a tab's key for each workspace.
      ["Everywhere", 7 + WORKSPACES.length],
    ]);
    expect(packed().width).toBe(891);
    // Was 675.6 when the list was the Editor's own, in File, Edit, View and Writing. Then the left column was
    // the Editor's 9 and Everywhere's 10 (523.2), the right the screenplay's 7 and the Tab order (429.6), and
    // the title adds a label's line and the form's gap (32.9): 82 + 32.9 + 523.2 + 44 = 682.1.
    // Up Five Lines and Down Five Lines (were Scroll Up and Down) made it 571.2 on the left, 730.1 high.
    // The side panels' five rows and Comments (2026-12-05) would have made the left 715.2 and the glance 874.1
    // high, past the window; so Everywhere now runs on into the right column. Left: the Editor's 17 and 5 of
    // Everywhere's (21.6 + 408 + 24 + 21.6 + 120 = 595.2); right: the screenplay's 7, the Tab order, and
    // Everywhere's other 5 (429.6 + 24 + 21.6 + 120 = 595.2); 82 + 32.9 + 595.2 + 44 = 754.1 high.
    expect(packed().left).toBeCloseTo(595.2, 5);
    expect(packed().right).toBeCloseTo(595.2, 5);
    expect(packed().height).toBeCloseTo(754.1, 5);
    expect(packed().width + px("--space-loose") * 2).toBeLessThanOrEqual(appWindow.width);
    expect(packed().height + px("--space-loose") * 2).toBeLessThanOrEqual(appWindow.height);
  });

  it("has a wider margin than the other dialogs, and nothing inside scrolls", () => {
    const sheet = css("shortcuts.css");
    expect(rule(sheet, ".new-project-dialog.shortcuts")).toContain("padding: var(--space-shortcuts-edge)");
    expect(sheet).not.toMatch(/overflow/);
    const frame = rule(sheet, ".new-project-dialog.shortcuts");
    expect(frame).toContain("max-width: 100%");
    expect(frame).toContain("max-height: 100%");
  });

  it("dresses it as the other dialogs: their frame, label and buttons", () => {
    const { modal } = opened();
    expect(modal.querySelector(".shortcuts__label")!.classList.contains("new-project-dialog__label")).toBe(true);
    for (const button of buttons(modal)) expect(button.classList.contains("dialog-action")).toBe(true);
  });
});
