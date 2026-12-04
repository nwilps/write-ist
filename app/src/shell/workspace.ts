/**
 * What a workspace declares to the shell (ADR-0005).
 *
 * > Workspaces use the same shape. The shell hosts them through a uniform
 * > registry; each declares itself — its name, its place in the workspace bar,
 * > which formats show it by default — and the shell hosts it without knowing
 * > what it is. […] Get this right and a new workspace is a manifest; get it
 * > wrong and every workspace is surgery in the shell.
 *
 * Three workspaces come through it: the Editor, Notes and Plan
 * (`app/src/workspaces/registry.ts`), each a manifest and a folder of its own.
 * Which of them a project shows is the project's (Edit Project Details,
 * `src/project/details.ts`); the shell shows those, and every workspace that is
 * `alwaysOn`. That is the whole point of the manifest: the next workspace (the
 * Log, say) arrives as an entry in the registry rather than as a change in
 * here. ADR-0005 records that stating this rule is what failed last time —
 * v1's architecture document already said modes must never be hard-coded into
 * the shell, and v1 still produced a 3,535-line `Draft.tsx`.
 *
 * **This is a doorway, not a plugin system.** It is a list in code and a typed
 * shape; nothing is loaded from anywhere. Everything below is what a workspace
 * may be given or asked, and none of it names what a workspace holds.
 *
 * **What a workspace is given is the toolbox** (`Toolbox`, ADR-0045): one
 * versioned object, handed to `mount`, through which a workspace reaches
 * everything the application already does — its files, the writer's place,
 * spellcheck, the pills, hotkeys, settings, menus and dialogs. It is a public
 * contract: a call is added freely, and is removed or renamed only by a dated
 * amendment to ADR-0045. `docs/WORKSPACES.md` is the guide, and
 * `app/src/workspaces/_template/` the folder to copy. A workspace imports from
 * `app/src/toolbox/` and nothing else of the application's.
 *
 * So the rule has a form a test can fail on, and
 * `test/app/shell-knows-nothing.test.ts` is it.
 */
import type { IconNode } from "lucide";
import type { Project } from "../../../src/project/bundle.ts";
import type { Ledger } from "../../../src/project/ledger.ts";
import type { ProjectDetails } from "../../../src/project/details.ts";
import type { StatusAside } from "../../../src/status-aside.ts";
import type { WorkspaceFiles } from "../../../src/project/workspace-files.ts";
import type { WorkspacePlace } from "../../../src/project/workspace-places.ts";
import type { WordAt } from "../../../src/spelling/plain.ts";
import type { ByHand, NamedKind, NamedThings } from "../../../src/names/named-things.ts";
import type { WorkspaceSetting } from "../../../src/settings/workspace-settings.ts";
import type { ContextMenu, ContextMenuSpec } from "../menus/context-menu.ts";
import type { DropMenu, MenuSpec } from "../menus/drop-menu.ts";
import type { ConfirmSpec } from "../screens/confirm-dialog.ts";
import type { ProjectDetailsRoute } from "../screens/project-dialogs.ts";
import type { Chord } from "../screens/shortcuts.ts";

/**
 * How a workspace has the open project's details edited (Edit Project
 * Details): where the dialog goes, how a rename's move fits around the
 * workspace's own writing, and what to do when it closes. The shell follows
 * the name and the workspaces shown itself.
 */
export type DetailsRequest = Omit<ProjectDetailsRoute, "renamed" | "detailsChanged">;

/** Where the Settings dialog goes, and what to do when it closes. */
export interface SettingsRequest {
  readonly into: HTMLElement;
  readonly closed: () => void;
  /** The section shown first: Hotkeys, from View ▸ Hotkeys' "All Hotkeys in Settings". Default General. Added 2026-12-02. */
  readonly opensAt?: "Hotkeys";
}

