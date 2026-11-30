/**
 * Draft Tree… (File menu): every draft the project has, drawn as a map of the
 * lineage it is (ADR-0002, amended 2026-11-26 and 2026-11-29), to read a
 * locked one or move to another open one.
 *
 * The trunk runs left to right — 1, its revisions 1.1 and 1.2 stepping on from
 * it, 2, 3 — and ends in its open draft. A branch (2a, 2b) forks below the
 * draft it leaves and runs on to its own open draft. Lines join each node to
 * the one before it (`draftMap`).
 *
 * **A node says only its name and its mark**: `1`, `1.1`, `2a`, with the Lock
 * for a locked draft and a gold ring for an open one. The one open draft being
 * written in has its ring filled, and *You are here* beside it (amended
 * 2026-11-29). A node's note and the day it was locked are in a small card of
 * Write-ist's own that comes up beside it on hover or focus: its name, its
 * note, its day, and nothing else.
 *
 * - **A locked draft** opens on the paper to be read, never changed.
 * - **An open draft** becomes the one written in; the one before it is saved
 *   first, and stays open.
 * - **Lock this Draft…** locks the open draft being written in.
 *
 * Write-ist's own dialog (ADR-0034), as the others are: a modal `<dialog>`,
 * Esc closes, and nothing can be pressed twice while the disk is answering.
 * **Nothing is focused when it opens**, so no card is up; the first arrow goes
 * to the open draft being written in. On the map, Left and Right walk a line —
 * back from a branch's first draft to the one it left — Down goes to a draft's
 * branches and Up comes back, and Enter opens the node. Tab goes from the map to the buttons (`dialogKeys`).
 * A map bigger than the dialog scrolls, without a bar, and keeps the node the
 * keys are on in view.
 */
import { ChevronLeft, createElement, Lock, type IconNode } from "lucide";
import { draftMap, type DraftMap, type Drafts, type LockedDraft, type MapNode, type OpenDraft } from "../../../../src/project/drafts.ts";
import { dialogAction } from "../../screens/dialog-action.ts";
import { dialogKeys } from "../../screens/dialog-keys.ts";
import { element } from "../../screens/element.ts";
import { trouble } from "../../screens/trouble.ts";

export interface DraftTreeOptions {
  readonly drafts: Drafts;
  /** The open draft being written in. */
  readonly live: OpenDraft;
  /** The locked draft on the paper, if one is being read. */
  readonly reading: string | undefined;
  /** Read a locked draft. Words for the writer when it could not be; nothing when it was, and the tree closes. */
  readonly read: (draft: LockedDraft) => Promise<string | undefined>;
  /** Write in an open draft, the same way. */
  readonly moveTo: (open: OpenDraft) => Promise<string | undefined>;
  /** Open Lock this Draft… for the open draft, once the tree has closed; `undefined` when it cannot be. */
  readonly lock: (() => void) | undefined;
  readonly closed: () => void;
}

