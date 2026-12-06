/**
 * The Editor's command table: everything the writer can ask the Editor to do,
 * one entry each.
 *
 * An entry holds the facts about a command that used to live in four places —
 * the key that asks for it, the menu item that offers it, the hint drawn
 * beside either, and the code that does it. The key handlers (`editor.ts`),
 * the menus (`menus.ts`) and the side panels (`panels.ts`) all read this
 * table, so a command is added by writing one entry, and the hint beside it
 * cannot say a key the table does not answer: it is computed from the same
 * chord the key handler matches.
 *
 * **A flat table, deliberately.** Each entry stands alone: its own keys, no
 * layers, no modes. Nothing here decides a key by what else is bound; two
 * commands claiming one key in one place is a test failure, not a precedence
 * rule.
 *
 * **The writer's own keys** (Settings ▸ Hotkeys). The table holds
 * each command's own keys, and **the writer may change the keys of every
 * command** — there is no way to lock one — and those changes
 * (`useKeyBindings`) are what the key handlers, the menus' hints and the
 * Hotkeys dialog read, live, through `chordsOf`. The only keys no writer may
 * change are the application's fixed set (ADR-0045, amended 2026-12-01): its
 * own keys — Escape, Ctrl+S, the workspace tabs, Alt+Left and Alt+Right — and
 * the Editor's typing keys (`TYPING_KEYS`: Enter, Tab, the clipboard, Bold…).
 * A command whose key is one of them is fixed by that, not by a flag of its
 * own: Save Project, Home, Cut, Copy, Paste, Select All. A key one command has
 * is never given to another, nor one of the fixed set: Settings refuses it,
 * and says whose it is.
 *
 * **The context menu.** ADR-0034 has Write-ist drawing its own right-click
 * menus, and says a menu item "must reach the same code as the keyboard
 * shortcut, not a second path". A command that acts at a place in the
 * manuscript (the surface's dual-dialogue three) takes that place — `run(host, at)` — and
 * says whether it would do anything there — `isAvailable(command, host, at)` —
 * so a menu can grey it out. A command is offered on the paper's right-click
 * menu by giving it a `context` (`context-menu-items.ts` reads them): adding
 * an item to that menu is one line in this table.
 *
 * **The surface's commands** (ADR-0046): Ctrl+1…7, dual dialogue and Remove
 * Page Break are the surface's own (`Surface.commands`), and the Editor runs
 * them as rows of this table — their keys answered, their items offered, the
 * same as its own. Their keys are the surface's, declared at the surface's
 * level of the registry (`hotkeysOf`, amended 2026-12-01) and listed in
 * Settings ▸ Hotkeys under its name, so they are never rows of the Editor's
 * own key table. The table is made for the surface the Editor hosts
 * (`tableFor`); `COMMANDS` is it for the first surface, as Settings and the
 * Hotkeys lists read it from Home.
 *
 * The table is data and one lookup; the work stays where it was. The commands
 * that need the window (dialogs, saving, leaving) are reached through the
 * `host` the Editor hands in, so the table can be read and tested with no
 * window at all.
 */
import {
  Eye,
  FileOutput,
  FileText,
  Keyboard,
  ListTree,
  Lock,
  MapPin,
  MessageSquareText,
  MessagesSquare,
  PanelLeft,
  PanelRight,
  PanelsLeftRight,
  Redo2,
  RotateCcw,
  SpellCheck,
  Target,
  Undo2,
  Users,
  ZoomIn,
  type IconNode,
} from "lucide";
import type { EditorView } from "prosemirror-view";
import type { SurfaceCommand } from "../../../../src/surface.ts";
import {
  chordHint,
  chordMatches,
  chordsOverlap,
  fileRow,
  FIVE_LINES_DOWN,
  FIVE_LINES_UP,
  GLOBAL_KEYS,
  moveCaretLines,
  moveViewCaretLines,
  webviewCaret,
  isApplicationKey,
  menuChord,
  NEXT_WORKSPACE,
  onMac,
  PREVIOUS_WORKSPACE,
  SPELLCHECK_KEY,
  TEXT_EDITING_KEYS,
  workspaceRows,
  type Chord,
  type KeyPress,
  type DeclaredHotkeys,
  type FileRow,
  type ListedHotkey,
  type WorkspaceKeyTable,
} from "../../toolbox/index.ts";
import { FIRST_SURFACE, hotkeysOf, SURFACES, type HostedSurface } from "../../surfaces/index.ts";
import { ZOOM_LEVELS } from "./paper-zoom.ts";
import { PANEL_IDS, panelLabel, type PanelId } from "./panel-toggles.ts";
import { jumpToScene, type SceneHeading } from "./scene-jump.ts";

/** The Editor's manifest id: whose keys these are (`editorWorkspace.id`). */
const EDITOR = "editor";
/** Its name, which Settings ▸ Hotkeys lists its own keys under (`editorWorkspace.name`). */
const EDITOR_NAME = "Editor";

