/**
 * **Hiding the side panels** (View ▸ the panels' rows, and All Panels;
 * polish pass 2, 2026-12-05).
 *
 * Each of the Editor's four side panels can be hidden on its own — Menus
 * (the formats, and File, Edit and View), *Jump to* (Scenes, by the
 * surface's name for it), Element Types and Search — and All Panels hides
 * or shows them together. A row is ticked
 * while its panel shows, as Spellcheck's is while the pass is on.
 *
 * **A hidden panel keeps its room.** It is made invisible, not taken out of
 * the column, so nothing else moves when it goes: not the panel below it, not
 * the comment cards under the column, and never the paper, which is centred
 * by the desk whatever the columns hold. And the Menus panel's File, Edit
 * and View still drop from where they always do on Alt+F, Alt+E and Alt+V, a
 * menu being shown over its hidden panel (`panels.css`) — so View, and the way
 * back, is never out of reach.
 *
 * **Remembered with the project's place**: which panels are hidden is kept
 * in the Editor's place in the toolbox's memory, beside which draft is on the
 * paper (`hidden-panels`, the ids joined by commas), and read when the project
 * opens. Nothing is said when one is hidden or shown.
 */

/** A side panel the writer may hide, by the id its row and its memory use. */
export type PanelId = "formats" | "jump-to" | "elements" | "search";

/** The four, in the order View lists them: the left column top to bottom, then the right. */
export const PANEL_IDS: readonly PanelId[] = ["formats", "jump-to", "elements", "search"];

/** What View calls each one's row; *Jump to*'s by the surface's name for it (Scenes). */
export function panelLabel(id: PanelId, jumpToTitle: string): string {
  switch (id) {
    case "formats":
      return "Menus Panel";
    case "jump-to":
      return `${jumpToTitle} Panel`;
    case "elements":
      return "Element Types Panel";
    case "search":
      return "Search Panel";
  }
}

/** The memory's key for the hidden panels, in the Editor's place. */
export const HIDDEN_PANELS_KEY = "hidden-panels";

/**
 * The memory's key for View ▸ Comments off, in the same place: `yes` while
 * the comments' cards, lines and tints are hidden (2026-12-05). Kept and read
 * as the panels are; nothing is kept while they show.
 */
export const HIDDEN_COMMENTS_KEY = "hidden-comments";

/** The hidden panels, as the memory keeps them: known ids only, in View's order. */
export function hiddenPanelsOf(kept: unknown): ReadonlySet<PanelId> {
  if (typeof kept !== "string") return new Set();
  const named = new Set(kept.split(","));
  return new Set(PANEL_IDS.filter((id) => named.has(id)));
}

/** The hidden panels as the memory keeps them; `undefined` when none is hidden, so nothing is kept. */
export function keptHiddenPanels(hidden: ReadonlySet<PanelId>): string | undefined {
  const ids = PANEL_IDS.filter((id) => hidden.has(id));
  return ids.length === 0 ? undefined : ids.join(",");
}

/** All Panels: every panel hidden when they all show; otherwise every one shown. */
export function toggledAll(hidden: ReadonlySet<PanelId>): ReadonlySet<PanelId> {
  return hidden.size === 0 ? new Set(PANEL_IDS) : new Set();
}

/** One panel hidden if it shows, shown if it is hidden. */
export function toggledOne(hidden: ReadonlySet<PanelId>, id: PanelId): ReadonlySet<PanelId> {
  const next = new Set(hidden);
  if (!next.delete(id)) next.add(id);
  return next;
}