/** What a workspace says of its File menu (`toolbox.menus.fileMenu`). */
export interface FileMenuSpec {
  /** Save Project: save the workspace's work now. */
  readonly save: () => void;
  /** Where Settings and Edit Project Details go over: the workspace's element. */
  readonly into: HTMLElement;
  /** Settings closed: take the keys back. */
  readonly closed: () => void;
}

/** Where a workspace's work stands against the disk. */
export type SaveState = "saved" | "unsaved" | "saving";

/**
 * The toolbox's version. **A public contract** (ADR-0045): calls are added
 * without changing it; a call removed or renamed, or one whose promise
 * changes, raises it — and only by a dated amendment to ADR-0045. Version 2
 * (2026-12-01) retired the calls the context had before the toolbox, and
 * `hotkeys.add` with them: every key a workspace has is declared in its
 * manifest (`WorkspaceManifest.hotkeys`), and is the writer's to rebind.
 * Version 3 (2026-12-02) made Ctrl+K, Ctrl+Z and Ctrl+Y the application's
 * global keys (Hotkeys, Undo, Redo): `declareHotkeys` and
 * `declareSurfaceHotkeys` refuse them, as they refuse Escape and Ctrl+S.
 */
export const TOOLBOX_VERSION = 3;

/**
 * The names file, opened for the kinds a workspace declares
 * (`toolbox.names.open`): what the writer added to and removed from each
 * list by hand.
 */
export interface NamesFile<K extends string = string> {
  /** What it holds; nothing by hand when there is none. Rejects when it will not read, and then nothing may write over it. */
  readonly read: () => Promise<ByHand<K>>;
  /**
   * Write it, whole or not at all. `project` is where the project is now,
   * for a write queued behind a rename; another project's is refused.
   */
  readonly write: (byHand: ByHand<K>, project?: Project) => Promise<void>;
}

/**
 * One range a writer jumps between (*Jump to*, ADR-0046): a scene, in the
 * screenplay. Places are positions in the document as it is now.
 */
export interface JumpRange {
  /** Its text as written: the heading that starts it. */
  readonly text: string;
  /** Where it starts: the start of its heading's text. */
  readonly start: number;
  /** Where its heading's text ends, which is where a jump puts the caret. */
  readonly end: number;
}

/** A key someone has, by whose it is: `{ label: "Bold", chord: Ctrl+B }`. */
export interface TakenKey {
  readonly label: string;
  readonly chord: Chord;
  /**
   * The workspace whose key it is, answered only while that workspace is on
   * screen; none for the application's own keys, which are everyone's.
   */
  readonly scope?: string;
}

/** A command as Settings ▸ Hotkeys lists it. */
export interface ListedHotkey {
  /** Stable: the writer's own keys for it are kept under this id in their settings. */
  readonly id: string;
  readonly label: string;
  /** Its own keys, before the writer changed any. */
  readonly defaults: readonly Chord[];
  /**
   * Locked: one of the application's fixed set (its own keys, the Editor's
   * typing keys), listed greyed and never the writer's to change. Never a
   * workspace's to choose: every key a workspace declares is rebindable.
   */
  readonly fixed: boolean;
  /**
   * The workspace that answers it: its keys clash only with that workspace's
   * other keys and the application's own. None means everywhere.
   */
  readonly scope?: string;
  /**
   * The heading Settings ▸ Hotkeys lists it under: a surface's name, for a key
   * a surface declares (ADR-0046, amended 2026-12-01). None for every other.
   */
  readonly heading?: string;
}

/**
 * **A workspace's own table of keys, which the writer may rebind** in
 * Settings ▸ Hotkeys (`WorkspaceManifest.hotkeys`). The workspace answers its
 * keys itself, where and when it chooses — the Editor's, some only while the
 * paper has the keys, some wherever focus is; the application lists them,
 * keeps the writer's own in their settings and hands them back through `use`.
 * **Every one is the writer's to rebind**: there is no way to lock one.
 * Declared in the manifest, not added at mount, because Settings lists them
 * from Home too, before any project is open. Added 2026-12-01 (ADR-0046).
 *
 * Most workspaces make one with `declareHotkeys` (the toolbox's public
 * module) from a list of names and keys, as Notes and Plan do; the Editor's
 * command table is written out by hand.
 */