/** What the window does for the Editor: the parts of a command that need a window. */
export interface EditorActions {
  /** Undo and redo: the same commands the keys run, so Add to Dictionary is undone in its turn. */
  readonly undo: () => void;
  readonly redo: () => void;
  readonly save: () => void;
  /** Open the Export As dialog, which offers every format the script can leave in. */
  readonly exportAs: () => void;
  /** Open Lock this Draft (ADR-0002): the open draft locked, under the name the dialog shows. */
  readonly lockDraft: () => void;
  /** Open the Draft Tree: every draft, locked and open, to read one or move to another. */
  readonly draftTree: () => void;
  readonly toProjects: () => void;
  /** Open Edit Project Details: the name, type, target page count and workspaces. */
  readonly editProjectDetails: () => void;
  /** Open the Settings dialog, the one Home's `[s]` opens. */
  readonly openSettings: () => void;
  readonly toHome: () => void;
  readonly editTitlePage: () => void;
  readonly viewTitlePage: () => void;
  /** Open the Goals dialog (ADR-0040): the same one the word count and the Goal pill open. */
  readonly editGoals: () => void;
  /** Edit ▸ Character List or Location List — a list of one of the surface's kinds: the names autocomplete offers, to add to or remove from. */
  readonly editNameList: (kind: string) => void;
  readonly toggleSpellcheck: () => void;
  /** Whether the spelling pass is on, for the tick beside the item. */
  readonly spellcheckOn: () => boolean;
  /** Draw the paper one level larger or smaller, or back at 100% (`paper-zoom.ts`). */
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly resetZoom: () => void;
  /** Which of the zoom levels the paper is drawn at, smallest first, for View ▸ Zoom's dots. */
  readonly zoomLevel: () => number;
  /** Open the Hotkeys dialog, or close it if it is open. */
  readonly keyboardShortcuts: () => void;
  readonly search: () => void;
  /** Cut, copy, paste and select-all: the same code the keys reach. Where, if anywhere, is the writer's selection. */
  readonly cut: () => void;
  readonly copy: () => void;
  readonly paste: () => void;
  readonly selectAll: () => void;
  /** The misspelt word at a position, if the spelling pass is on and has underlined one there. */
  readonly misspellingAt: (at: number) => Misspelling | undefined;
  /**
   * Open the paper's right-click menu at the caret (the end of a selection),
   * as if the writer had right-clicked there: the Menu key's and Shift+F10's
   * menu (ADR-0034), on a key the writer can change.
   */
  readonly openContextMenu: () => void;
  /** Add Comment: a card over the selection, or the caret's line, ready to type in (`comment-cards.ts`). */
  readonly addComment: () => void;
  /** Whether the paper is a locked draft, read and never changed: what changes it is not offered. */
  readonly readOnly?: () => boolean;
  /**
   * Whether a side panel shows, and hiding or showing it; All Panels together
   * (`panel-toggles.ts`, 2026-12-05). Without them, every panel shows.
   */
  readonly panelShown?: (id: PanelId) => boolean;
  readonly togglePanel?: (id: PanelId) => void;
  readonly allPanelsShown?: () => boolean;
  readonly toggleAllPanels?: () => void;
  /**
   * Whether the comments' cards and lines show (their tints always do), and hiding or showing
   * them all at once (2026-12-05). Without them, they show.
   */
  readonly commentsShown?: () => boolean;
  readonly toggleComments?: () => void;
}

/** A word the spelling pass has underlined, and what can be done about it. */
export interface Misspelling {
  /** The dictionary's, best first. */
  readonly suggestions: () => Promise<readonly string[]>;
  /** Replace the word: one undo step. */
  readonly replace: (text: string) => void;
  /**
   * Make the word right from now on (ADR-0032). On a cue's character name or a
   * heading's location, that name joins this project's list too.
   */
  readonly addToDictionary: () => void;
}

/** What a command is run against. */
export interface CommandHost extends EditorActions {
  /** The editor, or nothing until the manuscript has been read. */
  readonly view: () => EditorView | undefined;
  /** The *Jump to* list, as the toolbox holds it; without it, the scenes are read off the paper. */
  readonly jumpTo?: () => readonly SceneHeading[];
  /** The surface the Editor hosts (ADR-0046). Without one, the first. */
  readonly surface?: HostedSurface;
  /**
   * One line down (`1`) or up (`-1`) that the Editor makes itself rather than
   * the webview (beside a seam, `seam-caret.ts`): answers whether it moved.
   * Up and Down Five Lines step with it first.
   */
  readonly lineStep?: (view: EditorView, direction: 1 | -1) => boolean;
}

/**
 * Who answers the command's key. `editor`: the Editor, while the paper has
 * focus. `window`: the Editor, wherever focus is. `elsewhere`: some other code
 * answers the key (the screenplay surface's keymap, the shell's Escape) and the
 * table only knows it, to draw the hint and the menu item.
 */
export type KeyPlace = "editor" | "window" | "elsewhere";

export type MenuName = "File" | "Edit" | "View";

