/**
 * **The Editor's search commands, and the list Search reads** (ADR-0046,
 * amended 2026-12-05; the rule is `src/search-commands.ts`).
 *
 * Two are the Editor's, for every surface, because what they read is the
 * Editor's: `pg:` goes to a page (the paper, its sheets and the page each
 * element lands on are the Editor's), and `cm:` finds words in the comments'
 * remarks (the comments' cards are the Editor's, drawn from what
 * `Surface.comments` says). The surface's own follow (`Surface.search`), each
 * with its name list, if it reads names, handed in from the toolbox's named
 * things — the same lists autocomplete offers from.
 *
 * A surface's command never shadows one of the Editor's: a prefix the Editor
 * has is the Editor's.
 */
import type { EditorState } from "prosemirror-state";
import type { Node as EditorNode } from "prosemirror-model";
import type { SearchCommand } from "../../../../src/search-commands.ts";
import type { FoundText, Findings } from "../../../../src/surface.ts";
import type { HostedSurface } from "../../surfaces/index.ts";

/** What the general commands read of the paper as it is now. */
export interface PaperNow {
  /** The editing state: the document, and the comments as their cards draw them. */
  readonly state: () => EditorState;
  /** The 1-based page each manuscript element starts on, by manuscript index (blank lines not counted). */
  readonly pageOfElement: () => readonly (number | undefined)[];
}

/** As many finds as Search lists; the count still says how many. */
const SHOWN = 200;

/** The first position of each manuscript element, by its index, read off the document's blocks. */
function elementStarts(doc: EditorNode, surface: HostedSurface): Map<number, number> {
  const starts = new Map<number, number>();
  doc.forEach((node, offset) => {
    if (!node.isTextblock) return;
    const index = surface.paper.elementAt(doc, offset + 1);
    if (index !== undefined && !starts.has(index)) starts.set(index, offset + 1);
  });
  return starts;
}

/**
 * `pg: 23` — page 23's first line: the first element that starts on it, or,
 * where one long element runs over the whole page, the one that runs onto it.
 * A page past the last is the last, quietly; anything but a whole number is
 * nothing.
 */
export function goToPage(doc: EditorNode, query: string, surface: HostedSurface, pages: readonly (number | undefined)[]): Findings {
  if (!/^\d+$/.test(query.trim())) return { total: 0, matches: [] };
  const last = pages.reduce<number>((most, page) => Math.max(most, page ?? 0), 0);
  if (last === 0) return { total: 0, matches: [] };
  const wanted = Math.min(Math.max(1, Number(query.trim())), last);
  let at = pages.findIndex((page) => page !== undefined && page >= wanted);
  if (at < 0) at = pages.length - 1;
  // Nothing starts on it: the page holds the rest of the element before.
  if ((pages[at] ?? 0) > wanted && at > 0) at -= 1;
  const start = elementStarts(doc, surface).get(at);
  if (start === undefined) return { total: 0, matches: [] };
  const text = doc.resolve(start).parent.textContent;
  return { total: 1, matches: [{ from: start, to: start, text, offset: 0, length: 0, manuscriptElement: at }] };
}

/** `cm: text` — the comments whose remarks hold the text; a find selects the words the comment is about. */
export function findInComments(state: EditorState, query: string, surface: HostedSurface): Findings {
  const needle = query.trim().toLowerCase();
  if (needle === "") return { total: 0, matches: [] };
  const matches: FoundText[] = [];
  let total = 0;
  for (const comment of surface.comments.shown(state)) {
    if (comment.draft) continue;
    const remark = comment.remark;
    const hay = remark.toLowerCase();
    // As Find: lower-casing that changes a remark's length would point at the wrong letters.
    if (hay.length !== remark.length) continue;
    const element = surface.paper.elementAt(state.doc, comment.start);
    for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length)) {
      total += 1;
      if (matches.length < SHOWN && element !== undefined) {
        matches.push({ from: comment.start, to: comment.end, text: remark, offset: at, length: needle.length, manuscriptElement: element });
      }
    }
  }
  return { total, matches };
}

/**
 * Every command Search offers on this surface: the Editor's general ones,
 * then the surface's, a name list for each that reads names.
 */
export function searchCommandsFor(
  surface: HostedSurface,
  paper: PaperNow,
  names: (kind: string) => readonly string[],
): readonly SearchCommand[] {
  const general: SearchCommand[] = [
    { prefix: "pg", label: "Go to page", goes: true, find: (doc, query) => goToPage(doc, query, surface, paper.pageOfElement()) },
    { prefix: "cm", label: "Comments", find: (_doc, query) => findInComments(paper.state(), query, surface) },
  ];
  const own = (surface.search?.commands ?? [])
    .filter((command) => !general.some((each) => each.prefix === command.prefix))
    .map((command): SearchCommand => {
      const kind = command.names;
      return {
        prefix: command.prefix,
        label: command.label,
        ...(kind === undefined ? {} : { names: () => names(kind) }),
        find: (doc, query, named) => command.find(doc, query, named),
      };
    });
  return [...general, ...own];
}
