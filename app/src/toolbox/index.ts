/**
 * **The toolbox's public module** (ADR-0045): the one thing a workspace
 * imports from the application.
 *
 * A workspace is given its toolbox when it is mounted (`mount(into,
 * toolbox)`), and every system it uses — files, the writer's place,
 * spellcheck, the pills, hotkeys, settings, menus, dialogs — is a call on it.
 * What it needs besides, to write its own types and draw its own surface, is
 * here: the contract's types, and the few small pieces every screen of
 * Write-ist is drawn with. Nothing else under `app/src/` is a workspace's to
 * import; `test/app/toolbox.test.ts` holds the Editor, Notes, Plan and the
 * template to that.
 *
 * The guide is `docs/WORKSPACES.md`; the folder to copy is
 * `app/src/workspaces/_template/`.
 */

// The contract.
export {
  TOOLBOX_VERSION,
  type DetailsRequest,
  type FileMenuSpec,
  type DraftPill,
  type GoalPill,
  type JumpRange,
  type MountedWorkspace,
  type NamesFile,
  type SaveState,
  type SettingsRequest,
  type StatusAside,
  type ListedHotkey,
  type TakenKey,
  type Toolbox,
  type WorkspaceKeyTable,
  type WorkspaceManifest,
} from "../shell/workspace.ts";
export type { WorkspaceSetting } from "../../../src/settings/workspace-settings.ts";
/**
 * **Declare a workspace's keys** for its manifest's `hotkeys`: listed in
 * Settings ▸ Hotkeys from launch, **every one the writer's to rebind** there,
 * kept in `settings.json`. A workspace has no other way to have a key, and no
 * way to lock one; the workspace asks `matches` as it answers a key press.
 */
export { declareHotkeys, type DeclaredHotkey, type DeclaredHotkeys, type DeclareOptions } from "../shell/hotkeys.ts";
export type { KeyGlance } from "../shell/workspace.ts";
/**
 * **Declare a surface's keys** (ADR-0046, amended 2026-12-01), at the
 * surface's own level of the registry: listed in Settings ▸ Hotkeys under the
 * surface's name, every one the writer's to rebind, answered by the workspace
 * hosting it. The Editor's surfaces' keys are made with it.
 */
export { declareSurfaceHotkeys } from "../shell/hotkeys.ts";

// What the calls take and answer.
export type { FileWork, FolderEntry, OpenFile, WorkspaceFiles } from "../../../src/project/workspace-files.ts";
export type { FileSaveState, WorkspaceFileRead } from "../../../src/project/workspace-file.ts";
export type { WorkspacePlace } from "../../../src/project/workspace-places.ts";
export type { ByHand, NamedEntry, NamedKind, NamedThings, NameEntry } from "../../../src/names/named-things.ts";
export type { ProjectDetails } from "../../../src/project/details.ts";
export type { Project } from "../../../src/project/bundle.ts";
export type { PlainSpellEngine, WordAt } from "../../../src/spelling/plain.ts";
export type { ConfirmSpec } from "../screens/confirm-dialog.ts";
export type { ContextMenu, ContextMenuSpec } from "../menus/context-menu.ts";
export type { DropMenu, MenuAside, MenuDivider, MenuEntry, MenuItem, MenuSpec } from "../menus/drop-menu.ts";

// The small pieces every screen is drawn with.
/** Make an element with properties and children, as every screen does. */
export { element } from "../screens/element.ts";
/**
 * A drop menu under a button, as `toolbox.menus.drop` makes one: for a piece
 * drawn before it is handed a toolbox (the Editor's side panels, on their own).
 */
export { dropMenu } from "../menus/drop-menu.ts";
/**
 * The application's list of keys, read as View ▸ Hotkeys and Settings ▸
 * Hotkeys read it: a row for each workspace tab's Alt key, and Alt+Left and
 * Alt+Right; whether a key is one of the application's own, which no
 * workspace declares; and Save's key, which a workspace that writes answers
 * with the safe save. Read only: a workspace declares its keys
 * (`declareHotkeys`), and every one it declares is the writer's to rebind.
 */
export { isApplicationKey, SAVE_KEY, workspaceRows, type HotkeyRow } from "../shell/hotkeys.ts";
/**
 * The application's global keys (the toolbox survey, 1e): Undo and Redo, one
 * key each for every workspace, set once by the writer. A workspace answers
 * them from its own history, asking `undoOrRedo`; the hints are `GLOBAL_KEYS.hint`.
 */
