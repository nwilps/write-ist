// @vitest-environment jsdom
/**
 * **A Mac's key symbols are Lucide icons** (Noah's choice, 2026-12-06; every
 * icon in Write-ist is Lucide's, ADR-0035).
 *
 * The hints were text in the interface's font, which drew ⌃ as a caret: the
 * side panel's File row read `[^⌥F]`. Now each symbol (⌘ ⌥ ⇧ ⌃ ↩ ⇥ ⌫ ⌦ and the
 * arrows) is its icon, with the symbol kept as text beside it for a screen
 * reader only, so what the hint says is unchanged.
 */
import { ArrowBigUp, ChevronUp, Command, Option, type IconNode } from "lucide";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keysDrawn } from "../../app/src/screens/drawn.ts";
import { chordHint, chordName, keyName, menuChord, useKeyboard } from "../../app/src/screens/shortcuts.ts";
import { fakeEngine } from "../support/spell-engine.ts";

vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
const { WORKSPACES } = await import("../../app/src/workspaces/registry.ts");
const { glanceAt, listedHotkeys, offerWorkspaces } = await import("../../app/src/shell/hotkeys.ts");
const { COMMANDS, hintsOf } = await import("../../app/src/workspaces/editor/commands.ts");
const { openHotkeysDialog } = await import("../../app/src/screens/hotkeys-dialog.ts");

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
};

/** A hint as drawn, in a span of its own. */
function drawn(text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.append(...keysDrawn(text));
  return span;
}

/** Which Lucide icon an `<svg>` is: its paths' drawing. */
const drawing = (svg: SVGElement): string => [...svg.querySelectorAll("path")].map((path) => path.getAttribute("d")).join(" ");
/** The drawing a Lucide icon has. */
const drawingOf = (node: IconNode): string =>
  node
    .filter(([tag]) => tag === "path")
    .map(([, attributes]) => attributes.d)
    .join(" ");

/** The text a sighted reader sees: everything but what is kept for a screen reader. */
function seen(within: Element): string {
  const copy = within.cloneNode(true) as Element;
  for (const said of copy.querySelectorAll(".key-glyph__said")) said.remove();
  return copy.textContent ?? "";
}

/** Every hint a Mac shows: each command's, each Settings ▸ Hotkeys row's, each View ▸ Hotkeys row's, and the menus'. */
function everyMacHint(): string[] {
  const hints = [
    ...COMMANDS.flatMap((command) => hintsOf(command)),
    ...listedHotkeys().flatMap((row) => row.defaults.map(chordName)),
    ...WORKSPACES.flatMap((workspace) => glanceAt(workspace.id)).flatMap((group) => group.rows.flatMap((row) => row.chords.map(chordHint))),
    ...["f", "e", "v"].map((access) => chordHint(menuChord(access))),
    `[${keyName("Enter")}]`,
    `${keyName("Enter")} jump`,
  ];
  return [...new Set(hints)];
}

describe("on a Mac", () => {
  beforeEach(() => {
    useKeyboard("mac");
    offerWorkspaces(WORKSPACES);
  });
  afterEach(() => {
    useKeyboard("other");
    document.body.replaceChildren();
  });

  it("draws Redo's ⇧⌘Z as two icons and a Z, and still says ⇧⌘Z", () => {
    const hint = drawn("[⇧⌘Z]");
    const icons = [...hint.querySelectorAll("svg")];
    expect(icons).toHaveLength(2);
    expect(icons.map(drawing)).toEqual([drawingOf(ArrowBigUp), drawingOf(Command)]);
    expect(icons.every((icon) => icon.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(seen(hint)).toBe("[Z]");
    expect(hint.textContent).toBe("[⇧⌘Z]");
  });

  it("draws the File menu's ⌃ as Lucide's chevron, not the font's caret", () => {
    const hint = drawn(chordHint(menuChord("f")));
    expect(hint.textContent).toBe("[⌃⌥F]");
    expect([...hint.querySelectorAll("svg")].map(drawing)).toEqual([drawingOf(ChevronUp), drawingOf(Option)]);
  });

  it("leaves no key symbol as text in any hint a Mac shows: only letters, digits and words are seen", () => {
    const hints = everyMacHint();
    expect(hints.length).toBeGreaterThan(50);
    expect(hints.some((hint) => hint.includes("⌘"))).toBe(true);
    for (const hint of hints) expect(seen(drawn(hint)), hint).toMatch(/^[\x20-\x7e]*$/);
  });

  it("View ▸ Hotkeys draws its keys as icons", () => {
    const into = document.createElement("div");
    document.body.append(into);
    const modal = openHotkeysDialog(into, { workspace: { id: "editor", name: "Editor" }, openSettings: vi.fn(), closed: vi.fn() });
    const keys = [...modal.querySelectorAll(".shortcuts__key")];
    expect(keys.some((key) => key.textContent === "[⌘K]" && key.querySelector("svg") !== null && drawing(key.querySelector("svg")!) === drawingOf(Command))).toBe(true);
    for (const key of keys) expect(seen(key)).toMatch(/^[\x20-\x7e]*$/);
  });
});

describe("on every other keyboard", () => {
  it("leaves the hint as the text it was, with no icon", () => {
    const hint = drawn("[Ctrl + Shift + M]");
    expect(hint.querySelector("svg")).toBeNull();
    expect(hint.childNodes).toHaveLength(1);
    expect(hint.textContent).toBe("[Ctrl + Shift + M]");
  });
});