export interface Command {
  readonly id: string;
  readonly label: string;
  /** A Lucide icon drawn before the label in a menu (ADR-0035). */
  readonly icon?: IconNode;
  /** The key that asks for it: the first of its own keys, the one a hint shows. */
  readonly chord?: Chord;
  /**
   * More keys of its own that ask for it too, each on its own, with any
   * modifier: Search is Alt+Enter and Ctrl+F. (`alsoKeys`, inside a chord, is
   * another name for the same key under the same modifier.)
   */
  readonly alsoChords?: readonly Chord[];
  /** Never given a key, and not listed in Settings ▸ Hotkeys (Settings itself). */
  readonly keyless?: true;
  /** The key is another command's: shown beside this one, and answered by that one. */
  readonly sameKeyAs?: string;
  /**
   * Where the key is answered. Default `editor`. `elsewhere` is only for a key
   * of the fixed set, which other code answers (a test holds it to that).
   */
  readonly keys?: KeyPlace;
  /**
   * A held key asks again, as it repeats. Only for a `window` key, which
   * otherwise answers a held key once so a dialog it opens does not flicker.
   */
  readonly repeats?: true;
  /** The application menu that offers it; a rule is drawn where `group` changes. */
  readonly menu?: { readonly name: MenuName; readonly group: string };
  /** Where the Hotkeys dialog lists a command no menu offers. Default Writing. */
  readonly listedUnder?: MenuName;
  /**
   * Drawn in its menu as a row of steps rather than an item (View ▸ Zoom): −
   * and + run the two commands named, and a dot for each step shows which
   * the writer is on. It has no key of its own; the two commands have theirs.
   */
  readonly steps?: {
    readonly less: string;
    readonly more: string;
    readonly count: number;
    readonly at: (host: CommandHost) => number;
  };
  /**
   * The right-click menu on the paper that offers it. Items are drawn in table
   * order, a rule where `group` changes. A `contextual` group is drawn only
   * where at least one of its commands is available, so Dual Dialogue is not
   * offered in action text; inside a drawn group, an unavailable item is greyed.
   */
  readonly context?: { readonly group: string; readonly contextual?: true };
  /**
   * Its keys are declared at another level of the registry, and the writer's
   * keys for it read from there: a surface's (ADR-0046, amended 2026-12-01),
   * or the application's global keys (`GLOBAL_KEYS`: Undo and Redo, the
   * toolbox survey, 1e). Never listed as a row of the Editor's own.
   */
  readonly declaredKeys?: DeclaredHotkeys;
  /**
   * Its key with Shift held is not this command's: the webview's own
   * selection keys (Ctrl+Shift+Down selects to the paragraph's end) stay theirs.
   */
  readonly notWithShift?: true;
  /** For an item that is on or off. */
  readonly checked?: (host: CommandHost) => boolean;
  /**
   * Whether running it would do anything, for a command that acts at a place.
   * Absent means always. `at` is a document position, defaulting to the caret.
   */
  readonly available?: (host: CommandHost, at: number) => boolean;
  /** Do it. `at` is where, for a command that acts at a place; default the caret. */
  readonly run: (host: CommandHost, at: number) => void;
}

/** Whether the writer has anything selected: what Cut and Copy need. */
const hasSelection = (host: CommandHost): boolean => host.view()?.state.selection.empty === false;

/** Whether the paper may be changed: not while a locked draft is being read. */
const writable = (host: CommandHost): boolean => host.readOnly?.() !== true;

/** Previous or Next Scene, once the manuscript has been read. */
function toScene(host: CommandHost, direction: -1 | 1): void {
  const view = host.view();
  if (view !== undefined) jumpToScene(view, direction, host.jumpTo?.());
}

/** Up Five Lines or Down Five Lines, once the manuscript has been read. */
function toLines(host: CommandHost, direction: -1 | 1): void {
  const view = host.view();
  if (view === undefined) return;
  const own = host.lineStep;
  const webview = own === undefined ? undefined : webviewCaret(view);
  if (own === undefined || webview === undefined) {
    moveViewCaretLines(view, direction);
    return;
  }
  // Each step the Editor's own where it makes one, else the webview's; the
  // editor is told where the caret is first, so its own step starts there.
  moveCaretLines({ step: (way) => (webview.settle(), own(view, way) || webview.step(way)), settle: webview.settle }, direction);
}

/** The caret, where a command that acts at a place is not told where. */
const caretOf = (view: EditorView): number => view.state.selection.head;

/** The surface the host is the Editor of: the first, when it says none. */
const surfaceOf = (host: CommandHost): HostedSurface => host.surface ?? FIRST_SURFACE;

/**
 * **One of the surface's commands, as the Editor runs it**: its key answered
 * while the paper has the keys, read from the surface's own key table; on the
 * right-click menu where it says; greyed where it would do nothing, and never
 * offered over a locked draft. Nothing happens until the manuscript is read.
 */
function fromSurface(command: SurfaceCommand, keys: DeclaredHotkeys): Command {
  const { available } = command;
  return {
    id: command.id,
    label: command.label,
    ...(command.chord === undefined ? {} : { chord: command.chord, declaredKeys: keys }),
    ...(command.context === undefined ? {} : { context: command.context }),
    ...(available === undefined
      ? {}
      : {
          available: (host: CommandHost, at: number) => {
            const view = host.view();
            return view !== undefined && writable(host) && available(view.state, at);
          },
        }),
    run: (host, at) => {
      const view = host.view();
      if (view === undefined) return;
      command.run(at)(view.state, view.dispatch);
      view.focus();
    },
  };
}

