/**
 * The names file: what the writer did to the character and location lists by
 * hand (slice 2, step 8, Q1; ADR-0025).
 *
 * Everything else about the name lists is derived from the manuscript and
 * stored nowhere (`src/screenplay/names.ts`). What no manuscript can say is
 * *"this name belongs on the list"* (Add, for a name the script does not use
 * yet) and *"this one does not"* (Remove, for one it does), so those are saved
 * beside it, as plain text:
 *
 *   characters
 *     EDWARD
 *     SANDRA
 *   locations
 *     KITCHEN
 *   removed characters
 *     EDWRAD
 *
 * A kind on a line of its own, then one indented name per line. Kept trivial
 * so the format can change cheaply (the writer accepts it may be revisited).
 * Reading ignores blank lines and kinds it does not know. A removed name is
 * only its name: no count is kept. The set is there so that the cues and
 * headings already in the script do not put it back on the list when the
 * project opens; typing it as a new cue or heading does, and takes it out of
 * the set.
 *
 * ## Older files
 *
 * Before 2026-11-22 a removed name was **hidden**, under `hidden characters`
 * and `hidden locations`, each with a count after a tab. Those sections are
 * read as removed and their counts are ignored, as is anything after a tab
 * under `removed …`. The next write puts them under `removed …`, names only.
 *
 * ADR-0008 rule 3 holds here as everywhere: an absent file is a first run and
 * reads as nothing done by hand; one that exists and cannot be read
 * **rejects**, so the caller can refuse to write over it.
 */
import { NAMES_FILE } from "./bundle.ts";
import type { Project } from "./bundle.ts";
import type { Filesystem } from "./filesystem.ts";
import { parseByHand, readByHand, serialiseByHand, writeByHand, type NamedKind } from "../names/named-things.ts";
import type { NameKind } from "../screenplay/names.ts";

/** The names the writer added to each list by hand, and those they removed. */
export interface ListsByHand extends Readonly<Record<NameKind, readonly string[]>> {
  /** The names removed from each list by hand. Absent: none. */
  readonly removed?: Readonly<Record<NameKind, readonly string[]>>;
}

/**
 * The screenplay's two kinds as the names file keeps them: their headings,
 * and the older `hidden …` ones read as removed. The Editor declares these to
 * the toolbox's named things (`toolbox.names`, ADR-0046).
 */
export const SCREENPLAY_NAME_KINDS: readonly NamedKind<NameKind>[] = [
  { id: "character", heading: "characters", removedHeading: "removed characters", olderRemovedHeadings: ["hidden characters"] },
  { id: "location", heading: "locations", removedHeading: "removed locations", olderRemovedHeadings: ["hidden locations"] },
];

export const NOTHING_BY_HAND: ListsByHand = { character: [], location: [] };

/** The file's text for what the writer did by hand. */
export function serialiseNamesFile(byHand: ListsByHand): string {
  return serialiseByHand(SCREENPLAY_NAME_KINDS, byHand);
}

/** What a file's text holds. */
export function parseNamesFile(text: string): ListsByHand {
  return parseByHand(SCREENPLAY_NAME_KINDS, text);
}

/** What the bundle's names file holds; nothing done by hand when there is no file. */
export async function readNamesFile(filesystem: Filesystem, project: Project): Promise<ListsByHand> {
  return readByHand(filesystem, project, NAMES_FILE, SCREENPLAY_NAME_KINDS);
}

/** Write it, whole or not at all (temp, flush, rename). */
export async function writeNamesFile(filesystem: Filesystem, project: Project, byHand: ListsByHand): Promise<void> {
  await writeByHand(filesystem, project, NAMES_FILE, SCREENPLAY_NAME_KINDS, byHand);
}