export interface WorkspaceKeyTable {
  /**
   * What Settings ▸ Hotkeys lists, in order: its commands, rebindable, then
   * any of the application's fixed set that is only this workspace's (the
   * Editor's typing keys), locked.
   */
  readonly listed: () => readonly ListedHotkey[];
  /** Keys none of its commands may be given: the Editor's typing keys, the menus' access keys among them. */
  readonly reserved: readonly TakenKey[];
  /** Every key it answers now, the writer's included. */
  readonly taken: () => readonly TakenKey[];
  /** The writer's own keys, by id, as Settings keeps them: answer these from now on. */
  readonly use: (bindings: Readonly<Record<string, readonly Chord[]>>) => void;
  /**
   * Something View ▸ Hotkeys draws after this table's rows, if anything: the
   * screenplay's Tab order, drawn as a loop. Added 2026-12-02 (the toolbox
   * survey, 1f).
   */
  readonly glance?: KeyGlance;
}

/** A drawing View ▸ Hotkeys shows after a table's rows, and how many rows tall it is, to balance the columns. */
export interface KeyGlance {
  readonly draw: () => HTMLElement;
  readonly rows: number;
}

/**
 * The draft pill: which draft is on the paper (pre-MVP polish, 2026-12-03).
 * A locked one is drawn with a lock; an open one with a question mark, as the
 * name its next lock will take is not yet a draft's.
 */
export type { StatusAside };

export interface DraftPill {
  /** What it says after its icon: the bare name, `1.1` (2026-12-03). */
  readonly text: string;
  readonly locked: boolean;
  /** What a screen reader hears, and the tooltip says: `Locked draft: Draft 1.1`. */
  readonly label: string;
}

/** A goal for the Goal pill: what it says, and the hooks the stylesheet colours it by. */
export interface GoalPill {
  readonly text: string;
  /**
   * What `text` is, in full, for a screen reader and the tooltip (optional;
   * 2026-12-03): the pill shows only its numbers, so this says whose they are.
   */
  readonly label?: string;
  readonly kind: string;
  readonly state: string;
}

/**
 * **The toolbox: everything a workspace is given** (ADR-0045), version
 * `TOOLBOX_VERSION`. Nothing in it names a surface or a workspace.
 *
 * Grouped by what it is for; each call is one line (`docs/WORKSPACES.md`
 * has an example of every one). The flat calls the context had before the
 * toolbox — `filesystem`, `places`, `workspacePlaces`, `setStatus` and the
 * rest — retired in version 2 (ADR-0045, amended 2026-12-01).
 */
export interface Toolbox {
  /** Which version of this contract it is. */
  readonly version: typeof TOOLBOX_VERSION;
  /** Which workspace this toolbox is for: its manifest's id and name. */
  readonly workspace: { readonly id: string; readonly name: string };
  /**
   * Which project is open — a path and what its marker says (ADR-0015). **As it
   * is now**: a rename moves the folder while the workspace stays up, so read
   * this when it is needed rather than keeping it.
   */
  readonly project: Project;

  /**
   * **Files** — the files and folders the manifest declares (`files`), and
   * nothing else: paths inside the project's folder, `"notes/Ideas.md"`.
   * Read, open for saving (the safe save, autosave and the save pill), list,
   * make, move (never over another file) and delete (for good: ask first).
   * See `src/project/workspace-files.ts`.
   */
  readonly files: WorkspaceFiles;

