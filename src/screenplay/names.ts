/**
 * The character list and the location list, derived from the manuscript
 * (slice 2, step 8; ADR-0022).
 *
 * The lists are counts of what the elements say, kept up to date by `apply`,
 * which is handed only the elements an edit removed and the ones it put in
 * their place. What the writer did by hand is the one thing stored, in the
 * bundle's names file (`src/project/names-file.ts`), not here.
 *
 * ## On the list
 *
 * A name is **on its list once it is used** — one cue, one heading — or once
 * the writer adds it by hand (Noah, 2026-11-22). There is no count to reach.
 * Autocomplete offers what is on the list. A name used and then no longer
 * used leaves its list; a name added by hand stays on it, used or not.
 *
 * ## Added and removed by hand (Edit ▸ Character List, Location List)
 *
 * **Add** puts a name on its list at once. **Remove** takes it off: it is
 * **deleted from the list**, not hidden, and the manuscript is not touched.
 *
 * A removed name **comes back as soon as it is typed as a new cue or
 * heading** (`typed`): there is no counting (Noah, 2026-11-22). The one guard
 * is that the names already in the script never bring it back — not as the
 * list is worked out again, not when a dialog closes, not when the project
 * reopens — or Remove would undo itself. So the removed names are kept, as a
 * set of names and nothing more, and the editor says when a line the caret
 * has just left was typed to give one (`manuscript-session.ts`).
 *
 * A name is one record per kind, keyed by its capitals, so a later Replace
 * (one name for another, through the manuscript) has a single place to act.
 *
 * ## Spelling
 *
 * The lists have nothing to do with spellcheck or the dictionary
 * (`spelling.ts`): a name on a list is not a dictionary word.
 *
 * ## Who is speaking, and where
 *
 * The name of a cue is `characterName` (`continuations.ts`), called and not
 * copied: import, typing and this list are three callers of one rule. The
 * location of a heading is `locationName` below. Both are put in capitals and
 * single-spaced, so `Edward` and `EDWARD` are one entry.
 *
 * A use is one cue element or one heading. Cut material (the boneyard) is
 * skipped, and so is a cue or heading with nothing left after the rule.
 */
import { NamedThings, normaliseName, type NamedEntry } from "../names/named-things.ts";
import { characterName } from "./continuations.ts";
import type { Element } from "./document.ts";

/**
 * What a line names: a character (a cue), a location (a heading's place), or
 * a **whole scene heading** — a standalone heading such as `LATER:`, a heading
 * in its own right, offered whole rather than as a place (ADR-0046).
 */
export type NameKind = "character" | "location" | "whole-heading";

/** The least of an element the lists need to see. */
export interface NameLine {
  readonly type: Element["type"];
  readonly text: string;
  readonly omitted?: boolean;
}

/** A name as the lists key it: capitals, single-spaced. */
export { normaliseName };

/** `INT.`, `EXT.`, `EST.`, `INT./EXT.`, `EXT./INT.`, `INT/EXT.`, `EXT/INT.`, `I/E.` (ADR-0021). */
const PREFIX = /^(?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\s*\/\s*E|INT|EXT|EST)(?:\.|\s|$)\s*/i;

/** `#1#`, `#12A#` at the end of a heading. */
const SCENE_NUMBER = /\s*#[^#\s]+#\s*$/;

/** `[LATER]`, `[PRESENT]`, `[MID/LATE '70'S]`: a writer's aside about the scene, not the place. */
const ASIDE = /\s*\[[^\]]*\]/g;

/** A hyphen needs a space before it; an en or em dash does not (`ANTI-MATTER` is one word). */
const SEPARATOR = /\s+[-]+\s*|\s*[–—]+\s*/;