/** The Editor's own commands, for a surface: its kinds of named thing, and its title page if it has one. */
const ownCommands = (surface: HostedSurface): readonly Command[] => [
  // File
  // Save Project, Edit Project Details…, Settings…, Open Project… and Go Home are the
  // application's File rows (`FILE_ROWS`, the toolbox survey, 1g), offered in
  // every workspace's File menu; here they are rows of the Editor's own, between its own.
  { ...fromFileRow("save"), run: (host) => host.save() },
  { id: "export-as", label: "Export As…", icon: FileOutput, menu: { name: "File", group: "save" }, run: (host) => host.exportAs() },
  // Drafts (ADR-0002): from the File menu; the draft pill at the foot says which is on the paper (2026-12-03).
  { id: "lock-draft", label: "Lock this Draft…", icon: Lock, menu: { name: "File", group: "drafts" }, run: (host) => host.lockDraft() },
  { id: "draft-tree", label: "Show Draft Tree…", icon: ListTree, menu: { name: "File", group: "drafts" }, run: (host) => host.draftTree() },
  { ...fromFileRow("edit-project-details"), run: (host) => host.editProjectDetails() },
  // No key, by Noah's choice: Home's [s] and this item open it. (Ctrl+, is the
  // usual one, and here it is Previous Scene's.)
  { ...fromFileRow("settings"), keyless: true, run: (host) => host.openSettings() },
  { ...fromFileRow("to-projects"), run: (host) => host.toProjects() },
  // Escape is the shell's: it answers it on every screen (`LEAVE`).
  { ...fromFileRow("to-home"), keys: "elsewhere", run: (host) => host.toHome() },

  // Edit. Undo and Redo are the application's global keys (`GLOBAL_KEYS`, the
  // toolbox survey, 1e): one key each, the writer's to rebind once, for every
  // workspace. The Editor answers them from the paper's own history, before
  // the screenplay surface's own keymap (`editing.ts`) would; they run the
  // same commands. Ctrl+Shift+Z, Undo's key with Shift, redoes (`editor.ts`).
  { id: "undo", label: "Undo", icon: Undo2, ...globalKey("undo"), menu: { name: "Edit", group: "undo" }, run: (host) => host.undo() },
  { id: "redo", label: "Redo", icon: Redo2, ...globalKey("redo"), menu: { name: "Edit", group: "undo" }, run: (host) => host.redo() },
  // The script's own things — its title page, then a list for each kind of
  // named thing the surface tracks (ADR-0046) — together, each opening a
  // dialog; then the writer's goals (tidied, pre-MVP polish, 2026-12-03).
  // The title page is the surface's (an extra hook, ADR-0046); its two items are offered where it has one.
  ...(surface.hooks.titlePage === undefined
    ? []
    : [{ id: "edit-title-page", label: "Edit Title Page…", icon: FileText, menu: { name: "Edit", group: "script" }, run: (host) => host.editTitlePage() } satisfies Command]),
  // Its title is the surface's — Character List, Location List — said as what the item does.
  ...surface.names.kinds.filter((kind) => kind.listed !== false).map(
    (kind, at): Command => ({
      id: `${kind.id}-list`,
      label: `Edit ${kind.title}…`,
      icon: NAME_ICONS[at] ?? Users,
      menu: { name: "Edit", group: "script" },
      run: (host) => host.editNameList(kind.id),
    }),
  ),
  { id: "edit-goals", label: "Edit Goals…", icon: Target, menu: { name: "Edit", group: "goals" }, run: (host) => host.editGoals() },

  // View: how the paper is drawn first — its zoom, then the spelling pass
  // drawn over it — then the title page, then the Hotkeys glance, each a dialog.
  // Zoom is heard wherever focus is, so the webview never takes the key and
  // zooms the whole window; holding it walks the levels. Ctrl+Shift+= is `+`.
  // View offers the two as the Zoom row's − and +, so they are listed there.
  { id: "zoom-in", label: "Zoom In", chord: { key: "=", alsoKeys: ["+", "Add"], mod: true }, keys: "window", repeats: true, listedUnder: "View", run: (host) => host.zoomIn() },
  { id: "zoom-out", label: "Zoom Out", chord: { key: "-", alsoKeys: ["Subtract"], mod: true }, keys: "window", repeats: true, listedUnder: "View", run: (host) => host.zoomOut() },
  { id: "zoom", label: "Zoom", icon: ZoomIn, steps: { less: "zoom-out", more: "zoom-in", count: ZOOM_LEVELS, at: (host) => host.zoomLevel() }, menu: { name: "View", group: "zoom" }, run: () => {} },
  { id: "reset-zoom", label: "Reset Zoom", icon: RotateCcw, chord: { key: "0", mod: true }, keys: "window", menu: { name: "View", group: "zoom" }, run: (host) => host.resetZoom() },
  // The switch's name, icon and key are the toolbox's, as Notes' are (the toolbox survey, 1c).
  {
    id: "toggle-spellcheck",
    label: SPELLCHECK_KEY.label,
    icon: SpellCheck,
    chord: SPELLCHECK_KEY.chord,
    menu: { name: "View", group: "spelling" },
    checked: (host) => host.spellcheckOn(),
    run: (host) => host.toggleSpellcheck(),
  },
  // The side panels, each on its own and then all together (`panel-toggles.ts`,
  // 2026-12-05): ticked while they show. Heard wherever focus is, as zoom is.
  // F6 to F9, the panels in order, left column then right; Ctrl+\ for all.
  ...PANEL_IDS.map(
    (panel, at): Command => ({
      id: `panel-${panel}`,
      label: panelLabel(panel, surface.jumpTo.title),
      icon: at < 2 ? PanelLeft : PanelRight,
      chord: { key: `F${6 + at}` },
      keys: "window",
      menu: { name: "View", group: "panels" },
      checked: (host) => host.panelShown?.(panel) ?? true,
      run: (host) => host.togglePanel?.(panel),
    }),
  ),
  {
    id: "all-panels",
    label: "All Panels",
    icon: PanelsLeftRight,
    chord: { key: "\\", mod: true },
    keys: "window",
    menu: { name: "View", group: "panels" },
    checked: (host) => host.allPanelsShown?.() ?? true,
    run: (host) => host.toggleAllPanels?.(),
  },
  // Every comment's card and line, hidden or shown at once; the tints stay (2026-12-05).
  // Only what is drawn: the script and what is saved never change. Ctrl+/,
  // the key other editors comment with.
  {
    id: "comments",
    label: "Comments",
    icon: MessagesSquare,
    chord: { key: "/", mod: true },
    keys: "window",
    menu: { name: "View", group: "comments" },
    checked: (host) => host.commentsShown?.() ?? true,
    run: (host) => host.toggleComments?.(),
  },
  ...(surface.hooks.titlePage === undefined
    ? []
    : [{ id: "view-title-page", label: "View Title Page…", icon: Eye, menu: { name: "View", group: "title-page" }, run: (host) => host.viewTitlePage() } satisfies Command]),
  // One of the application's global keys (the toolbox survey, 1f): Ctrl+K is
  // answered by the application wherever focus is, in every workspace, and
  // opens the glance for whichever is on screen. Offered here in View.
  { id: "keyboard-shortcuts", label: "Show Hotkeys…", icon: Keyboard, ...globalKey("keyboard-shortcuts"), keys: "elsewhere", menu: { name: "View", group: "shortcuts" }, run: (host) => host.keyboardShortcuts() },

  // The workspace bar's tabs, Alt and each manifest's key, are listed here too,
  // just before these two — read from the registry, not written in this table
  // (`withWorkspaceTabs`), so a workspace added or taken away is listed or not
  // without a line here. The shell answers all of them (`workspace-keys.ts`).
  { id: "previous-workspace", label: "Previous Workspace", chord: PREVIOUS_WORKSPACE, keys: "elsewhere", listedUnder: "View", run: () => {} },
  { id: "next-workspace", label: "Next Workspace", chord: NEXT_WORKSPACE, keys: "elsewhere", listedUnder: "View", run: () => {} },

  // Alt+Enter is heard wherever focus is (the desk design, §2.5), and Ctrl+F
  // too: the key a writer from anywhere else will reach for first (Noah).
  // On a Mac ⌘F first, so the hint says what Find is in every Mac app; ⌥↩ still works (2026-12-06).
  {
    id: "search",
    label: "Search",
    chord: { key: "Enter", alt: true, mac: { key: "f", mod: true } },
    alsoChords: [{ key: "f", mod: true, mac: { key: "Enter", alt: true } }],
    keys: "window",
    run: (host) => host.search(),
  },

  // The caret to the previous or next scene heading (`scene-jump.ts`). `<` and
  // `>` are Shift+, and Shift+. on a US keyboard, so either is heard. On a Mac
  // only with Shift (⇧⌘, and ⇧⌘.): ⌘, is Settings there, as in every Mac app.
  {
    id: "previous-scene",
    label: "Previous Scene",
    chord: { key: "<", alsoKeys: [","], mod: true, mac: { key: ",", alsoKeys: ["<"], mod: true, shift: true } },
    run: (host) => toScene(host, -1),
  },
  {
    id: "next-scene",
    label: "Next Scene",
    chord: { key: ">", alsoKeys: ["."], mod: true, mac: { key: ".", alsoKeys: [">"], mod: true, shift: true } },
    run: (host) => toScene(host, 1),
  },

  // The caret five lines up or down, exactly as five presses of Up or Down
  // (`caret-lines.ts`; 2026-12-05, replacing #179's Scroll Up and Down): the
  // paper follows the caret as it does for Down. Heard while the paper has the
  // keys; a held key moves on, paced as Down is. With Shift they stay the
  // webview's selection keys.
  { ...FIVE_LINES_UP, notWithShift: true, run: (host) => toLines(host, -1) },
  { ...FIVE_LINES_DOWN, notWithShift: true, run: (host) => toLines(host, 1) },

  // The right-click menu, at the caret, from the keyboard (Noah). The Menu key
  // and Shift+F10 open it too, as a native menu opens (ADR-0034); those two are
  // typing keys of the fixed set (`TYPING_KEYS`) and the Editor answers them
  // itself, and this one the writer may change. Ctrl with Alt is allowed here because Enter is a named key, never a
  // character AltGr types (`ctrlAltAllowed`).
  { id: "context-menu", label: "Right-Click Menu", chord: { key: "Enter", mod: true, alt: true }, run: (host) => host.openContextMenu() },

  // The clipboard and selection. The keys are the webview's and the surface's
  // (`clipboard.ts`), typing keys of the fixed set (`TYPING_KEYS`): the table
  // knows them to draw the hint, and the items reach that same code through
  // the host (ADR-0034).
  // Their names, icons and keys are the toolbox's text-editing keys, as Notes' are (1d).
  { ...textKey("cut"), keys: "elsewhere", context: { group: "clipboard" }, available: (host) => writable(host) && hasSelection(host), run: (host) => host.cut() },
  { ...textKey("copy"), keys: "elsewhere", context: { group: "clipboard" }, available: hasSelection, run: (host) => host.copy() },
  { ...textKey("paste"), keys: "elsewhere", context: { group: "clipboard" }, available: writable, run: (host) => host.paste() },
  { ...textKey("select-all"), keys: "elsewhere", context: { group: "clipboard" }, run: (host) => host.selectAll() },

  // A comment over the selection, or the caret's line (ADR-0018). Ctrl+M,
  // heard wherever focus is, and not while a dialog is open (`editor.ts`).
  // Ctrl+Alt+M, the other word processors' key, cannot be one here: Ctrl and
  // Alt with a letter is AltGr typing it (`ctrlAltAllowed`); Shift is never
  // counted, so Ctrl+M is the nearest. On a Mac ⇧⌘M: ⌘M minimizes the window
  // there, in every app.
  {
    id: "add-comment",
    label: "Add Comment",
    icon: MessageSquareText,
    chord: { key: "m", mod: true, mac: { key: "m", mod: true, shift: true } },
    keys: "window",
    context: { group: "comment" },
    available: (host, at) => {
      const view = host.view();
      // Not while the comments are hidden, where its card could not be seen (2026-12-05).
      return view !== undefined && writable(host) && host.commentsShown?.() !== false && surfaceOf(host).comments.range(view.state, at) !== undefined;
    },
    run: (host) => host.addComment(),
  },

];