  /**
   * **Place memory** — where the writer was in this workspace of this project
   * (a caret, a scroll, which tabs), kept in `workspace-places.txt` in app
   * data, never in the project (ADR-0009, ADR-0012). The one place store:
   * every workspace's, the Editor's included (ADR-0045, amended 2026-11-30).
   * A place is a few named whole numbers and short texts; `item` keeps one for
   * each thing in the workspace (each note, by name; each of the Editor's
   * drafts, by its file).
   *
   * Most workspaces need only `recall`, `openedAt`, `moved` and `keep`: say
   * where it opened, say "the writer moved" as they do, and `keep` on the way
   * out. The waiting, and writing only a place that moved, are the toolbox's.
   */
  readonly memory: {
    /** The place kept, or `undefined`. Never rejects. */
    readonly recall: (item?: string) => Promise<WorkspacePlace | undefined>;
    /**
     * Keep it, now and whatever it is. Answers `false`, keeping nothing, when
     * there is nowhere to keep it yet; rejects, writing nothing, when the file
     * there will not read.
     */
    readonly remember: (place: WorkspacePlace, item?: string) => Promise<boolean>;
    /** Forget an item's place, or move it to a new name. */
    readonly forget: (item: string, movedTo?: string) => Promise<void>;
    /**
     * Where the workspace, or one item, opened — a place recalled and used,
     * or the start. Until the writer moves from it, `keep` writes nothing, so
     * an item only looked at is given no place of its own. Added 2026-11-30.
     */
    readonly openedAt: (place: WorkspacePlace | undefined, item?: string) => void;
    /**
     * The writer moved, in the workspace or in one item. Once they have
     * rested (five seconds with no other move) `where` is asked, and its
     * answer kept as `keep` keeps it. A later move replaces the one waiting.
     * Added 2026-11-30.
     */
    readonly moved: (where: () => WorkspacePlace | undefined, item?: string) => void;
    /**
     * Keep this place now — on switching away, closing an item, leaving — if
     * it is not the one last kept or opened at. A rest waiting for the same
     * item is dropped: this is newer. Never rejects: losing a place costs a
     * scroll, never a word. Added 2026-11-30.
     */
    readonly keep: (place: WorkspacePlace | undefined, item?: string) => Promise<void>;
    /** Drop a rest that is waiting, keeping nothing: the workspace is coming down. Added 2026-11-30. */
    readonly stop: () => void;
  };

  /**
   * **Spellcheck** — the application's dictionary, the one the Editor uses
   * (ADR-0032): offline, and a word added here is added everywhere.
   * `available` is false when there is none; then nothing else answers.
   */
  readonly spelling: {
    readonly available: boolean;
    /** The words in `text` the dictionary does not know, where they are. */
    readonly check: (text: string) => Promise<readonly WordAt[]>;
    /** Which of these words the dictionary does not know. */
    readonly misspelled: (words: readonly string[]) => Promise<readonly string[]>;
    readonly suggest: (word: string) => Promise<readonly string[]>;
    /** Add a word to the writer's own dictionary. Answers whether it was new. */
    readonly addWord: (word: string) => Promise<boolean>;
    /**
     * Take a word the writer added out of their dictionary again — an undone
     * Add to Dictionary. The shipped dictionary is never changed. Answers
     * whether it was one of theirs. Added 2026-12-01 (ADR-0046).
     */
    readonly removeWord: (word: string) => Promise<boolean>;
    /**
     * Hear every word added to the dictionary or taken out of it, by anyone —
     * Settings ▸ Dictionary, or Add to Dictionary in this workspace or
     * another — so a pass that keeps verdicts can ask again about that word.
     * Answers how to stop. Added 2026-12-02.
     */
    readonly whenChanged: (heard: (word: string) => void) => () => void;
  };