/** The words a time-of-day segment is made of. */
const TIME_WORDS: ReadonlySet<string> = new Set([
  "DAY", "DAYS", "NIGHT", "NIGHTS", "DAWN", "DUSK", "MORNING", "EVENING", "AFTERNOON", "NOON",
  "MIDNIGHT", "PRE-DAWN", "PREDAWN", "TO", "ANOTHER", "PRESENT", "SUNRISE", "SUNSET", "TWILIGHT", "DAYBREAK", "CONTINUOUS", "CONTINUING", "LATER",
  "EARLIER", "SAME", "TIME", "MOMENTS", "MOMENT", "MAGIC", "HOUR", "NEXT", "THAT", "THE",
  "FOLLOWING", "LATE", "EARLY", "AND", "ACTION", "DAYTIME", "NIGHTTIME", "LUNCHTIME",
]);

/** Whether a segment after a dash is a time of day: `DAY`, `NIGHT (1987)`, `LATER THAT NIGHT`. */
function isTimeOfDay(segment: string): boolean {
  const words = segment
    .replace(/\([^)]*\)/g, " ")
    .toUpperCase()
    .split(/[\s/,&.]+/)
    .filter((word) => word !== "");
  return words.length > 0 && words.every((word) => TIME_WORDS.has(word));
}

/**
 * The place a scene heading names, or undefined when nothing is left.
 *
 * The INT./EXT. prefix, a scene number, any `[bracketed aside]` and the
 * trailing time of day are set aside, so `INT. KITCHEN - DAY` and `EXT. KITCHEN - NIGHT (1987)` are both
 * `KITCHEN`. Only a *time of day* is dropped from the end, never any trailing
 * segment: `INT. HOUSE - KITCHEN - DAY` is `HOUSE - KITCHEN`.
 */
export function locationName(heading: string): string | undefined {
  const segments = locationSegments(heading);
  if (segments === undefined) return undefined;
  const name = normaliseName(segments.map((segment) => segment.text).join(" - "));
  return name === "" ? undefined : name;
}

/**
 * Where in a scene heading's text the place `locationName` reads sits, as
 * offsets into that text: `INT. KITCHEN - DAY` gives the span of `KITCHEN`.
 * Undefined when the heading names no place.
 */
export function locationRange(heading: string): { readonly from: number; readonly to: number } | undefined {
  const segments = locationSegments(heading);
  if (segments === undefined || segments.length === 0) return undefined;
  return { from: segments[0]!.from, to: segments[segments.length - 1]!.to };
}

/** Blank out what a pattern matches, so every offset still points into the heading. */
function blanked(text: string, pattern: RegExp): string {
  return text.replace(pattern, (found) => " ".repeat(found.length));
}

/**
 * The segments of a heading's place, each with where it sits in the heading:
 * one parse for both the name and its span.
 */
function locationSegments(heading: string): { readonly text: string; readonly from: number; readonly to: number }[] | undefined {
  // A whole scene heading (`LATER:`) is a heading in its own right, and names no place.
  if (wholeHeadingName(heading) !== undefined) return undefined;
  const bare = blanked(blanked(blanked(heading, SCENE_NUMBER), ASIDE), PREFIX);
  const start = /^[\s\-–—]*/.exec(bare)![0].length;
  const segments: { text: string; from: number; to: number }[] = [];
  const separators = new RegExp(SEPARATOR.source, "g");
  let from = start;
  const take = (to: number): void => {
    const raw = bare.slice(from, to);
    const text = raw.trim();
    if (text === "") return;
    const lead = raw.length - raw.trimStart().length;
    segments.push({ text, from: from + lead, to: from + lead + text.length });
  };
  separators.lastIndex = start;
  for (let found = separators.exec(bare); found !== null; found = separators.exec(bare)) {
    take(found.index);
    from = found.index + found[0].length;
  }
  take(bare.length);
  while (segments.length > 1 && isTimeOfDay(segments[segments.length - 1]!.text)) segments.pop();
  // A heading that is only a time of day (`INT. - DAY`) names no place.
  if (segments.length === 1 && isTimeOfDay(segments[0]!.text)) return undefined;
  return segments;
}

/** A colon at the end of a heading: `LATER:`, `MONTAGE:`, `BACK TO SCENE:`. */
const TRAILING_COLON = /:\s*$/;

