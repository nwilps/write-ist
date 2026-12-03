/**
 * **The application's File rows** (the toolbox survey, 1g): Save Project,
 * Edit Project Details…, Settings…, Open Project… and Go Home (in that order
 * since 2026-12-03). They are the
 * application's, not a workspace's: the Editor's File menu has always had
 * them, and every workspace's File menu has them now, so Settings is
 * reachable from Notes and Plan without going Home first (Noah, 2026-12-02).
 *
 * One list, read twice: the Editor writes them as rows of its command table
 * (`commands.ts`), between its own; any other workspace is handed a File menu
 * of them by its toolbox (`toolbox.menus.fileMenu`), and places it.
 */
import { FolderOpen, House, Pencil, Save, Settings, type IconNode } from "lucide";
import { SAVE_KEY } from "../shell/hotkeys.ts";
import type { Chord } from "../screens/shortcuts.ts";
import { chordHint } from "../screens/shortcuts.ts";
import type { MenuEntry, MenuItem } from "./drop-menu.ts";

/** What each row does, for the workspace it is offered in. */
export interface FileActions {
  /** Save the workspace's work now, through the safe save. */
  readonly save: () => void;
  readonly toProjects: () => void;
  readonly editProjectDetails: () => void;
  readonly openSettings: () => void;
  readonly toHome: () => void;
}

export interface FileRow {
  /** The Editor's command id, which a writer's key for it was always kept under. */
  readonly id: "save" | "to-projects" | "edit-project-details" | "settings" | "to-home";
  readonly label: string;
  readonly icon: IconNode;
  /** Its key, one of the application's own: shown, and answered by the application or the workspace's save. */
  readonly chord?: Chord;
  /** A rule is drawn where the group changes. */
  readonly group: "save" | "project" | "settings" | "leave";
  readonly act: keyof FileActions;
}

/**
 * The rows, in their order. Settings has no key, by Noah's choice: Home's [s] and this row open it.
 *
 * Tidied (pre-MVP polish, 2026-12-03; Noah: "reorder, rename, and prettify
 * some"): saving first; then the project's details, then Settings in a group
 * of its own as before, each opening a dialog and so ending in an ellipsis;
 * then the two ways out of the project together, last. Every label starts with a verb but
 * Settings…, whose name is the dialog's. The ids are as they always were, so
 * a writer's keys for them are kept.
 */
export const FILE_ROWS: readonly FileRow[] = [
  { id: "save", label: "Save Project", icon: Save, chord: SAVE_KEY, group: "save", act: "save" },
  { id: "edit-project-details", label: "Edit Project Details…", icon: Pencil, group: "project", act: "editProjectDetails" },
  // In a group of its own: the application's, not the project's.
  { id: "settings", label: "Settings…", icon: Settings, group: "settings", act: "openSettings" },
  // Open Project… goes to a screen where a project is chosen: more to choose before anything opens.
  { id: "to-projects", label: "Open Project…", icon: FolderOpen, group: "leave", act: "toProjects" },
  // Escape is the shell's: it answers it on every screen (`LEAVE`).
  { id: "to-home", label: "Go Home", icon: House, chord: { key: "Escape" }, group: "leave", act: "toHome" },
];

/** One row by its id. */
export const fileRow = (id: FileRow["id"]): FileRow => FILE_ROWS.find((row) => row.id === id)!;

/** The rows as a File menu's items, a rule between groups, each doing what `acts` says. */
export function fileMenuItems(acts: FileActions): MenuEntry[] {
  const entries: MenuEntry[] = [];
  FILE_ROWS.forEach((row, at) => {
    if (at > 0 && FILE_ROWS[at - 1]!.group !== row.group) entries.push({ divider: true });
    const item: MenuItem = {
      label: row.label,
      icon: row.icon,
      ...(row.chord === undefined ? {} : { hint: chordHint(row.chord) }),
      act: acts[row.act],
    };
    entries.push(item);
  });
  return entries;
}