/** One of the application's File rows, as a row of this table: its id, name, icon, key and group in File. */
function fromFileRow(id: FileRow["id"]): Pick<Command, "id" | "label" | "icon" | "chord" | "menu"> {
  const row = fileRow(id);
  return { id: row.id, label: row.label, icon: row.icon, ...(row.chord === undefined ? {} : { chord: row.chord }), menu: { name: "File", group: row.group } };
}

/** One of the application's global keys, as a row of this table: its own key, and the writer's read from the registry. */
function globalKey(id: string): Pick<Command, "chord" | "declaredKeys"> {
  return { chord: GLOBAL_KEYS.listed().find((row) => row.id === id)!.defaults[0]!, declaredKeys: GLOBAL_KEYS };
}

/** One of the toolbox's text-editing keys, as a row of this table: its id, name, icon and key. */
function textKey(id: (typeof TEXT_EDITING_KEYS)[number]["id"]): Pick<Command, "id" | "label" | "icon" | "chord"> {
  const key = TEXT_EDITING_KEYS.find((each) => each.id === id)!;
  return { id: key.id, label: key.label, ...("icon" in key ? { icon: key.icon } : {}), chord: key.chord };
}

/** The names' items' icons, a kind each, in the order the surface declares them: people, then places. */
const NAME_ICONS: readonly IconNode[] = [Users, MapPin];