/**
 * The whole scene heading a heading is, or undefined when it is not one
 * (ADR-0046, amended 2026-12-02). **A standalone heading** — no `INT.` or
 * `EXT.` — that ends with a colon (`LATER:`, `MONTAGE:`), or that is only a
 * time of day (`LATER`, `MOMENTS LATER`), names no place: it is a heading in
 * its own right, so `LATER` and `LATER:` are read alike. Read off the script,
 * with no list of such words beyond the times of day: a forced heading that is
 * neither (`.KITCHEN`, `.THE RIVER - LATER`) still names a place. A scene
 * number and any `[aside]` are set aside; the rest is kept as written, in
 * capitals, so it is offered as the writer wrote it.
 */
export function wholeHeadingName(heading: string): string | undefined {
  if (PREFIX.test(heading.trimStart())) return undefined;
  const bare = normaliseName(heading.replace(SCENE_NUMBER, "").replace(ASIDE, ""));
  if (bare === "") return undefined;
  if (TRAILING_COLON.test(bare)) return bare;
  const segments = bare.split(new RegExp(SEPARATOR.source, "g")).filter((segment) => segment.trim() !== "");
  return segments.length > 0 && segments.every(isTimeOfDay) ? bare : undefined;
}

/** What one element contributes to the lists, if anything. */
export function nameOf(line: NameLine): { readonly kind: NameKind; readonly name: string } | undefined {
  if (line.omitted === true) return undefined;
  if (line.type === "character") {
    const name = normaliseName(characterName(line.text));
    return name === "" ? undefined : { kind: "character", name };
  }
  if (line.type === "scene-heading") {
    const whole = wholeHeadingName(line.text);
    if (whole !== undefined) return { kind: "whole-heading", name: whole };
    const name = locationName(line.text);
    return name === undefined ? undefined : { kind: "location", name };
  }
  return undefined;
}

export type { NameEntry } from "../names/named-things.ts";

export interface NameListOptions {
  /** Names the writer added by hand, from the names file. */
  readonly added?: Readonly<Partial<Record<NameKind, Iterable<string>>>>;
  /** Names the writer removed, from the names file. */
  readonly removed?: Readonly<Partial<Record<NameKind, Iterable<string>>>>;
}

/** The kinds the screenplay tracks, in the names file's order. */
export const NAME_KINDS: readonly NameKind[] = ["character", "location", "whole-heading"];

/** What each line names, read by `nameOf`: none, or one entry. */
function entriesOf(lines: readonly NameLine[]): NamedEntry<NameKind>[] {
  const entries: NamedEntry<NameKind>[] = [];
  for (const line of lines) {
    const found = nameOf(line);
    if (found !== undefined) entries.push(found);
  }
  return entries;
}

/**
 * The character list and the location list: the toolbox's named things
 * (`src/names/named-things.ts`, ADR-0046) of the screenplay's two kinds, fed
 * what each cue and heading names (`nameOf`).
 */
export class NameLists extends NamedThings<NameKind> {
  constructor(options: Pick<NameListOptions, "added"> = {}) {
    super(NAME_KINDS, options);
  }

  /**
   * The lists for a whole sequence, counted once. A removed name stays
   * removed whatever the script uses; one the script does not use is simply
   * off the list, and is forgotten.
   */
  static of(lines: readonly NameLine[], options: NameListOptions = {}): NameLists {
    const lists = new NameLists(options);
    lists.apply([], lines);
    lists.settleRemoved(options.removed);
    return lists;
  }

  /**
   * An edit replaced `removed` with `inserted`. Cost: the size of the edit.
   * Returns whether any count changed, so a caller can skip redrawing.
   * A removed name is not brought back here: that is `typed`'s.
   */
  apply(removed: readonly NameLine[], inserted: readonly NameLine[]): boolean {
    return this.applyEntries(entriesOf(removed), entriesOf(inserted));
  }
}
