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
 * typed its label shows under the field, quietly. Anything else in the box,
 * colons and all, is searched as it always was.
 *
 * **A name being typed after `by:` is offered as a cue is on the paper**
 * (Noah's retest, 2026-12-05): the same names by the same rule
 * (`namesFinishing`), in the same drop-down (`drawChoices`), just below the
 * name in the box. Up and Down move the light, Tab or Enter take the lit name
 * and a space after it, a press on one takes it, and Escape closes the offer
 * first — the dialog only on a second Escape. While an offer shows, Enter is
 * the offer's, not the search's.
 */
import { createElement, ArrowUpDown, ListFilter, Search } from "lucide";
import type { Node as EditorNode } from "prosemirror-model";
import { commandTyped, nameRead, namesOffered, type SearchCommand } from "../../../../src/search-commands.ts";
import type { Findings, FoundText as Match } from "../../../../src/surface.ts";
import { FIRST_SURFACE, type HostedSurface } from "../../surfaces/index.ts";
import { composing, element, keyName, keysDrawn, overlayFocus } from "../../toolbox/index.ts";
import { MOST_OFFERED } from "../../../../src/names/named-things.ts";
import { drawChoices, relabelChoices } from "./autocomplete-draw.ts";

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
    element("span", { className: "search__footer-item" }, keysDrawn(`${keyName("Enter")} jump`)),
    element("span", { className: "search__footer-item", textContent: "Esc close" }),
  ]);
  count.hidden = list.hidden = footer.hidden = true;
  // The command being typed, said under the field: its label, and the name it read.
  const commandSaid = element("span", { className: "search__command-label" });
  const commandLine = element("p", { className: "search__command", ariaLive: "polite" }, [icon(ListFilter), commandSaid]);
  commandLine.hidden = true;
  // The names on offer, drawn once with room for the most and changed in place after.
  const offers = drawChoices(Array.from({ length: MOST_OFFERED }, () => ""), 0, (at) => takeOffer(at));
  offers.setAttribute("aria-hidden", "true");
  offers.hidden = true;
  // The box's text up to the name, set in the box's own type, to find where the name starts.
  const measure = element("span", { className: "search__measure" });
  measure.setAttribute("aria-hidden", "true");

  const panel = element("div", { className: "search__panel" }, [
    element("div", { className: "search__field" }, [
      icon(Search),
      query,
      element("span", { className: "search__hint", textContent: "[Esc]" }),
      measure,
      offers,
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
  /** The names on offer for the name being typed, and what the box holds before that name. */
  let offered: readonly string[] = [];
  let beforeName = "";
  /** The lit one, which Tab or Enter takes. */
  let offerAt = 0;
  /** Escape closed the offer: shut until the box no longer has a name being typed, as a cue's is for its line. */
  let offerShut = false;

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
    offered = [];
    if (typed === undefined) {
      offerShut = false;
      commandLine.hidden = true;
      return { found: (options.find ?? FIRST_SURFACE.find)(options.doc(), text), quiet: false };
    }
    const { command, rest } = typed;
    commandLine.hidden = false;
    let label = command.label;
    let found: Findings;
    // A name half typed, and nothing after it yet, is not a search that found nothing.
    let naming = false;
    if (command.names !== undefined) {
      const names = command.names();
      const read = nameRead(rest, names);
      const fitting = namesOffered(rest, names);
      if (fitting.length === 0) offerShut = false;
      if (fitting.length > 0 && !offerShut) {
        offered = fitting;
        beforeName = text.slice(0, text.length - rest.length);
        naming = read.query === "";
      }
      // A name being typed is offered, not said; one typed whole is said, and one not on the list says so.
      if (offered.length === 0 && read.name !== "") label = `${command.label} ${read.name}${read.known ? "" : " (not on the list)"}`;
      found = command.find(options.doc(), read.query, read.name);
    } else {
      offerShut = false;
      found = command.find(options.doc(), rest);
    }
    sayInPlace(commandSaid, label);
    return { found, quiet: command.goes === true || naming };
  };

  /** The offer, as it now is: its rows' words and light in place, hung under where the name starts. */
  const drawOffers = (): void => {
    relabelChoices(offers, offered, offerAt);
    if (offered.length === 0) return;
    sayInPlace(measure, beforeName);
    const left = query.offsetLeft + measure.offsetWidth - query.scrollLeft;
    offers.style.setProperty("--offer-x", String(Math.max(0, left)));
    offers.style.setProperty("--offer-y", "0");
  };

  /** Take a name on offer: it and a space go in the box, and the search goes on with it. */
  const takeOffer = (at: number): void => {
    const name = offered[at];
    if (name === undefined) return;
    query.value = `${beforeName}${name} `;
    query.setSelectionRange(query.value.length, query.value.length);
    show();
  };

  const show = (): void => {
    const text = query.value;
    const { found, quiet } = findNow(text);
    offerAt = 0;
    drawOffers();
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
  // While names are on offer, the arrows, Tab, Enter and Escape are the offer's, as on the paper.
  query.addEventListener("keydown", (event) => {
    if (offered.length === 0 || composing(event) || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      offerAt = (offerAt + (event.key === "ArrowDown" ? 1 : offered.length - 1)) % offered.length;
      relabelChoices(offers, offered, offerAt);
    } else if (event.key === "Tab" || event.key === "Enter") {
      takeOffer(offerAt);
    } else if (event.key === "Escape") {
      // The offer goes, and the dialog stays: a second Escape closes it.
      offerShut = true;
      show();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  backdrop.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (composing(event)) return;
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
