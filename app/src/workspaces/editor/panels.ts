/**
 * The Editor's side panels (the desk design, §2.2).
 *
 * Two columns beside the paper: formats and menus with the scene list on the
 * left, element types and the search button on the right. They are the
 * Editor's rather than the shell's because what they list — the *Jump to*
 * ranges, the element types — is the surface's vocabulary, which the shell is
 * not allowed to know (ADR-0005). The surface says what is in them (ADR-0046):
 * its element types, its marks, and what the *Jump to* panel is called.
 *
 * **What is wired and what is not.** Bold, italic and underline run the marks
 * the keyboard already runs; an element row sets the type the way Tab does,
 * and Ctrl+1…7 say the same thing from the keyboard. A menu row opens the menu
 * it is handed, dropped through the toolbox (`toolbox.menus.drop`), and a row with none
 * is drawn and does nothing yet. Add comment opens a comment's card over the
 * selection, as Ctrl+M and the right-click menu do (`comment-cards.ts`). A
 * scene in the Scenes list takes the caret to its heading, as Next Scene does.
 */
import { Bold, createElement, Italic, MessageSquareText, PanelLeftOpen, PanelRightOpen, Search, Underline, type IconNode } from "lucide";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { chordHint, drawKeys, dropMenu, keysDrawn, menuChord, element, scrollWindow, type DropMenu, type MenuEntry, type Toolbox } from "../../toolbox/index.ts";
import { FIRST_SURFACE, type HostedSurface } from "../../surfaces/index.ts";
import { commandById, hintOf, tableFor, whenKeyBindingsChange, type Command } from "./commands.ts";
import { jumpToHeading, sceneHeadings, type SceneHeading } from "./scene-jump.ts";
import type { PanelId } from "./panel-toggles.ts";
import { foldOnHover } from "./panel-fold.ts";

/** The three menu rows, and the letter each answers to with Alt held. */
const MENUS: readonly (readonly [string, string])[] = [
  ["File", "f"],
  ["Edit", "e"],
  ["View", "v"],
];

export interface Panels {
  readonly left: HTMLElement;
  readonly right: HTMLElement;
  /** Give the buttons an editor to act on. */
  readonly attach: (view: EditorView) => void;
  /** The manuscript or the selection moved: bring the lists up to date. */
  readonly update: (state: EditorState) => void;
  /** Stop listening for the menus' access keys, and close any menu open. */
  readonly dispose: () => void;
  /** Hide these panels and show the rest; each keeps its room (`panel-toggles.ts`). */
  readonly hide: (hidden: ReadonlySet<PanelId>) => void;
}

function tableEntry(id: string, table: readonly Command[]): Command {
  const found = commandById(id, table);
  if (found === undefined) throw new Error(`The command table has no "${id}".`);
  return found;
}

function icon(node: IconNode): SVGElement {
  const drawn = createElement(node, { class: "panel__icon" });
  drawn.setAttribute("aria-hidden", "true");
  return drawn;
}

function row(label: string, hint: string, extra: Partial<HTMLButtonElement> = {}): HTMLButtonElement {
  return element("button", { type: "button", className: "panel__row", ...extra }, [
    element("span", { textContent: label }),
    element("span", { className: "panel__hint" }, keysDrawn(hint)),
  ]);
}

/** A wheel's line, in pixels, for a wheel that counts in lines. */
const WHEEL_LINE = 16;

/**
 * Whether the list will move if the wheel is left to the webview: only up or
 * down, and only while there is list left that way to scroll to.
 */
export function listTakesWheel(list: HTMLElement, deltaX: number, deltaY: number): boolean {
  if (deltaX !== 0 || deltaY === 0) return false;
  if (deltaY < 0) return list.scrollTop > 0;
  return list.scrollTop + list.clientHeight < list.scrollHeight;
}

/**
 * A wheel over the Scene Selection panel scrolls its list and **never the
 * paper**. Left to the webview where the list will move; otherwise — a list
 * too short to scroll, a list already at its end, the heading, a sideways
 * swipe — the webview is stopped, and any up or down is given to the list.
 * The CSS `overscroll-behavior` stops a scroll that reaches the end part-way.
 */