  /**
   * **Pills** — the furniture at the foot of the desk. The shell draws them;
   * what they say is the workspace's, and each workspace's are its own.
   */
  readonly pills: {
    /**
     * The counts pill, bottom right: a short line. `""` hides it. With
     * `aside` (added 2026-12-03, optional, so `TOOLBOX_VERSION` stays 3) the
     * line is not the usual one — a selection's words in the total's place —
     * and the pill says what it is (`label`, to a screen reader and as its
     * tooltip) and keeps the width of the usual line (`holds`).
     */
    readonly setStatus: (text: string, aside?: StatusAside) => void;
    /** The Goal pill, bottom left, or hide it with `undefined` (ADR-0040). */
    readonly setGoal: (pill: GoalPill | undefined) => void;
    /** The writer pressed the counts pill or the Goal pill. Answers how to stop listening. */
    readonly whenGoalsAsked: (act: () => void) => () => void;
    /**
     * The draft pill, bottom left directly above the project's name (a row
     * up since 2026-12-04), or hide it with `undefined`: which draft is on
     * the paper. Added 2026-12-03; an addition, so `TOOLBOX_VERSION` stays 3.
     */
    readonly setDraft: (pill: DraftPill | undefined) => void;
    /** The writer pressed the draft pill. Answers how to stop listening. Added 2026-12-03. */
    readonly whenDraftAsked: (act: () => void) => () => void;
    /** The save pill. A workspace that opens its files through `files` need not call this. */
    readonly setSaved: (state: SaveState) => void;
    /** The spellcheck pill: shown while this workspace's spellcheck is on. */
    readonly setSpellcheck: (on: boolean) => void;
    /**
     * A pill of the workspace's own, floating just right of the workspace bar,
     * or none with `undefined`. The shell places it — a row lower when the
     * window is too narrow for it there — and shows it only while this
     * workspace is on screen; what is in it is the workspace's.
     */
    readonly setBesideBar: (pill: HTMLElement | undefined) => void;
  };

  /**
   * **Named things** — the lists of names a manuscript uses (the Editor's
   * characters and locations), of kinds declared by whoever fills them: the
   * counts, what the writer added and removed by hand, the names file
   * (`names.txt`, in the project) and the offer by prefix
   * (`src/names/named-things.ts`). Any workspace may read the lists. Added
   * 2026-12-01 (ADR-0046).
   */
  readonly names: {
    /** The names file, for these kinds, each with its headings in the file. */
    readonly open: <K extends string>(kinds: readonly NamedKind<K>[]) => NamesFile<K>;
    /**
     * These are the project's lists from now on: the workspace that fills
     * them says so, and hands how to ask for them as they are. Answers how to
     * stop; coming down stops it too.
     */
    readonly share: (lists: () => NamedThings | undefined) => () => void;
    /** The project's lists as they are now, or `undefined` while no workspace fills them. */
    readonly lists: () => NamedThings | undefined;
  };

  /**
   * ***Jump to*** — the ranges a writer jumps between, in order, each one's
   * text and where it starts: the Editor's scenes. Whoever has them fills the
   * list; any workspace may read it. The screenplay's panel calls them
   * "Scenes". Added 2026-12-01 (ADR-0046).
   */
  readonly jumpTo: {
    /**
     * These are the project's ranges from now on: how to ask for them as
     * they are, read only when someone asks. Answers how to stop; coming down
     * stops it too.
     */
    readonly fill: (ranges: () => readonly JumpRange[]) => () => void;
    /** The ranges now, in order; none while no workspace fills the list. */
    readonly list: () => readonly JumpRange[];
  };

  /**
   * **Menus** — Write-ist's own (ADR-0034), never the system's: the menu File,
   * Edit and View are drawn with, opened where the workspace says.
   */
  readonly menus: {
    /** Open a menu of items at a point; answers it, to close. */
    readonly open: (spec: ContextMenuSpec) => ContextMenu;
    /**
     * Make a button drop a menu of items below it, as the Editor's File, Edit
     * and View rows do, with an access key held with Alt (`spec.access`).
     * Answers it, to dispose of. Added 2026-12-01 (ADR-0046).
     */
    readonly drop: (trigger: HTMLButtonElement, spec: MenuSpec) => DropMenu;
    /**
     * **The application's File menu** (the toolbox survey, 1g): Save Project,
     * Edit Project Details…, Settings…, Open Project… and Go Home, the rows the
     * Editor's File menu has, on a "File" button that Alt+F opens. The
     * workspace places its `anchor` (beside the workspace bar, say, with
     * `pills.setBesideBar`) and says how it saves; the rest is the
     * application's. Added 2026-12-02.
     */
    readonly fileMenu: (spec: FileMenuSpec) => DropMenu;
    /** A menu-like thing of the workspace's own (a picker) is open: any other closes. */
    readonly claim: (menu: { readonly close: (returnFocus?: boolean) => void }) => void;
    /** …and is closed again. */
    readonly release: (menu: { readonly close: (returnFocus?: boolean) => void }) => void;
  };