const tables = new WeakMap<HostedSurface, readonly Command[]>();

/**
 * **The command table, for the surface the Editor hosts**: the Editor's own,
 * with the surface's commands added. Those with a key sit among the writing
 * keys, before the right-click menu's, as Ctrl+1…7 always have; those offered
 * only on the right-click menu come after the Editor's own items there. The
 * same table every time it is asked for one surface.
 */
export function tableFor(surface: HostedSurface): readonly Command[] {
  let table = tables.get(surface);
  if (table === undefined) {
    const own = ownCommands(surface);
    const keys = hotkeysOf(surface);
    const added = surface.commands.map((command) => fromSurface(command, keys));
    const keyed = added.filter((command) => command.chord !== undefined);
    const offered = added.filter((command) => command.chord === undefined);
    const at = own.findIndex((command) => command.id === "context-menu");
    table = [...own.slice(0, at), ...keyed, ...own.slice(at), ...offered];
    tables.set(surface, table);
  }
  return table;
}

/** The table for the first surface: what Settings and the Hotkeys lists read from Home. */
export const COMMANDS: readonly Command[] = tableFor(FIRST_SURFACE);

/** The table a host runs: its surface's. */
export const commandsOf = (host: CommandHost): readonly Command[] => tableFor(surfaceOf(host));

/**
 * The table as the Hotkeys lists read it: with a row for each workspace tab's
 * key — `Notes [Alt + 2]`, from the workspaces the application offers now
 * (`hotkeys.ts`, ADR-0045) — just before Previous Workspace. Listed only: the
 * shell answers those keys, and there is nothing for the Editor to run.
 */
