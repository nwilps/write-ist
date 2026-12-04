/**
 * **What the counts pill is told besides its line**, while the line is not
 * its usual one (2026-12-03; Noah: a selection's words take the total's
 * place): what the number is, said to a screen reader and as the pill's
 * tooltip, and the usual line, whose width the pill keeps so the pills
 * beside it never move. Both sessions that count words say it the same way.
 */
export interface StatusAside {
  /** What the line counts now: `Words in selection`. */
  readonly label: string;
  /** The line it stands in for, the total's: the pill is held to its width. */
  readonly holds: string;
}

/** The counts pill's words for a selection's count, in the Editor and in Notes. */
export const SELECTION_LABEL = "Words in selection";