  /**
   * **Dialogs** — the application's confirm, in the workspace's own words:
   * Cancel [Esc] and one action [Enter], over the workspace. `alarm` is the
   * alarm colour Exile uses, with focus on Cancel, for what cannot be undone.
   * Never the system's `confirm()` or `alert()` (ADR-0034).
   */
  readonly dialogs: {
    readonly confirm: (spec: ConfirmSpec) => void;
  };

  /**
   * **Settings** — the workspace's own switches, declared in its manifest
   * (`settings`) and drawn by the application in Settings, Edit Project
   * Details and New Project Defaults (`WorkspaceSetting`).
   */
  readonly settings: {
    /** A setting's value now: kept, or its default. */
    readonly read: (id: string) => Promise<boolean>;
    /** The writer changed one of them. Answers how to stop listening. */
    readonly whenChanged: (act: () => void) => () => void;
    /** Open the application's Settings dialog over the workspace. */
    readonly open: (request: SettingsRequest) => void;
  };

  /**
   * **Project details** — the open project's name, type, target page count
   * and workspaces (Edit Project Details).
   */
  readonly details: {
    /** As `details.md` holds them now. Never rejects: unreadable reads as the defaults. */
    readonly read: () => Promise<ProjectDetails>;
    /** Open Edit Project Details over the workspace (`editProjectDetails`). */
    readonly edit: (request: DetailsRequest) => void;
    /** The writer clicked the project's name pill. Answers how to stop listening. */
    readonly whenAsked: (act: () => void) => () => void;
    /** The details were saved, from any workspace. Answers how to stop listening. */
    readonly whenChanged: (act: (details: ProjectDetails) => void) => () => void;
  };

  /**
   * **Keys** — the application's one registry of keys, as a workspace uses it
   * beyond declaring its own (the toolbox survey, 1f). Added 2026-12-02.
   */
  readonly keys: {
    /**
     * Open View ▸ Hotkeys over this workspace — its keys, its surfaces', and
     * the keys that are everyone's — or close it if it is open: what Ctrl+K,
     * the application's, does wherever focus is.
     */
    readonly showHotkeys: () => void;
    /**
     * **Hear the window's keys** (the toolbox survey, 1h): `act` is asked for
     * each key press, on the way down, while this workspace is on screen —
     * never under a dialog, never for a key Settings is recording, never for
     * an application key — and answers whether it used the press, which is
     * then kept from the rest of the window. Answers how to stop; a workspace stops when it
     * comes down. Keys only the focused writing area hears (a note's) stay
     * the workspace's own to answer there.
     */
    readonly answer: (act: (event: KeyboardEvent) => boolean) => () => void;
  };

  /** **The window** — the writer switched to another application, or came back. */
  readonly window: {
    readonly whenSwitchedAway: (act: () => void) => () => void;
    readonly whenSwitchedBack: (act: () => void) => () => void;
  };