export function withWorkspaceTabs(table: readonly Command[] = COMMANDS): readonly Command[] {
  const tabs = workspaceRows().map(
    (row): Command => ({ id: row.id, label: row.label, chord: row.chord, keys: "elsewhere", listedUnder: "View", run: () => {} }),
  );
  const at = table.findIndex((command) => command.id === "previous-workspace");
  return [...table.slice(0, at), ...tabs, ...table.slice(at)];
}

export function commandById(id: string, table: readonly Command[] = COMMANDS): Command | undefined {
  return table.find((command) => command.id === id);
}

// --- Keys: the table's, and the writer's -----------------------------------------

/** The writer's own keys, by command id: only the commands whose keys they changed. */
let writersKeys: Readonly<Record<string, readonly Chord[]>> = {};
const keysChanged = new Set<() => void>();

/**
 * Use the writer's own keys from now on (`Settings.keyBindings`), and tell
 * whatever draws a hint. A command not in `bindings`, or whose keys are
 * fixed, keeps its own.
 */
export function useKeyBindings(bindings: Readonly<Record<string, readonly Chord[]>>): void {
  writersKeys = bindings;
  // The surfaces' keys are theirs (`hotkeysOf`); the registry hands them the
  // same bindings, and so does this, before anything draws a hint again.
  for (const surface of SURFACES) hotkeysOf(surface).use(bindings);
  for (const told of keysChanged) told();
}

/** Be told when the writer's keys change. Answers the call that stops it. */
export function whenKeyBindingsChange(told: () => void): () => void {
  keysChanged.add(told);
  return () => keysChanged.delete(told);
}

/** A command's own keys, as the table gives them. */
export function defaultChords(command: Command): readonly Chord[] {
  return command.chord === undefined ? [] : [command.chord, ...(command.alsoChords ?? [])];
}

/** Listed in Settings ▸ Hotkeys: in a menu or with a key, and never Settings itself. */
export function isListed(command: Command): boolean {
  return command.keyless !== true && command.steps === undefined && (command.menu !== undefined || command.chord !== undefined);
}

/**
 * Whether its key is one of the application's fixed set: an application key
 * (Save Project's Ctrl+S, Home's Escape, the tabs) or one of the Editor's
 * typing keys (the clipboard's). Fixed by its key, never by a flag of its own.
 */
export function isFixed(command: Command): boolean {
  return defaultChords(command).some((chord) => isApplicationKey(chord) || isTypingKey(chord));
}

/** Whether the writer may change its keys: listed, and its key is not one of the fixed set. */
export function isRebindable(command: Command): boolean {
  return isListed(command) && !isFixed(command);
}

/** Every key that asks for it now: the writer's, where they changed them, else its own. */
export function chordsOf(command: Command): readonly Chord[] {
  if (command.declaredKeys !== undefined) return command.declaredKeys.chordsOf(command.id);
  return (isRebindable(command) ? writersKeys[command.id] : undefined) ?? defaultChords(command);
}

/** The command a key press asks for in this place, if it asks for one. */
export function commandForKey(press: KeyPress, place: KeyPlace, table: readonly Command[] = COMMANDS): Command | undefined {
  return table.find(
    (command) =>
      (command.keys ?? "editor") === place &&
      !(command.notWithShift === true && press.shiftKey === true) &&
      chordsOf(command).some((chord) => chordMatches(chord, press)),
  );
}

/**
 * Whether a key press is one of a command's own keys that the writer took
 * away, and that nothing in this place answers now. Swallowed, so the code
 * underneath (the surface's Ctrl+1…7) does not answer it either: a key the
 * writer took away does nothing.
 */
export function keyTakenAway(press: KeyPress, place: KeyPlace, table: readonly Command[] = COMMANDS): boolean {
  return (
    commandForKey(press, place, table) === undefined &&
    table.some(
      (command) =>
        isRebindable(command) &&
        (command.keys ?? "editor") === place &&
        !(command.notWithShift === true && press.shiftKey === true) &&
        defaultChords(command).some((chord) => chordMatches(chord, press)),
    )
  );
}

/**
 * **The Editor's typing keys**: the Editor's part of the application's fixed
 * set (ADR-0045, amended 2026-12-01). The screenplay surface's own keys
 * (`element-keys.ts`, `editing.ts`), the webview's clipboard, and the menus'
 * access keys: never the writer's to change, and never given to a command.
 * Settings ▸ Hotkeys lists every one, greyed and locked, after the Editor's
 * commands. Shift is never counted, so Tab is Shift+Tab too.
 */
export const TYPING_KEYS: readonly { readonly id: string; readonly label: string; readonly chords: readonly Chord[] }[] = [
  { id: "typing-new-element", label: "New Element", chords: [{ key: "Enter" }, { key: "Enter", mod: true }] },
  { id: "typing-element-type", label: "Next or Previous Element Type", chords: [{ key: "Tab" }] },
  { id: "typing-join-before", label: "Join with the Element Before", chords: [{ key: "Backspace" }, { key: "Backspace", mod: true }] },
  { id: "typing-join-after", label: "Join with the Element After", chords: [{ key: "Delete" }, { key: "Delete", mod: true }] },
  { id: "typing-bold", label: "Bold", chords: [{ key: "b", mod: true }] },
  { id: "typing-italic", label: "Italic", chords: [{ key: "i", mod: true }] },
  { id: "typing-underline", label: "Underline", chords: [{ key: "u", mod: true }] },
  // The toolbox's text-editing keys, under the ids they were always listed by.
  ...TEXT_EDITING_KEYS.map((key) => ({ id: `typing-${key.id}`, label: key.label, chords: [key.chord] })),
  { id: "typing-menu-key", label: "Right-Click Menu (Menu key, Shift + F10)", chords: [{ key: "ContextMenu" }, { key: "F10" }] },
  { id: "typing-file-menu", label: "File menu", chords: [menuChord("f")] },
  { id: "typing-edit-menu", label: "Edit menu", chords: [menuChord("e")] },
  { id: "typing-view-menu", label: "View menu", chords: [menuChord("v")] },
];