/** A lock's day as the writer reads it: `Nov 20, 2026`. */
export function dayWords(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * What a node says on the map: a locked draft's name, and an open draft's only
 * before its first lock, when it is called by that lock's name (`1`, `2b`).
 * After that an open draft is the dot at the end of its line.
 */
export function nodeName(node: MapNode): string {
  if (node.kind === "locked") return node.draft.name;
  return node.after === undefined ? node.first : "";
}

/**
 * The node's card: its name, its note and the day it was locked — always the
 * three lines, a missing one left empty rather than filled with words, so every
 * card has the same rhythm. An open draft has only its name.
 */
export function nodeDetails(node: MapNode): { title: string; note: string; day: string } {
  if (node.kind === "locked") return lockedDetails(node.draft);
  return { title: `Open draft${node.after === undefined ? ` ${node.first}` : ""}`, note: "", day: "" };
}

/** A locked draft's card, here and on the pill beside the workspace bar: its name, its note and the day. */
export function lockedDetails(draft: LockedDraft): { title: string; note: string; day: string } {
  return { title: `Draft ${draft.name}`, note: draft.note ?? "", day: draft.locked === undefined ? "" : `Locked ${dayWords(draft.locked)}` };
}

/** Which way an arrow key goes on the map. */
export type Way = "left" | "right" | "up" | "down";

/**
 * The node an arrow goes to from `from`, or `undefined` when there is none and
 * the key is left to the dialog. Left and Right run along a line, Left from a
 * branch's first draft going back to the draft it left; Down goes to the
 * nearest branch from a draft, and from a branch to the next branch below it
 * from the same draft; Up comes back the same way.
 */
export function mapStep(map: DraftMap, from: number, way: Way): number | undefined {
  const node = map.nodes[from]!;
  const sameLine = map.nodes.map((each, at) => ({ each, at })).filter(({ each }) => each.line === node.line);
  const along = sameLine.findIndex(({ at }) => at === from);
  const origin = (line: string): number | undefined => {
    const first = map.nodes.findIndex((each) => each.line === line);
    return map.links.find((link) => link.to === first && map.nodes[link.from]!.row !== map.nodes[first]!.row)?.from;
  };
  /** The lines leaving the node at `at`, nearest first. */
  const branchesOf = (at: number): string[] =>
    map.links
      .filter((link) => link.from === at && map.nodes[link.to]!.row !== map.nodes[at]!.row)
      .map((link) => map.nodes[link.to]!)
      .sort((a, b) => a.row - b.row)
      .map((first) => first.line);
  /** The node on `line` nearest the column the keys are in. */
  const nearestOn = (line: string): number => {
    let best: number | undefined;
    map.nodes.forEach((each, at) => {
      if (each.line !== line) return;
      if (best === undefined || Math.abs(each.column - node.column) < Math.abs(map.nodes[best]!.column - node.column)) best = at;
    });
    return best!;
  };

  if (way === "right") return sameLine[along + 1]?.at;
  if (way === "left") return along > 0 ? sameLine[along - 1]!.at : origin(node.line);
  const below = node.kind === "locked" ? branchesOf(from) : [];
  if (way === "down" && below.length > 0) return nearestOn(below[0]!);
  const left = origin(node.line);
  if (left === undefined) return undefined;
  const siblings = branchesOf(left);
  const sibling = siblings[siblings.indexOf(node.line) + (way === "down" ? 1 : -1)];
  if (sibling !== undefined) return nearestOn(sibling);
  return way === "up" ? left : undefined;
}

const WAYS: Readonly<Record<string, Way>> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

export function openDraftTree(into: HTMLElement, options: DraftTreeOptions): HTMLDialogElement {
  const map = draftMap(options.drafts);
  let working = false;
  /** Set when the tree closes for Lock this Draft…, which opens once it has gone. */
  let thenLock = false;

  const problem = element("div", { className: "new-project__problem" });
  const say = (words: string | undefined): void => problem.replaceChildren(...(words === undefined ? [] : [trouble(words)]));

  const close = dialogAction("Close", "Esc", "button");
  const lock = dialogAction("Lock this Draft…", undefined, "button");
  lock.disabled = options.lock === undefined;

  /** The node of the open draft being written in: You are here, and where the first arrow goes. */
  let here: HTMLButtonElement | undefined;
  const buttons: HTMLButtonElement[] = map.nodes.map((node) => drawNode(node));

  function drawNode(node: MapNode): HTMLButtonElement {
    const live = node.kind === "open" && node.open.file === options.live.file;
    const mark =
      node.kind === "locked"
        ? icon(Lock)
        : element("span", { className: `draft-tree__dot${live ? " draft-tree__dot--live" : ""}`, ariaHidden: "true" });
    const name = nodeName(node);
    // Drawn beside the node, outside its box, so the node stays centred on its cell.
    const youAreHere = live
      ? [element("span", { className: "draft-tree__here", ariaHidden: "true" }, [icon(ChevronLeft, "draft-tree__here-icon"), element("span", { textContent: "You are here" })])]
      : [];
    const button = element(
      "button",
      {
        type: "button",
        className: `draft-tree__node draft-tree__node--${node.kind}${node.kind === "locked" && node.revision ? " draft-tree__node--revision" : ""}`,
        ariaLabel:
          node.kind === "locked"
            ? `Draft ${node.draft.name}, locked`
            : `Open draft${node.after === undefined ? ` ${node.first}` : `, after Draft ${node.after.name}`}${live ? ", writing in it" : ""}`,
      },
      [mark, ...(name === "" ? [] : [element("span", { className: "draft-tree__name", textContent: name })]), ...youAreHere],
    );
    button.style.setProperty("--draft-column", String(node.column));
    button.style.setProperty("--draft-row", String(node.row));
    // Already on the paper: choosing it only goes back to it.
    const onPaper = node.kind === "locked" ? options.reading === node.draft.name : options.reading === undefined && live;
    if (live) {
      button.setAttribute("aria-current", "true");
      here = button;
    }
    button.addEventListener("click", () => void choose(node, onPaper));
    return button;
  }

  const links = map.links.map(({ from, to }) => {
    const [a, b] = [map.nodes[from]!, map.nodes[to]!];
    const line = element("div", { className: `draft-tree__link${a.row === b.row ? "" : " draft-tree__link--fork"}`, ariaHidden: "true" });
    line.style.setProperty("--draft-column", String(a.column));
    line.style.setProperty("--draft-row", String(a.row));
    line.style.setProperty("--draft-span", String(b.column - a.column));
    line.style.setProperty("--draft-drop", String(b.row - a.row));
    return line;
  });

  const drawing = element("div", { className: "draft-tree__map", role: "group", ariaLabel: "Drafts" }, [...links, ...buttons]);
  drawing.style.setProperty("--draft-columns", String(map.columns));
  drawing.style.setProperty("--draft-rows", String(map.rows));
  const scroller = element("div", { className: "draft-tree__scroll" }, [drawing]);

  // --- The card: on hover, else on the node the keys are on ---------------------
  const card = element("div", { className: "draft-tree__card", role: "tooltip", id: "draft-tree-card", hidden: true });
  const body = element("div", { className: "draft-tree__body" }, [scroller, card]);
  let hovered: number | undefined;
  let focused: number | undefined;

  function showCard(): void {
    const at = hovered ?? focused;
    for (const button of buttons) button.removeAttribute("aria-describedby");
    if (at === undefined) {
      card.hidden = true;
      return;
    }
    const { title, note, day } = nodeDetails(map.nodes[at]!);
    card.replaceChildren(
      element("p", { className: "draft-tree__card-title", textContent: title }),
      element("p", { className: "draft-tree__card-note", textContent: note }),
      element("p", { className: "draft-tree__card-day", textContent: day }),
    );
    card.hidden = false;
    buttons[at]!.setAttribute("aria-describedby", card.id);
    // Under the node, or over it when under would leave the dialog; never past its sides.
    const node = buttons[at]!.getBoundingClientRect();
    const frame = body.getBoundingClientRect();
    const dialog = modal.getBoundingClientRect();
    const width = card.offsetWidth;
    card.style.setProperty("--card-x", String(Math.max(0, Math.min(node.left - frame.left, frame.width - width))));
    const above = node.bottom + card.offsetHeight > dialog.bottom;
    card.classList.toggle("draft-tree__card--above", above);
    card.style.setProperty("--card-y", String((above ? node.top : node.bottom) - frame.top));
  }

  /**
   * The map scrolls under the keys, quietly, so the node they are on is in
   * view. Only the map: `scrollIntoView` would move the dialog too.
   */
  function keepInView(button: HTMLButtonElement): void {
    const room = scroller.getBoundingClientRect();
    const node = button.getBoundingClientRect();
    const style = getComputedStyle(scroller);
    const [left, right] = [room.left + (parseFloat(style.paddingLeft) || 0), room.right - (parseFloat(style.paddingRight) || 0)];
    const [top, bottom] = [room.top + (parseFloat(style.paddingTop) || 0), room.bottom - (parseFloat(style.paddingBottom) || 0)];
    if (node.left < left) scroller.scrollLeft -= left - node.left;
    else if (node.right > right) scroller.scrollLeft += node.right - right;
    if (node.top < top) scroller.scrollTop -= top - node.top;
    else if (node.bottom > bottom) scroller.scrollTop += node.bottom - bottom;
  }

  buttons.forEach((button, at) => {
    button.addEventListener("mouseenter", () => {
      hovered = at;
      showCard();
    });
    button.addEventListener("mouseleave", () => {
      if (hovered === at) hovered = undefined;
      showCard();
    });
    button.addEventListener("focus", () => {
      focused = at;
      stop[0] = button;
      keepInView(button);
      showCard();
    });
    button.addEventListener("blur", () => {
      if (focused === at) focused = undefined;
      showCard();
    });
  });
  // The card goes with the map as it scrolls.
  scroller.addEventListener("scroll", () => {
    if (!card.hidden) showCard();
  });

  drawing.addEventListener("keydown", (event) => {
    const way = WAYS[event.key];
    if (way === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const from = buttons.indexOf(event.target as HTMLButtonElement);
    if (from < 0) return;
    const to = mapStep(map, from, way);
    // Nowhere to go on the map: Up and Down are the dialog's, to the buttons.
    if (to === undefined) {
      if (way === "left" || way === "right") event.preventDefault();
      return;
    }
    event.preventDefault();
    buttons[to]!.focus({ preventScroll: true });
  });

  const form = element("form", { className: "new-project-dialog__form" }, [
    body,
    problem,
    element("div", { className: "new-project-dialog__actions" }, [close, lock]),
  ]);
  const modal = element("dialog", { className: "new-project-dialog project-dialog draft-tree", ariaLabel: "Draft Tree" }, [form]);
  /** The map's one stop for Tab, Up and Down: the node the keys were last on. */
  const stop: HTMLButtonElement[] = [here ?? buttons[0]!];
  // Nothing focused yet: the first arrow lands on the node written in. Heard
  // before `dialogKeys`, which would otherwise take it to a row.
  modal.addEventListener("keydown", (event) => {
    if (event.target !== modal || WAYS[event.key] === undefined) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    stop[0]!.focus({ preventScroll: true });
  });
  dialogKeys(modal, [stop, [close, lock]]);

  const settle = (): void => {
    for (const button of [...buttons, close]) button.disabled = working;
    lock.disabled = working || options.lock === undefined;
  };

  async function choose(node: MapNode, onPaper: boolean): Promise<void> {
    if (working) return;
    // Already on the paper: nothing to do but go back to it.
    if (onPaper) {
      modal.close();
      return;
    }
    say(undefined);
    working = true;
    settle();
    const was = modal.ownerDocument.activeElement;
    let wrong: string | undefined;
    try {
      wrong = node.kind === "locked" ? await options.read(node.draft) : await options.moveTo(node.open);
    } finally {
      working = false;
      settle();
    }
    if (wrong === undefined) {
      modal.close();
      return;
    }
    say(wrong);
    if (was instanceof HTMLElement) was.focus();
  }

  form.addEventListener("submit", (event) => event.preventDefault());
  close.addEventListener("click", () => {
    if (!working) modal.close();
  });
  lock.addEventListener("click", () => {
    if (working || options.lock === undefined) return;
    thenLock = true;
    modal.close();
  });
  modal.addEventListener("cancel", (event) => {
    if (working) event.preventDefault();
  });
  modal.addEventListener("close", () => {
    modal.remove();
    options.closed();
    if (thenLock) options.lock?.();
  });

  into.append(modal);
  modal.showModal();
  settle();
  // The dialog itself, not a node: nothing on the map is picked out until the keys go there.
  // `showModal` has already focused the first node, which took the map's stop: put it back.
  modal.focus();
  stop[0] = here ?? buttons[0]!;
  return modal;
}

function icon(node: IconNode, className = "draft-tree__icon"): SVGElement {
  const drawn = createElement(node, { class: className });
  drawn.setAttribute("aria-hidden", "true");
  return drawn;
}