  /**
   * Something went wrong that the writer must see, in words about their file.
   *
   * A workspace reports rather than drawing its own alarm, because trouble
   * belongs to the frame the writer is looking at and the shell is what knows
   * which that is.
   */
  readonly report: (trouble: string) => void;
  /**
   * Where the writer can go from here. Both close this project first — saving
   * it, and staying open if that fails (ADR-0028) — so a workspace offers them
   * without knowing how, and without a second path to closing.
   */
  readonly leave: {
    /** To the list of projects. */
    readonly toProjects: () => void;
    /** To the home screen, which is also where Esc goes. */
    readonly toHome: () => void;
  };
  /**
   * The writer's days (ADR-0017). One ledger for the whole application, opened
   * at launch. A workspace records a day when a project closes; the shell
   * passes the ledger through and does not read it.
   *
   * A function, not the ledger itself: launch opens it in the background, and
   * a project may be on screen before that finishes. Asking at close sees
   * whichever answer launch arrived at.
   */
  readonly ledger: () => Ledger | undefined;
  /**
   * Ask the writer where a copy of their work should go (a save dialog), given
   * the name to offer. Answers the chosen path, or `undefined` if they
   * cancelled. Given rather than found, like the window events: the dialog is
   * the application's, and the choice is the only permission it carries.
   */
  readonly chooseCopyLocation: (suggestedName: string) => Promise<string | undefined>;
  /** The same for the PDF export: a save dialog, the chosen path or `undefined`. */
  readonly choosePdfLocation: (suggestedName: string) => Promise<string | undefined>;
  /**
   * Write a file to the place the writer has just chosen — a path
   * `chooseCopyLocation` or `choosePdfLocation` answered through this
   * toolbox, once — whole or not at all. Any other path is refused, writing
   * nothing: Export As and Save a Copy write outside the project, and only
   * there. Added 2026-12-01 (ADR-0046).
   */
  readonly writeChosen: (path: string, bytes: Uint8Array) => Promise<void>;
}

/** A workspace that has been put on screen. */
export interface MountedWorkspace {
  /**
   * Take it down again, releasing whatever it holds — **and answer whether it
   * came down.**
   *
   * A workspace may have work to finish. The Editor saves the manuscript on
   * the way out (ADR-0028), and a save that fails leaves the writer's last
   * sentence nowhere but on screen. So it answers `false` rather than tearing
   * down over work it could not finish: it stays up, with what happened said
   * beside it, and the writer can try again or take their own copy.
   *
   * The alternative was to come down anyway and report. There is nowhere to
   * report to — the frame the message would go in is the frame being removed —
   * and the words being removed with it is the silent destruction ADR-0008
   * exists to end.
   */
  readonly unmount: () => Promise<boolean>;
  /** Give the keys back to the workspace, when a menu of the shell's closes. */
  readonly focus?: () => void;
  /**
   * The writer chose another workspace's tab. This one stays mounted, out of
   * sight, so its selection, scroll and undo history are there when they come
   * back. It should save what is waiting — leaving a workspace is one of the
   * moments ADR-0028 saves at — and stop answering keys the window hears.
   */
  readonly hide?: () => void;
  /** Back on screen after `hide`: take the keys again. */
  readonly show?: () => void;
  /**
   * The writer pressed Ctrl+A while the keys were in nothing that takes text
   * (2026-12-03): select this workspace's own words — the manuscript, the
   * open note — and give it the keys. Without it, Ctrl+A does nothing here;
   * it never selects the whole window (`select-all.ts`). An addition, so
   * `TOOLBOX_VERSION` stays 3.
   */
  readonly selectAll?: () => void;
  /**
   * Run a move of the project's folder (a rename) at a moment when this
   * workspace is not writing, and go on writing where it went. Any workspace
   * that writes files in the folder should have it; the shell asks every one
   * that is up, so a rename asked for in one never moves the folder under
   * another's save.
   */
  readonly relocate?: (move: () => Promise<Project>) => Promise<Project>;
}