export { GLOBAL_KEYS, undoOrRedo } from "../shell/hotkeys.ts";
/**
 * The application's File rows (the toolbox survey, 1g): Save Project, Open
 * Project, Edit Project Details…, Settings… and Home. Most workspaces are
 * handed a File menu of them (`toolbox.menus.fileMenu`); the Editor writes
 * them as rows of its own table.
 */
export { FILE_ROWS, fileRow, type FileRow } from "../menus/file-rows.ts";
export { NEXT_WORKSPACE, PREVIOUS_WORKSPACE } from "../shell/workspace-keys.ts";
/** A list with no scrollbar, its chevrons saying there is more above or below, as Open Project's and the Scenes panel's. */
export { scrollWindow } from "../screens/scroll-window.ts";
/** Keys: whether a press is a chord, how a chord is written beside a menu item, whether a field has the keys. */
export { chordHint, chordMatches, chordName, chordsOverlap, composing, isCapturedKey, keyName, menuChord, onMac, type Chord, type KeyPress } from "../screens/shortcuts.ts";
/**
 * Whether a press asks for the right-click menu at the caret: the Menu key,
 * Shift+F10, or the workspace's own Right-Click Menu key, the writer's included.
 */
export { asksForRightClickMenu } from "../screens/shortcuts.ts";
/**
 * A Lucide icon drawn for a sighted reader only (`aria-hidden`), a key hint
 * with a Mac's key symbols drawn as Lucide icons (`keysDrawn`), and a timing
 * token read in milliseconds, as every screen draws and waits (the toolbox
 * survey, 1a).
 */
export { drawKeys, icon, keysDrawn, tokenMilliseconds } from "../screens/drawn.ts";
/**
 * Menu items every workspace with a writing area offers alike (the toolbox
 * survey, 1c and 1d): the spelling group on a misspelt word and the
 * Spellcheck switch, with its key; the text-editing keys, and the clipboard's
 * four items.
 */
export {
  clipboardItems,
  MAX_SUGGESTIONS,
  spellcheckItem,
  spellingItems,
  undoItems,
  type ClipboardActions,
  type MisspeltWord,
} from "../menus/shared-items.ts";
export { SPELLCHECK_KEY, TEXT_EDITING_KEYS } from "../shell/hotkeys.ts";
/**
 * Up Five Lines and Down Five Lines (Ctrl+Up, Ctrl+Down): the keys, as a
 * workspace declares them, and the move itself — the caret five lines, as
 * five presses of Up or Down — for a writing area that is a ProseMirror view.
 */
export { FIVE_LINES_DOWN, FIVE_LINES_UP } from "../shell/hotkeys.ts";
export { CARET_LINES, moveCaretLines, moveViewCaretLines, webviewCaret, type LinedCaret } from "../screens/caret-lines.ts";
/** An error's own words, for the end of a sentence about the writer's file; and trouble said in a dialog, under its fields. */
export { message, trouble } from "../screens/trouble.ts";

// The pieces every dialog is built from (ADR-0046, PR 2, step 2): New Project's
// button, keys, drop-down, switch and field, as the Editor's eight dialogs use them.
/** A dialog's button: `[Esc] Cancel`, `[Enter] Lock >`. */
export { dialogAction } from "../screens/dialog-action.ts";
/** A dialog's keys: the arrows between its rows, Enter in a field, Escape. */
export { dialogKeys, enterSubmits } from "../screens/dialog-keys.ts";
/** The one focus rule (`dialogKeys` applies it): the keys back where they were, and a press outside is Cancel. */
export { cancelDialog, dialogFocus, overlayFocus, type OutsidePress } from "../screens/dialog-focus.ts";
/** A drop-down drawn as the application's own, never the system's. */
export { dialogSelect, type DialogSelect, type DialogSelectSpec } from "../screens/dialog-select.ts";
/** A switch: on or off. */
export { dialogToggle, type DialogToggle, type DialogToggleSpec } from "../screens/dialog-toggle.ts";
/** A labelled field, and the chevron beside a drop-down in one. */
export { chevron, field } from "../screens/new-project.ts";
/** The confirm a dialog of the workspace's own is built on, for a body of its own. */
export { confirmDialog } from "../screens/confirm-dialog.ts";
/** The cells a list in a dialog is drawn with, as Settings draws its own. */
export { cell, emptyLine, onEnterWhileEditing, rowAction } from "../screens/settings-cells.ts";
