/**
 * **Search commands** (ADR-0046, *Search commands*, built 2026-12-05): a
 * short prefix and a colon at the start of Search's box, and the rest of the
 * box is searched the command's way — `ac: lamp` in action lines only,
 * `pg: 23` to page 23.
 *
 * **An open set, one entry each.** The Editor reads one combined list: its
 * own general commands (`pg:` and `cm:` — pages and comments are the Editor's
 * for every surface), then the surface's (`Surface.search`): the screenplay's
 * `ac:`, `di:`, `sc:` and `by:`. Adding a command is adding one entry to
 * either list; nothing here, nor in the dialog, names one.
 *
 * **Plain text stays plain.** Only a prefix in the list is a command, and only
 * at the very start of the box: `Note: this`, `NOTE: the lamp` and `zz: lamp`
 * are searched as the words they are, as they always were.
 *
 * **Names can have spaces.** A command that searches by a name (`by:` names a
 * character) reads it off the front of the rest by the **longest** name on
 * the list that fits — `by: MARGO LANE the lamp` is MARGO LANE, then `the
 * lamp`, even with a MARGO on the list too. A name not on the list is taken to
 * be the first word, so a cue the writer took off the list is still found.
 *
 * Windowless and not on the typing path: it runs when the writer types in the
 * search box.
 */
import type { Node as EditorNode } from "prosemirror-model";
import type { Findings } from "./surface.ts";
import { namesFinishing, normaliseName } from "./names/named-things.ts";

/** A search command, as the search dialog reads it. */
export interface SearchCommand {
  /** What is typed before the colon: `ac`. Lower case letters only. */
  readonly prefix: string;
  /** What the dialog says while it is typed: `Action lines`. */
  readonly label: string;
  /**
   * The names its first words may name, longest matched first (`by:`: the
   * character list). The dialog offers them as they are typed.
   */
  readonly names?: () => readonly string[];
  /**
   * It goes somewhere rather than listing what it finds (`pg:`): its one find
   * is where, and the dialog says no count for it.
   */
  readonly goes?: boolean;
  /**
   * Search, given the rest of the box after the colon (spaces trimmed) and,
   * for a command with `names`, the name read off its front. An empty query
   * finds nothing, unless the command says otherwise (`by:` with only a name
   * lists every speech of theirs).
   */
  readonly find: (doc: EditorNode, query: string, named?: string) => Findings;
}

/** A command recognised at the start of the box, and the rest of the box. */
export interface CommandTyped {
  readonly command: SearchCommand;
  /** Everything after the colon, leading spaces dropped. */
  readonly rest: string;
}

/** Letters and a colon at the very start of the box. */
const PREFIXED = /^([a-z]+):/i;

/** The command the box starts with, if it starts with one in `commands`; else the box is plain text. */
export function commandTyped(text: string, commands: readonly SearchCommand[]): CommandTyped | undefined {
  const found = PREFIXED.exec(text);
  if (found === null) return undefined;
  const prefix = found[1]!.toLowerCase();
  const command = commands.find((each) => each.prefix === prefix);
  return command === undefined ? undefined : { command, rest: text.slice(found[0].length).trimStart() };
}

/** A name read off the front of a command's rest. */
export interface NameRead {
  /** The name, in capitals, single-spaced; `""` when nothing was typed. */
  readonly name: string;
  /** What is searched for after it. */
  readonly query: string;
  /** Whether the name is on the list, or only the first word. */
  readonly known: boolean;
}

/**
 * Read a name off the front of `rest`: the longest name on the list that the
 * rest begins with, as a whole word; otherwise its first word.
 */
export function nameRead(rest: string, names: readonly string[]): NameRead {
  const said = rest.trim();
  if (said === "") return { name: "", query: "", known: false };
  const typed = normaliseName(said);
  const longest = [...names].map(normaliseName).sort((a, b) => b.length - a.length);
  for (const name of longest) {
    if (name === "" || !(typed === name || typed.startsWith(`${name} `))) continue;
    // The query keeps the writer's own case and spacing: skip the name's words in what they typed.
    const words = name.split(" ").length;
    const query = said.split(/\s+/).slice(words).join(" ");
    return { name, query, known: true };
  }
  const [first = "", ...others] = said.split(/\s+/);
  return { name: normaliseName(first), query: others.join(" "), known: false };
}

/**
 * The names on offer while a name is being typed after the command: the same
 * names, by the same rule and in the same order, that a cue being typed on the
 * paper is offered (`namesFinishing`, Noah's retest, 2026-12-05) — the best
 * three, none for a name typed whole. The list is the toolbox's, in its order.
 *
 * One difference from a cue, and only one: **a space after the name ends it**.
 * Here the words searched for come after it, and a name taken from the offer
 * is put in with a space after it, so the offer would otherwise come straight
 * back for the longer names it begins (`MARGO ` offering MARGO LANE) and
 * Enter would take one of those instead of searching.
 */
export function namesOffered(rest: string, names: readonly string[]): readonly string[] {
  if (/\s$/.test(rest)) return [];
  return namesFinishing(names.map(normaliseName), rest);
}
