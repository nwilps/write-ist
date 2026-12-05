/**
 * Find in the manuscript: the visible text, nothing else (the desk design,
 * §2.5; ADR-0018).
 *
 * It reads the editor's document, whose element text is already what the writer
 * sees — forcing markers, mark delimiters and comment delimiters are attributes
 * there, never characters (`schema.ts`) — so a query for `**` or `[[` finds
 * nothing the page does not show. The title page is not searched: it is not on
 * the paper.
 *
 * **Not on the keystroke path.** It runs when the writer types in the search
 * field, over a document that is not changing, and walks each element once.
 * Each match carries the *manuscript* element index (blank lines omitted, the
 * numbering `pageOfElement` uses), counted in the same walk, so asking which
 * page a match is on never means a second walk per match.
 */
import type { Node as EditorNode } from "prosemirror-model";
import type { SurfaceSearchCommand } from "../surface.ts";
import { characterName } from "./continuations.ts";
import { normaliseName } from "./names.ts";
import { manuscriptElements, type ManuscriptIndex } from "./numbering.ts";

/** One place the query was found. */
export interface Match {
  /** Document position of the first character matched — where a jump lands. */
  readonly from: number;
  /** Document position just past the last. */
  readonly to: number;
  /** The element's whole text, for showing the match in its line. */
  readonly text: string;
  /** Where in `text` the match starts. */
  readonly offset: number;
  /** How many characters it covers. */
  readonly length: number;
  /** Among manuscript elements, blank lines omitted (`numbering.ts`). */
  readonly manuscriptElement: ManuscriptIndex;
}

/** More than this is a scroll, not a list; the count still says how many. */
export const SHOWN = 200;

export interface Found {
  /** Every match, in reading order. */
  readonly total: number;
  /** The first `SHOWN` of them. */
  readonly matches: readonly Match[];
}

/**
 * Every occurrence of `query`, ignoring case, in reading order. An empty query
 * finds nothing. Occurrences within an element do not overlap.
 */
export function findInManuscript(doc: EditorNode, query: string): Found {
  return findWhere(doc, query, () => true);
}

/**
 * The same, in the elements `searched` says yes to: given each element's node,
 * and the cue of the speech it is in, if it is in one.
 */
function findWhere(doc: EditorNode, query: string, searched: (node: EditorNode, speaker: string | undefined) => boolean): Found {
  const needle = query.toLowerCase();
  const matches: Match[] = [];
  let total = 0;
  if (needle === "") return { total, matches };

  let speaker: string | undefined;
  for (const { index, pos: start, node } of manuscriptElements(doc)) {
    speaker = speakerAfter(node, speaker);
    if (!searched(node, speaker)) continue;
    const text = node.textContent;
    const hay = text.toLowerCase();
    // Lower-casing can change a string's length (İ), and an offset into the
    // lowered text would then point at the wrong character.
    if (hay.length !== text.length) continue;
    for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + needle.length)) {
      total += 1;
      if (matches.length < SHOWN) {
        matches.push({
          from: start + 1 + at,
          to: start + 1 + at + needle.length,
          text,
          offset: at,
          length: needle.length,
          manuscriptElement: index,
        });
      }
    }
  }
  return { total, matches };
}

/* ------------------------------------------------ the screenplay's commands */

/** The element types a speech is made of, after its cue: what keeps the speaker speaking. */
const SPEECH: ReadonlySet<string> = new Set(["character", "parenthetical", "dialogue"]);

/** Who is speaking at this element: a cue names them; the speech goes on; anything else ends it. */
function speakerAfter(node: EditorNode, before: string | undefined): string | undefined {
  const type = node.attrs["type"] as string | undefined;
  if (type === "character") return normaliseName(characterName(node.textContent));
  return type !== undefined && SPEECH.has(type) ? before : undefined;
}

/** Find in the elements of these types only: `ac:`, `di:`, `sc:`. */
export function findInTypes(doc: EditorNode, query: string, types: readonly string[]): Found {
  return findWhere(doc, query, (node) => types.includes(node.attrs["type"] as string));
}

/**
 * `by: NAME text` — the dialogue `name` speaks, the cue's extension left out
 * (`MARGO (V.O.)` is MARGO). With no text after the name, every line of
 * theirs, each found whole.
 */
export function findSpokenBy(doc: EditorNode, query: string, name: string | undefined): Found {
  if (name === undefined || name === "") return { total: 0, matches: [] };
  const theirs = (node: EditorNode, speaker: string | undefined): boolean => node.attrs["type"] === "dialogue" && speaker === name;
  if (query.trim() !== "") return findWhere(doc, query, theirs);
  const matches: Match[] = [];
  let total = 0;
  let speaker: string | undefined;
  for (const { index, pos, node } of manuscriptElements(doc)) {
    speaker = speakerAfter(node, speaker);
    if (!theirs(node, speaker) || node.textContent === "") continue;
    total += 1;
    if (matches.length < SHOWN) {
      const text = node.textContent;
      matches.push({ from: pos + 1, to: pos + 1 + text.length, text, offset: 0, length: text.length, manuscriptElement: index });
    }
  }
  return { total, matches };
}

/** A filter on one element type, as a command: one entry each. */
const byType = (prefix: string, label: string, type: string): SurfaceSearchCommand => ({
  prefix,
  label,
  find: (doc, query) => findInTypes(doc, query, [type]),
});

/**
 * **The screenplay's search commands** (ADR-0046, amended 2026-12-05): action
 * lines, dialogue and scene headings, each on its own, and the dialogue one
 * character speaks. `ch:` is not one: it is kept for prose's chapters.
 */
export const SCREENPLAY_SEARCH_COMMANDS: readonly SurfaceSearchCommand[] = [
  byType("ac", "Action lines", "action"),
  byType("di", "Dialogue", "dialogue"),
  byType("sc", "Scene headings", "scene-heading"),
  { prefix: "by", label: "Dialogue by", names: "character", find: (doc, query, named) => findSpokenBy(doc, query, named) },
];
