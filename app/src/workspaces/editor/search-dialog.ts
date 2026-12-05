/**
 * The search dialog (the desk design, §2.5): a field over the paper, the
 * matches listed under it, Enter to jump.
 *
 * This file draws and listens; what a match *is* comes from
 * `src/screenplay/search.ts`, and where the caret goes is the Editor's — it is
 * handed `jump`. Nothing here is on the keystroke path of writing: a search
 * runs when the writer types in *this* field.
 *
 * **Every key stays inside the dialog.** The window answers Escape by closing
 * the project (`main.ts`), so an Escape that reached it would throw the writer
 * out of their screenplay for dismissing a search.
 *
 * **Search commands** (2026-12-05; `src/search-commands.ts`): a prefix it is
 * handed, a colon, and the rest searched that command's way. While one is
 * typed its label shows under the field, quietly; a command that reads a name
 * offers the names that fit, and Tab takes the first. Anything else in the
 * box, colons and all, is searched as it always was.
 */
import { createElement, ArrowUpDown, ListFilter, Search } from "lucide";
import type { Node as EditorNode } from "prosemirror-model";
import { commandTyped, nameRead, namesOffered, type SearchCommand } from "../../../../src/search-commands.ts";
import type { Findings, FoundText as Match } from "../../../../src/surface.ts";
import { FIRST_SURFACE, type HostedSurface } from "../../surfaces/index.ts";
import { element, overlayFocus } from "../../toolbox/index.ts";

export interface SearchDialog {
  readonly close: () => void;
}

export interface SearchDialogOptions {
  /** The manuscript as it is now, read when the query changes. */
  readonly doc: () => EditorNode;
  /** The 1-based page of a manuscript element, if it is on one. */
  readonly pageOf: (manuscriptElement: number) => number | undefined;
  /** Put the caret on a match. The dialog closes itself afterwards. */
  readonly jump: (match: Match) => void;
  /** Which text is searched is the surface's (`Surface.find`, ADR-0046). Default: the first surface's. */
  readonly find?: HostedSurface["find"];
  /** The search commands it understands: the Editor's and the surface's (`searchCommandsFor`). None: plain text only. */
  readonly commands?: readonly SearchCommand[];
  /** The dialog is gone, however it went. */
  readonly closed: () => void;
}

/** How much of a long line is kept before the match, so the match is on screen. */
const LEAD = 36;