export function keepWheelIn(list: HTMLElement, event: WheelEvent): void {
  if (listTakesWheel(list, event.deltaX, event.deltaY)) return;
  event.preventDefault();
  const step =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? WHEEL_LINE
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? list.clientHeight
        : 1;
  if (event.deltaY !== 0) list.scrollTop += event.deltaY * step;
}

/**
 * @param menus The items of each menu row, by its name. A row that is not
 *   here has no menu yet.
 * @param drop How a menu row drops its menu: the toolbox's (`toolbox.menus.drop`).
 * @param jumpTo The *Jump to* list the Scenes panel shows: the toolbox's
 *   (`toolbox.jumpTo`). Without it, the scenes are read off the paper.
 * @param surface The surface the Editor hosts (ADR-0046). Default: the first.
 */
export function sidePanels(
  openSearch: () => void = () => {},
  menus: Readonly<Record<string, readonly MenuEntry[]>> = {},
  addComment: () => void = () => {},
  drop: Toolbox["menus"]["drop"] = dropMenu,
  jumpTo?: () => readonly SceneHeading[],
  surface: HostedSurface = FIRST_SURFACE,
): Panels {
  const table = tableFor(surface);
  const ranges = (doc: EditorState["doc"]): readonly SceneHeading[] => jumpTo?.() ?? sceneHeadings(doc, surface.jumpTo.startsRange);
  let view: EditorView | undefined;
  const openMenus: DropMenu[] = [];
  // A click must not take focus from the page: the selection is what the
  // button acts on.
  const acts = (button: HTMLElement, act: (view: EditorView) => void): void => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      if (view === undefined) return;
      act(view);
      view.focus();
    });
  };

  const format = (label: string, node: IconNode, mark?: "bold" | "italic" | "underline"): HTMLButtonElement => {
    const button = element("button", { type: "button", className: "panel__format", ariaLabel: label }, [icon(node)]);
    if (mark === undefined) {
      // Add comment. The selection stays on the paper for it to cover, and the
      // card it opens takes the keys, so this hands nothing back.
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", addComment);
    } else {
      const command = surface.elements.toggleMark(mark);
      acts(button, (editor) => void command(editor.state, editor.dispatch));
    }
    return button;
  };

  const formats = element("section", { className: "panel", ariaLabel: "Formats and menus" }, [
    element("div", { className: "panel__formats" }, [
      format("Bold", Bold, "bold"),
      format("Italic", Italic, "italic"),
      format("Underline", Underline, "underline"),
      format("Add comment", MessageSquareText),
    ]),
    ...MENUS.map(([label, access]) => {
      const trigger = row(label, chordHint(menuChord(access)));
      const items = menus[label];
      if (items === undefined) return trigger;
      const opened = drop(trigger, { label, access, items });
      openMenus.push(opened);
      return opened.anchor;
    }),
  ]);

  const sceneList = element("ul", { className: "panel__scenes" });
  // Choosing a scene takes the caret to the end of its heading, centred in the window. Its
  // place is read when it is chosen: the list is redrawn only when the headings'
  // words change, and their places move with every edit above them.
  sceneList.addEventListener("mousedown", (event) => event.preventDefault());
  sceneList.addEventListener("click", (event) => {
    const chosen = event.target instanceof Element ? event.target.closest(".panel__scene") : null;
    if (chosen === null || view === undefined) return;
    const heading = ranges(view.state.doc)[[...sceneList.children].indexOf(chosen)];
    if (heading !== undefined) jumpToHeading(view, heading.end);
  });
  // No scrollbar: Open Project's chevrons say there is more above or below
  // (`scrollWindow`), kept right by the list's own scrolling, however it moved.
  const sceneWindow = scrollWindow(sceneList, "panel__scenes-window");
  // *Jump to*'s panel, by the surface's name for it: Scenes.
  const scenes = element("section", { className: "panel panel--scenes", ariaLabel: surface.jumpTo.title }, [
    element("h2", { className: "panel__heading", textContent: surface.jumpTo.title }),
    sceneWindow.window,
  ]);
  scenes.addEventListener("wheel", (event) => keepWheelIn(sceneList, event), { passive: false });

  // The rows that show a command's key, drawn again when the writer changes one.
  const hinted: [HTMLElement, Command][] = [];
  const stopHearingKeys = whenKeyBindingsChange(() => {
    for (const [button, command] of hinted) drawKeys(button.querySelector(".panel__hint")!, hintOf(command) ?? "");
  });
  const typeRows = new Map<string, HTMLButtonElement>();
  const types = element(
    "section",
    { className: "panel", ariaLabel: "Element types" },
    surface.elements.numbered.map((type) => {
      // The label and the key are the surface's command's (`element-…`), so
      // the row says the key Ctrl+1…7 answer, the writer's own included.
      const entry = tableEntry(`element-${type.id}`, table);
      const button = row(entry.label, hintOf(entry) ?? "");
      hinted.push([button, entry]);
      const command = surface.elements.setType(type.id);
      acts(button, (editor) => void command(editor.state, editor.dispatch));
      typeRows.set(type.id, button);
      return button;
    }),
  );

  const searchEntry = tableEntry("search", table);
  const search = row(searchEntry.label, hintOf(searchEntry) ?? "");
  hinted.push([search, searchEntry]);
  search.prepend(icon(Search));
  search.classList.add("panel__row--search");
  // The dialog takes focus itself, so unlike `acts` this hands it back nothing.
  search.addEventListener("mousedown", (event) => event.preventDefault());
  search.addEventListener("click", openSearch);
  const searchPanel = element("section", { className: "panel", ariaLabel: "Search" }, [search]);

  let listed = "";
  let current: HTMLElement | undefined;
  const update = (state: EditorState): void => {
    // The scene headings Previous and Next Scene visit. Redrawn only when the
    // list is not the one drawn.
    const headings = ranges(state.doc).map((heading) => heading.text);
    const key = JSON.stringify(headings);
    if (key !== listed) {
      listed = key;
      sceneList.replaceChildren(
        ...headings.map((text) => element("li", { className: "panel__scene", textContent: text })),
      );
      sceneWindow.hint();
    }

    const type = surface.elements.typeAt(state);
    const next = type === undefined ? undefined : typeRows.get(type);
    if (next !== current) {
      current?.removeAttribute("aria-current");
      next?.setAttribute("aria-current", "true");
      current = next;
    }
  };

  const byId: Readonly<Record<PanelId, HTMLElement>> = { formats, "jump-to": scenes, elements: types, search: searchPanel };
  for (const [id, panel] of Object.entries(byId)) panel.dataset["panel"] = id;

  // Each column's strip, while folded, says the panels are there and the pointer brings them out (`panels.css`).
  const foldHint = (node: IconNode): SVGElement => {
    const drawn = createElement(node, { class: "desk__fold-hint" });
    drawn.setAttribute("aria-hidden", "true");
    return drawn;
  };
  const left = element("aside", { className: "desk__column desk__column--left" }, [formats, scenes]);
  const right = element("aside", { className: "desk__column desk__column--right" }, [types, searchPanel]);
  left.append(foldHint(PanelLeftOpen));
  right.append(foldHint(PanelRightOpen));
  const stopFolding = [foldOnHover(left, "left"), foldOnHover(right, "right")];

  return {
    left,
    right,
    attach: (editor) => {
      view = editor;
    },
    update,
    dispose: () => {
      stopHearingKeys();
      stopFolding.forEach((stop) => stop());
      openMenus.forEach((opened) => opened.dispose());
    },
    hide: (hidden) => {
      for (const [id, panel] of Object.entries(byId) as [PanelId, HTMLElement][]) panel.classList.toggle("panel--hidden", hidden.has(id));
    },
  };
}
