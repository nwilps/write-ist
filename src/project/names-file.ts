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
import { parseByHand, readByHand, serialiseByHand, writeByHand, type ByHand, type NamedKind } from "../names/named-things.ts";
import type { NameKind } from "../screenplay/names.ts";

/** The names the writer added to each list by hand, and those they removed. */
export interface ListsByHand extends Readonly<Record<NameKind, readonly string[]>> {
  /** The names removed from each list by hand. Absent: none. */
  readonly removed?: Readonly<Record<NameKind, readonly string[]>>;
}

/** The kinds with a list of their own in the Edit menu, which the names file has always kept. */
export type ListedKind = Exclude<NameKind, "whole-heading">;

/** What the names file keeps of those two. */
export type ListedByHand = ByHand<ListedKind>;

/**
 * The screenplay's two listed kinds as the names file keeps them: their headings,
 * and the older `hidden …` ones read as removed. The Editor declares these to
 * the toolbox's named things (`toolbox.names`, ADR-0046).
 */
export const SCREENPLAY_NAME_KINDS: readonly NamedKind<ListedKind>[] = [
  { id: "character", heading: "characters", removedHeading: "removed characters", olderRemovedHeadings: ["hidden characters"] },
  { id: "location", heading: "locations", removedHeading: "removed locations", olderRemovedHeadings: ["hidden locations"] },
];

/**
 * Whole scene headings (`LATER:`, ADR-0046, amended 2026-12-02), as the names
 * file would keep them. Read off the script and offered whole; nothing adds or
 * removes one by hand yet, so the file never has these sections and its bytes
 * are as they were. Declared by the screenplay surface after the two above.
 */
export const WHOLE_HEADING_KIND: NamedKind<NameKind> = { id: "whole-heading", heading: "scene headings", removedHeading: "removed scene headings" };

export const NOTHING_BY_HAND: ListedByHand = { character: [], location: [] };

/**
 * What the names file keeps, as the lists take it: whole scene headings added
 * or removed by hand kept where something says so, and none where nothing does
 * — which, today, is always.
 */
export function withWholeHeadings(byHand: ListedByHand & { readonly "whole-heading"?: readonly string[] }): ListsByHand {
  const { character, location, removed } = byHand;
  const wholeRemoved = (removed as { readonly "whole-heading"?: readonly string[] } | undefined)?.["whole-heading"] ?? [];
  return {
    character,
    location,
    "whole-heading": byHand["whole-heading"] ?? [],
    ...(removed === undefined ? {} : { removed: { character: removed.character, location: removed.location, "whole-heading": wholeRemoved } }),
  };
}

/** The file's text for what the writer did by hand. */
export function serialiseNamesFile(byHand: ListedByHand): string {
  return serialiseByHand(SCREENPLAY_NAME_KINDS, byHand);
}

/** What a file's text holds. */
export function parseNamesFile(text: string): ListedByHand {
  return parseByHand(SCREENPLAY_NAME_KINDS, text);
}

/** What the bundle's names file holds; nothing done by hand when there is no file. */
export async function readNamesFile(filesystem: Filesystem, project: Project): Promise<ListedByHand> {
  return readByHand(filesystem, project, NAMES_FILE, SCREENPLAY_NAME_KINDS);
}

/** Write it, whole or not at all (temp, flush, rename). */
export async function writeNamesFile(filesystem: Filesystem, project: Project, byHand: ListedByHand): Promise<void> {
  await writeByHand(filesystem, project, NAMES_FILE, SCREENPLAY_NAME_KINDS, byHand);
}