export interface WorkspaceManifest {
  /** Stable, and not shown to the writer. */
  readonly id: string;
  /** What the workspace bar calls it. */
  readonly name: string;
  /**
   * The key for reaching it from the keyboard: Alt and this selects its tab
   * (`workspace-keys.ts`). Declared here because it is part of what a workspace
   * *is*, and adding it later would mean touching every manifest.
   */
  readonly key: string;
  /** The Lucide icon drawn before its name in the workspace bar (ADR-0035). */
  readonly icon: IconNode;
  /**
   * Always on: shown in every project, and not offered as a switch in Edit
   * Project Details. The Editor is; a project with no workspace for its
   * manuscript would be a project that cannot be written in.
   */
  readonly alwaysOn?: true;
  /**
   * Whether the project name pill at the foot of the desk is shown while this
   * workspace is on screen. Shown unless this says `false`: a workspace whose
   * own surface runs down to the foot can ask for the room. The pill is the
   * shell's; only whether it is drawn is the workspace's. File ▸ Edit Project
   * Details is there either way.
   */
  readonly showsProjectName?: false;
  /**
   * Whether the paper's fades — the bands at the window's top and bottom edges
   * that the Editor's writing fades into — are drawn while this workspace is
   * on screen. Drawn unless this says `false`: a workspace with no paper under
   * them, whose own surface would be faded or banded by them, asks them away.
   * The fades are the shell's; only whether they are drawn is the workspace's.
   */
  readonly showsPaperFade?: false;
  /**
   * The files in a project's folder that hold this workspace's work, by name;
   * a name ending in `/` is a folder, and everything in it (ADR-0025:
   * `plan.md` is Plan's, the `notes/` folder Notes'). Declared so what
   * belongs to a workspace is said where the workspace is. Turning a
   * workspace off for a project hides its tab, takes it down (saving it, as
   * closing does) and **never touches these**: turning it on again finds them
   * as they were.
   */
  readonly files: readonly string[];
  /**
   * **The third thing ADR-0005 names is deliberately absent**: *"which formats
   * show it by default"*.
   *
   * It is missing rather than forgotten. A format is data (ADR-0006) and today
   * every format is a screenplay that shows the same workspaces, so a field
   * listing which formats show this workspace could only ever hold every one of
   * them — an abstraction for a need nothing has yet. It arrives with the first
   * format that differs, and it costs one line in each manifest then. Notes and
   * Plan did not need it: both are for any project (ADR-0006, and Plan is
   * medium-agnostic), so every format shows every workspace until the writer
   * turns one off.
   */
  /**
   * Its own settings (`WorkspaceSetting`), if it has any: switches the
   * application draws in Settings ▸ General (`place: "app"`), or in Edit
   * Project Details and Settings ▸ New Project Defaults (`place: "project"`),
   * under the workspace's name, and keeps in the files settings are kept in.
   * Read with `toolbox.settings.read`. None of the workspaces has any yet;
   * the hook is here so the next one need not change the application.
   */
  readonly settings?: readonly WorkspaceSetting[];
  /**
   * Its own keys, which the writer may rebind in Settings ▸ Hotkeys
   * (`WorkspaceKeyTable`), if it has any: Notes' and Plan's, made with
   * `declareHotkeys`, and the Editor's command table. **Every key a workspace
   * has is declared here, and every one is the writer's to rebind**: Settings
   * lists these from Home, before any project is open.
   */
  readonly hotkeys?: WorkspaceKeyTable;
  /**
   * **The keys of the surfaces it hosts** (ADR-0046, amended 2026-12-01): the
   * Editor's surface declares its own keys — Ctrl+1…7 for the screenplay —
   * at a level of their own in the application's one registry of keys, the
   * surface's, not as rows of the workspace's table. Settings ▸ Hotkeys lists
   * each under the surface's name, after the workspace's own keys, and every
   * one is the writer's to rebind. Answered only while this workspace is on
   * screen, so they clash only with its keys and the application's. Made with
   * `declareSurfaceHotkeys`.
   */
  readonly surfaceHotkeys?: readonly WorkspaceKeyTable[];
  /** Draw it into the element given, and answer how to take it down. Everything it may use is in `toolbox`. */
  readonly mount: (into: HTMLElement, toolbox: Toolbox) => MountedWorkspace;
}