export function openSearch(into: HTMLElement, options: SearchDialogOptions): SearchDialog {
  const query = element("input", {
    className: "search__query",
    type: "text",
    placeholder: "Search…",
    spellcheck: false,
    autocomplete: "off",
    ariaLabel: "Search the screenplay",
  });
  query.setAttribute("role", "combobox");
  query.setAttribute("aria-controls", "search-results");
  query.setAttribute("aria-expanded", "false");

  const count = element("p", { className: "search__count" });
  const list = element("ul", { className: "search__results", id: "search-results", role: "listbox" });
  const footer = element("p", { className: "search__footer" }, [
    element("span", { className: "search__footer-item" }, [
      icon(ArrowUpDown),
      element("span", { textContent: "move" }),
    ]),
    element("span", { className: "search__footer-item", textContent: "Enter jump" }),
    element("span", { className: "search__footer-item", textContent: "Esc close" }),
  ]);
  count.hidden = list.hidden = footer.hidden = true;
  // The command being typed, said under the field: its label, the name it read, the names on offer.
  const commandSaid = element("span", { className: "search__command-label" });
  const commandOffer = element("span", { className: "search__command-offer" });
  const commandLine = element("p", { className: "search__command", ariaLive: "polite" }, [icon(ListFilter), commandSaid, commandOffer]);
  commandLine.hidden = true;

  const panel = element("div", { className: "search__panel" }, [
    element("div", { className: "search__field" }, [
      icon(Search),
      query,
      element("span", { className: "search__hint", textContent: "[Esc]" }),
    ]),
    commandLine,
    count,
    list,
    footer,
  ]);
  const backdrop = element("div", { className: "search", role: "dialog", ariaModal: "true", ariaLabel: "Search" }, [
    panel,
  ]);

  let matches: readonly Match[] = [];
  let chosen = 0;
  let done = false;
  /** A name the box would complete to on Tab, with what it would then hold. */
  let completion: string | undefined;

  const close = (): void => {
    if (done) return;
    done = true;
    backdrop.remove();
    giveBack();
    options.closed();
  };

  const choose = (next: number): void => {
    if (matches.length === 0) return;
    chosen = (next + matches.length) % matches.length;
    list.querySelectorAll("li").forEach((row, index) => {
      row.setAttribute("aria-selected", String(index === chosen));
      if (index === chosen) {
        query.setAttribute("aria-activedescendant", row.id);
        row.scrollIntoView?.({ block: "nearest" });
      }
    });
  };

  const jump = (index: number): void => {
    const match = matches[index];
    if (match === undefined) return;
    close();
    options.jump(match);
  };

  /** What the box finds: a command's way when it starts with one, else as plain text. */
  const findNow = (text: string): { readonly found: Findings; readonly quiet: boolean } => {
    const typed = commandTyped(text, options.commands ?? []);
    completion = undefined;
    if (typed === undefined) {
      commandLine.hidden = true;
      return { found: (options.find ?? FIRST_SURFACE.find)(options.doc(), text), quiet: false };
    }
    const { command, rest } = typed;
    commandLine.hidden = false;
    let label = command.label;
    let offer = "";
    let found: Findings;
    // A name half typed, and nothing after it yet, is not a search that found nothing.
    let naming = false;
    if (command.names !== undefined) {
      const names = command.names();
      const read = nameRead(rest, names);
      const offered = namesOffered(rest, names);
      if (offered.length > 0) {
        completion = `${text.slice(0, text.length - rest.length)}${offered[0]} `;
        offer = `· Tab: ${offered.slice(0, 3).join(", ")}`;
        naming = read.query === "";
      }
      // A name being typed is offered, not said; one typed whole is said, and one not on the list says so.
      if (offered.length === 0 && read.name !== "") label = `${command.label} ${read.name}${read.known ? "" : " (not on the list)"}`;
      found = command.find(options.doc(), read.query, read.name);
    } else {
      found = command.find(options.doc(), rest);
    }
    sayInPlace(commandSaid, label);
    sayInPlace(commandOffer, offer);
    return { found, quiet: command.goes === true || naming };
  };

  const show = (): void => {
    const text = query.value;
    const { found, quiet } = findNow(text);
    matches = found.matches;
    chosen = 0;

    const searching = text !== "";
    count.hidden = list.hidden = footer.hidden = !searching;
    // A command that goes somewhere lists where, and says no count; nor does a name being typed.
    if (quiet) count.hidden = true;
    query.setAttribute("aria-expanded", String(found.total > 0));
    query.removeAttribute("aria-activedescendant");
    if (!searching) {
      list.replaceChildren();
      return;
    }
    count.textContent = countLine(found.total, matches.length);
    list.replaceChildren(
      ...matches.map((match, index) => {
        const page = options.pageOf(match.manuscriptElement);
        const row = element("li", { className: "search__result", id: `search-result-${index}`, role: "option" }, [
          line(match),
          ...(page === undefined ? [] : [element("span", { className: "search__page", textContent: `p. ${page}` })]),
        ]);
        // mousedown rather than click, so the field never loses focus first.
        row.addEventListener("mousedown", (event) => {
          event.preventDefault();
          jump(index);
        });
        return row;
      }),
    );
    footer.hidden = matches.length === 0;
    choose(0);
  };

  query.addEventListener("input", show);
  // Tab takes the name on offer, and the box goes on searching with it.
  query.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || completion === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    query.value = completion;
    show();
  });
  backdrop.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      jump(chosen);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      choose(chosen + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      choose(chosen - 1);
    }
  });
  // The one focus rule (`dialog-focus.ts`): Tab stays on the panel, a press
  // on the veil dismisses it, and the keys go back where they were.
  const giveBack = overlayFocus(backdrop, panel, close);

  into.append(backdrop);
  query.focus();
  return { close };
}

/** Change a line's words in place, never its node (STANDARDS: redraw a control in place). */
function sayInPlace(line: HTMLElement, text: string): void {
  const words = line.firstChild;
  if (words === null) line.append(text);
  else if (words.nodeValue !== text) words.nodeValue = text;
}

/** "7 results", and honest when the list is shorter than the count. */
function countLine(total: number, shown: number): string {
  if (total === 0) return "No results";
  if (total === 1) return "1 result";
  return shown < total ? `${shown} of ${total} results` : `${total} results`;
}

/** The match in its line, the word found marked, a long line cut to fit. */
function line(match: Match): HTMLElement {
  const cut = match.offset > LEAD ? match.offset - LEAD : 0;
  const from = match.offset - cut;
  const text = (cut > 0 ? "…" : "") + match.text.slice(cut);
  const start = from + (cut > 0 ? 1 : 0);
  return element("span", { className: "search__line" }, [
    document.createTextNode(text.slice(0, start)),
    element("mark", { className: "search__match", textContent: text.slice(start, start + match.length) }),
    document.createTextNode(text.slice(start + match.length)),
  ]);
}

function icon(node: Parameters<typeof createElement>[0]): SVGElement {
  const drawn = createElement(node, { class: "search__icon" });
  drawn.setAttribute("aria-hidden", "true");
  return drawn;
}