/**
 * A typing key as this keyboard has it. On a Mac the right-click menu's row is
 * Shift+F10 alone (Fn too, on a Mac keyboard), which the app answers itself
 * (`asksForRightClickMenu`): a Mac keyboard has no Menu key (2026-12-06).
 */
function forThisKeyboard(key: (typeof TYPING_KEYS)[number]): (typeof TYPING_KEYS)[number] {
  if (!onMac() || key.id !== "typing-menu-key") return key;
  return { id: key.id, label: "Right-Click Menu (⇧F10)", chords: [{ key: "F10", shift: true }] };
}

/** The typing keys, one entry a key: what no command of the Editor may be given (`EDITOR_KEY_TABLE.reserved`). */
export const RESERVED_KEYS: readonly { readonly label: string; readonly chord: Chord }[] = TYPING_KEYS.flatMap((key) =>
  key.chords.map((chord) => ({ label: key.label, chord })),
);

function isTypingKey(chord: Chord): boolean {
  return RESERVED_KEYS.some((key) => chordsOverlap(key.chord, chord));
}

/**
 * Every row of the Editor's in Settings ▸ Hotkeys: its commands, each the
 * writer's to rebind, then its typing keys, locked; then the keys of the
 * surfaces it hosts, each under the surface's name (ADR-0046, amended
 * 2026-12-01). A command whose key is an application key or a typing key is
 * listed by that row, not twice.
 */
export function shortcutCommands(): readonly ListedHotkey[] {
  return [...listedCommands(), ...SURFACES.flatMap((surface) => hotkeysOf(surface).listed())];
}

/** The Editor's own rows in Settings ▸ Hotkeys, under the ids the writer's keys are kept by. */
function listedCommands(): readonly ListedHotkey[] {
  // Answered only while the Editor is on screen: another workspace may have the same key.
  // A surface's keys are its own table's (`hotkeysOf`), listed under its name.
  const commands = COMMANDS.filter((command) => isRebindable(command) && command.declaredKeys === undefined).map((command) => ({
    id: command.id,
    label: command.label,
    defaults: defaultChords(command),
    fixed: false,
    scope: EDITOR,
    heading: EDITOR_NAME,
  }));
  const typing = TYPING_KEYS.map(forThisKeyboard).map((key) => ({
    id: key.id,
    label: key.label,
    defaults: key.chords,
    fixed: true,
    scope: EDITOR,
    heading: EDITOR_NAME,
  }));
  return [...commands, ...typing];
}

/**
 * **The command table, as the Editor declares it** (`editorWorkspace.hotkeys`,
 * ADR-0046): Settings ▸ Hotkeys lists its rows from launch, and the writer's
 * own keys come back through `useKeyBindings` under the same ids as always.
 * The Editor answers the keys itself, where each one says (`KeyPlace`).
 */
export const EDITOR_KEY_TABLE: WorkspaceKeyTable = {
  listed: listedCommands,
  reserved: RESERVED_KEYS.map((key) => ({ ...key, scope: EDITOR })),
  taken: () => takenKeys(),
  use: (bindings) => useKeyBindings(bindings),
};

/** Every key the table and the writer have given its commands, and the typing keys. */
export function takenKeys(): readonly { readonly label: string; readonly chord: Chord }[] {
  const own = COMMANDS.filter((command) => command.declaredKeys === undefined);
  return [...own.flatMap((command) => chordsOf(command).map((chord) => ({ label: command.label, chord }))), ...RESERVED_KEYS];
}

/** The hint beside a command — `[Ctrl + S]` — or nothing if it has no key. */
export function hintOf(command: Command): string | undefined {
  const chord = command.sameKeyAs === undefined ? chordsOf(command)[0] : chordsOf(commandById(command.sameKeyAs) ?? command)[0];
  return chord === undefined ? undefined : chordHint(chord);
}

/** Every hint for a command, one for each key that asks for it: `[Alt + Enter]`, `[Ctrl + F]`. */
export function hintsOf(command: Command): readonly string[] {
  return chordsOf(command).map(chordHint);
}

/** Whether running it at `at` (default: the caret) would do anything. */
export function isAvailable(command: Command, host: CommandHost, at?: number): boolean {
  return command.available === undefined || command.available(host, at ?? caretAt(host));
}

/** Run it, at `at` (default: the caret). */
export function runCommand(command: Command, host: CommandHost, at?: number): void {
  command.run(host, at ?? caretAt(host));
}

function caretAt(host: CommandHost): number {
  const view = host.view();
  return view === undefined ? 0 : caretOf(view);
}
