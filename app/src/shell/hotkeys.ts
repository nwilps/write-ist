/**
 * **The application's one registry of keys** (ADR-0045, amended 2026-12-01):
 * the keys that switch workspaces, read from the registry, and the key tables
 * workspaces declare in their manifests (`WorkspaceManifest.hotkeys` — the
 * Editor's command table, and the short lists Notes and Plan declare with
 * `declareHotkeys`).
 *
 * Settings ▸ Hotkeys, and View ▸ Hotkeys, read this, so a workspace's keys are
 * listed where every other key is, and a workspace that is not registered has
 * no row: nothing here names one. Adding a workspace adds its Alt key's row,
 * and its declared keys, by itself.
 *
 * **Every declared key is the writer's to rebind.** There is no way for a
 * workspace to lock one. The only keys no writer may change are the
 * application's small **fixed set**: its own keys — Escape, Ctrl+S, the
 * workspace tabs' Alt keys, Alt+Left, Alt+Right and F11 — which are the same
 * everywhere, and the Editor's typing keys (Enter, Tab, the clipboard, Bold…,
 * `TYPING_KEYS`). Settings lists them all, greyed and locked; nothing is
 * hidden.
 *
 * **One rule for who may have a key.** No workspace may give an application
 * key to anything else. Every other key belongs to one workspace and is
 * answered only while that workspace is on screen, so two workspaces may each
 * have the same key: Notes' Spellcheck and the Editor's are both Ctrl+;. A key
 * clashes only with an application key or another key of the same workspace,
 * and Settings refuses a clash **quietly**, in a line under the command.
 */
import { ClipboardPaste, Copy, Scissors, type IconNode } from "lucide";
import { chordHint, chordMatches, chordsOverlap, onMac, type Chord, type KeyPress } from "../screens/shortcuts.ts";
import type { KeyGlance, ListedHotkey, TakenKey, WorkspaceKeyTable } from "./workspace.ts";
import { NEXT_WORKSPACE, PREVIOUS_WORKSPACE, workspaceChord } from "./workspace-keys.ts";

/** A key as the Hotkeys lists show it. */
export interface HotkeyRow {
  readonly id: string;
  readonly label: string;
  readonly chord: Chord;
}

/** A workspace as this list needs it: what it is called, and its Alt key. */
export interface OfferedWorkspace {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  /** Its own table of keys the writer may rebind, declared in its manifest. */
  readonly hotkeys?: WorkspaceKeyTable | undefined;
  /** The keys of the surfaces it hosts, each a table at the surface's level. */
  readonly surfaceHotkeys?: readonly WorkspaceKeyTable[] | undefined;
}

/**
 * **The Spellcheck switch's key** (the toolbox survey, 1c), as a workspace
 * declares it (`declareHotkeys`) or the Editor writes it in its table: Ctrl+;
 * in each, kept under each workspace's own id, so a writer's key for one is
 * still theirs.
 */
export const SPELLCHECK_KEY = { id: "spellcheck", label: "Spellcheck", chord: { key: ";", mod: true } } as const satisfies DeclaredHotkey;

/**
 * **Up Five Lines and Down Five Lines** (2026-12-05): the caret five lines
 * up or down, as five presses of Up or Down (`caret-lines.ts`). Every writing
 * area has them — the Editor's paper and a note — each under its own id, so a
 * writer's key for one is still theirs. With Shift the keys stay the
 * webview's selection keys.
 */
// On a Mac ⌥⌘Up and ⌥⌘Down: ⌘Up and ⌘Down go to the start and the end of the text there, in every app.
export const FIVE_LINES_UP = {
  id: "five-lines-up",
  label: "Up Five Lines",
  chord: { key: "ArrowUp", mod: true, mac: { key: "ArrowUp", mod: true, alt: true } },
} as const satisfies DeclaredHotkey;
export const FIVE_LINES_DOWN = {
  id: "five-lines-down",
  label: "Down Five Lines",
  chord: { key: "ArrowDown", mod: true, mac: { key: "ArrowDown", mod: true, alt: true } },
} as const satisfies DeclaredHotkey;

/**
 * **The text-editing keys** (the toolbox survey, 1d): Cut, Copy, Paste and
 * Select All. They are the webview's own — Ctrl+V reads the clipboard through
 * the native paste — so they are of the application's fixed set: listed in
 * Settings ▸ Hotkeys, greyed and locked, under every workspace that says it
 * has a writing area (`declareHotkeys(…, { textEditing: true })`, and the
 * Editor's typing keys), and never given to a command there.
 */
export const TEXT_EDITING_KEYS = [
  { id: "cut", label: "Cut", icon: Scissors, chord: { key: "x", mod: true } },
  { id: "copy", label: "Copy", icon: Copy, chord: { key: "c", mod: true } },
  { id: "paste", label: "Paste", icon: ClipboardPaste, chord: { key: "v", mod: true } },
  { id: "select-all", label: "Select All", chord: { key: "a", mod: true } },
] as const satisfies readonly (DeclaredHotkey & { readonly icon?: IconNode })[];

/**
 * The heading the application's own keys and its global keys are listed
 * under, in Settings ▸ Hotkeys and View ▸ Hotkeys: they are the same in every
 * workspace (the toolbox survey, 1f).
 */
export const EVERYWHERE = "Everywhere";

/** Escape: Home, everywhere (`LEAVE`). Never a workspace's. */
const ESCAPE: Chord = { key: "Escape" };
/**
 * Ctrl+S: Save, in every workspace that writes. Each answers it itself, through
 * the toolbox's safe save, but none may give it to anything else.
 */
export const SAVE_KEY: Chord = { key: "s", mod: true };
/**
 * F11: Full Screen, everywhere, as in every Windows program. The window fills
 * the screen with no title bar or frame, and F11 again gives it back — for
 * Write-ist on a TV, where the frame is wasted room (`main.ts`).
 *
 * On a Mac it is ⌃⌘F, as in every Mac app (2026-12-06): F11 there shows the
 * desktop, and the menu bar's View ▸ Toggle Full Screen already answers ⌃⌘F
 * (`mac_menu_bar` in `lib.rs`), so the page leaves it to the menu
 * (`pageAnswersFullScreen`). Seen on macOS 27.2.1 (M2): ⌃⌘F filled the
 * screen and gave the window back.
 */
export const FULL_SCREEN_KEY: Chord = { key: "F11", mac: { key: "f", mod: true, ctrl: true } };

/** Whether the page fills the screen for this press itself: everywhere but a Mac, whose menu bar does. */
export function pageAnswersFullScreen(press: KeyPress): boolean {
  return !onMac() && chordMatches(FULL_SCREEN_KEY, press);
}

/** The application's keys that never change with the workspaces offered: no table may declare one. */
const FIXED_EVERYWHERE: readonly TakenKey[] = [
  { label: "Home", chord: ESCAPE },
  { label: "Save", chord: SAVE_KEY },
  { label: "Previous Workspace", chord: PREVIOUS_WORKSPACE },
  { label: "Next Workspace", chord: NEXT_WORKSPACE },
  { label: "Full Screen", chord: FULL_SCREEN_KEY },
];

let offered: readonly OfferedWorkspace[] = [];
/**
 * The key tables the offered workspaces declare, in the bar's order, each by
 * whose it is: a workspace's own (`WorkspaceManifest.hotkeys`), then those of
 * the surfaces it hosts (`surfaceHotkeys`), the surface's level.
 */
let tables: readonly { readonly id: string; readonly table: WorkspaceKeyTable }[] = [];

/**
 * These are the workspaces the application offers now, in the order the bar
 * lists them: their Alt keys are listed from here. The shell says so when it
 * is put up, and the application at launch, so Settings has them from Home.
 */
export function offerWorkspaces(workspaces: readonly OfferedWorkspace[]): void {
  offered = workspaces.map(({ id, name, key }) => ({ id, name, key }));
  tables = workspaces.flatMap((workspace) => [
    ...(workspace.hotkeys === undefined ? [] : [{ id: workspace.id, table: workspace.hotkeys }]),
    ...(workspace.surfaceHotkeys ?? []).map((table) => ({ id: workspace.id, table })),
  ]);
}

/** One row a workspace tab's key: `Notes [Alt + 2]`, from its manifest. */
export function workspaceRows(): readonly HotkeyRow[] {
  return offered.map((workspace) => ({ id: `workspace-${workspace.id}`, label: workspace.name, chord: workspaceChord(workspace.key) }));
}

/**
 * The application's own keys: Home, Save, the workspace tabs, Previous and
 * Next Workspace. (Full Screen, F11, is held as theirs too, but not listed:
 * its row would push View ▸ Hotkeys past the first window.) The same on every screen, so never a workspace's to declare,
 * never the writer's to change, and never the writer's to give another command
 * in Settings. The first of the fixed set.
 */
export function applicationKeys(): readonly TakenKey[] {
  return [...FIXED_EVERYWHERE, ...workspaceRows()];
}

/**
 * Who has this key already, if anyone: a label, or `undefined` when it is
 * free. For one workspace (`scope`), only the application's keys and that
 * workspace's own count, because another workspace's keys answer only while
 * it is on screen; with no scope, every key anyone has.
 */
export function ownerOf(chord: Chord, scope?: string): string | undefined {
  const mine = (id: string): boolean => scope === undefined || id === scope;
  const held = [
    ...applicationKeys(),
    ...GLOBAL_KEYS.taken(),
    ...tables.filter(({ id }) => mine(id)).flatMap(({ table }) => [...table.taken(), ...table.reserved]),
  ];
  return held.find((each) => chordsOverlap(each.chord, chord))?.label;
}

/**
 * The application's own keys as Settings ▸ Hotkeys lists them: first, greyed
 * and locked. Under ids of their own, which no writer's keys are kept under.
 */
export function applicationRows(): readonly ListedHotkey[] {
  const heading = EVERYWHERE;
  return [
    { id: "app-home", label: "Home", defaults: [ESCAPE], fixed: true, heading },
    { id: "app-save", label: "Save", defaults: [SAVE_KEY], fixed: true, heading },
    ...workspaceRows().map((row) => ({ id: row.id, label: row.label, defaults: [row.chord], fixed: true, heading })),
    { id: "app-previous-workspace", label: "Previous Workspace", defaults: [PREVIOUS_WORKSPACE], fixed: true, heading },
    { id: "app-next-workspace", label: "Next Workspace", defaults: [NEXT_WORKSPACE], fixed: true, heading },
  ];
}

/** Whether a key is one of the application's own (`applicationKeys`): fixed, everywhere. */
export function isApplicationKey(chord: Chord): boolean {
  return applicationKeys().some((key) => chordsOverlap(key.chord, chord));
}

/**
 * The webview's own zoom keys, which would zoom the whole window: Ctrl+=
 * (with `+` and the number pad's), Ctrl+− and Ctrl+0. The shell swallows them
 * unless the workspace on screen answers one with a key of its own — the
 * Editor's paper zoom (the toolbox survey, 1a).
 */
export const WINDOW_ZOOM: readonly Chord[] = [
  { key: "=", alsoKeys: ["+", "Add"], mod: true },
  { key: "-", alsoKeys: ["Subtract"], mod: true },
  { key: "0", mod: true },
];

// --- Answering the window's keys (the toolbox survey, 1h) ---------------------------

/** What a workspace hears the window's keys with: answers whether it used the press. */
export type KeyAnswer = (event: KeyboardEvent) => boolean;

/** Each workspace's answers, by its id: asked only while it is on screen. */
const answers = new Map<string, Set<KeyAnswer>>();

/**
 * **A workspace hears the window's keys through the registry** (`toolbox.keys.answer`):
 * from now on, until the call it answers is made. Asked only while the
 * workspace is on screen, never under a dialog, never for a key Settings is
 * recording, never for an application key — the checks every workspace used
 * to make for itself are made once, here (`answerWindowKey`).
 */
export function listenForKeys(scope: string, answer: KeyAnswer): () => void {
  const held = answers.get(scope) ?? new Set<KeyAnswer>();
  answers.set(scope, held);
  held.add(answer);
  return () => void held.delete(answer);
}

/**
 * **The window's key, answered once** for the workspace on screen (`scope`),
 * as the shell hears it, on the way down, before anything else in the window:
 * nothing while a dialog has the writer's attention; else the workspace's
 * answers, in the order they were given. A press one of them used is kept from
 * the rest of the window and the webview. A zoom key no one used is kept from the webview
 * too, so the whole window never zooms (1a): only a workspace that answers
 * one itself (the Editor's paper) zooms anything. Answers whether the press
 * was used.
 */
export function answerWindowKey(scope: string | undefined, event: KeyboardEvent, dialogOpen: boolean): boolean {
  const zoom = WINDOW_ZOOM.some((chord) => chordMatches(chord, event));
  if (!dialogOpen && scope !== undefined) {
    for (const answer of answers.get(scope) ?? []) {
      if (!answer(event)) continue;
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
  }
  if (zoom) event.preventDefault();
  return false;
}

// --- The keys the writer may rebind (Settings ▸ Hotkeys) ----------------------------

/**
 * The writer's own keys, as Settings keeps them (`Settings.keyBindings`): each
 * table declared is handed them, now and whenever they change. Under the ids
 * the tables list, so a binding a writer made before is the same binding now.
 */
export function useKeyBindings(bindings: Readonly<Record<string, readonly Chord[]>>): void {
  GLOBAL_KEYS.use(bindings);
  const kept = withoutGlobalKeys(bindings);
  for (const { table } of tables) table.use(kept);
  const global = new Set(GLOBAL_KEYS.listed().map((row) => row.id));
  heard = { ...kept, ...Object.fromEntries(Object.entries(bindings).filter(([id]) => global.has(id))) };
}

/** The writer's keys as every table was last handed them: what View ▸ Hotkeys shows. */
let heard: Readonly<Record<string, readonly Chord[]>> = {};

/** A listed row's keys now: its own if it is locked or the writer never changed it, else the writer's. */
const keysNow = (row: ListedHotkey): readonly Chord[] => (row.fixed ? undefined : heard[row.id]) ?? row.defaults;

/**
 * The writer's keys with any a global key has taken quietly left out: a key
 * they once gave a workspace's command that is now Undo, Redo or Hotkeys
 * everywhere. The command keeps its other keys, or its own if that was its
 * only one. No global key is ever shadowed by a workspace's.
 */
function withoutGlobalKeys(bindings: Readonly<Record<string, readonly Chord[]>>): Readonly<Record<string, readonly Chord[]>> {
  const global = GLOBAL_KEYS.taken().map((key) => key.chord);
  const own = new Set(GLOBAL_KEYS.listed().map((row) => row.id));
  const kept: [string, readonly Chord[]][] = [];
  for (const [id, chords] of Object.entries(bindings)) {
    if (own.has(id)) continue;
    const left = chords.filter((chord) => !global.some((held) => chordsOverlap(held, chord)));
    if (left.length > 0 || chords.length === 0) kept.push([id, left]);
  }
  return Object.fromEntries(kept);
}

/**
 * What Settings ▸ Hotkeys lists, in order: **every key**. The application's
 * own first, locked; then each declared table's — its commands, the writer's
 * to rebind, and after them any of the fixed set that is only that workspace's
 * (the Editor's typing keys), locked.
 */
export function listedHotkeys(): readonly ListedHotkey[] {
  return [...applicationRows(), ...GLOBAL_KEYS.listed(), ...tables.flatMap(({ table }) => table.listed())];
}

/** One heading's keys, as View ▸ Hotkeys shows them. */
export interface KeyGroup {
  readonly heading: string;
  readonly rows: readonly { readonly label: string; readonly chords: readonly Chord[] }[];
  /** What the table draws after its rows, if anything (the Editor's Tab order). */
  readonly glance?: KeyGlance | undefined;
}

/**
 * **What View ▸ Hotkeys shows for the workspace on screen** (the toolbox
 * survey, 1f), read from this one registry and nothing else: the workspace's
 * own keys, then each of its surfaces', each under its heading, then the keys
 * that are the same everywhere — the application's own and its global keys.
 * Every key the writer may change is there, as they have it now; of the
 * workspace's locked keys (the typing keys) none, since Settings ▸ Hotkeys
 * lists every one. A command with no key now is left out. With no workspace
 * (`undefined`, on Home), only the keys that are everyone's.
 */
export function glanceAt(scope: string | undefined): readonly KeyGroup[] {
  const keyed = (rows: readonly ListedHotkey[]) =>
    rows.map((row) => ({ label: row.label, chords: keysNow(row) })).filter((row) => row.chords.length > 0);
  const own = tables
    .filter(({ id }) => id === scope)
    .map(({ id, table }) => {
      const rows = table.listed();
      const heading = rows[0]?.heading ?? offered.find((workspace) => workspace.id === id)?.name ?? id;
      return { heading, rows: keyed(rows.filter((row) => !row.fixed)), glance: table.glance };
    })
    .filter((group) => group.rows.length > 0 || group.glance !== undefined);
  return [...own, { heading: EVERYWHERE, rows: keyed([...applicationRows(), ...GLOBAL_KEYS.listed()]) }];
}

/** Keys no command may be given: the application's, everywhere; then each table's own, for its workspace. */
export function reservedKeys(): readonly TakenKey[] {
  return [...applicationKeys(), ...tables.flatMap(({ table }) => table.reserved)];
}

// --- A workspace's declared keys ------------------------------------------------------

/** Refuse a key that is one of the application's own: no workspace or surface may declare one. */
function refuseApplicationKeys(whose: string, keys: readonly DeclaredHotkey[], idOf: (key: DeclaredHotkey) => string): void {
  for (const key of keys) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(idOf(key))) throw new Error(`${key.id} cannot be kept as a key's id: use lower case letters, digits and "-".`);
    const owner = [...FIXED_EVERYWHERE, ...GLOBAL_DEFAULTS].find((fixed) =>
      [key.chord, ...(key.alsoChords ?? [])].some((chord) => chordsOverlap(fixed.chord, chord)),
    );
    if (owner !== undefined) throw new Error(`${chordHint(owner.chord)} is the application's ${owner.label} key, so ${whose} cannot declare it.`);
  }
}

/** A table of declared keys, under ids `idOf` gives, each listed as `row` says. */
function declaredTable(
  keys: readonly DeclaredHotkey[],
  idOf: (key: DeclaredHotkey) => string,
  row: (key: DeclaredHotkey) => Pick<ListedHotkey, "label" | "scope" | "heading">,
  whose: string,
  locked: readonly ListedHotkey[] = [],
): DeclaredHotkeys {
  let writers: Readonly<Record<string, readonly Chord[]>> = {};
  const defaults = (key: DeclaredHotkey): readonly Chord[] => [key.chord, ...(key.alsoChords ?? [])];
  const now = (key: DeclaredHotkey): readonly Chord[] => writers[idOf(key)] ?? defaults(key);
  const find = (id: string): DeclaredHotkey => {
    const found = keys.find((key) => key.id === id);
    if (found === undefined) throw new Error(`${id} is not one of ${whose}'s keys.`);
    return found;
  };
  return {
    listed: () => [...keys.map((key) => ({ id: idOf(key), defaults: defaults(key), fixed: false, ...row(key) })), ...locked],
    reserved: locked.flatMap(({ label, defaults: chords, scope }) => chords.map((chord) => ({ label, chord, ...(scope === undefined ? {} : { scope }) }))),
    taken: () =>
      keys.flatMap((key) => {
        const { label, scope } = row(key);
        return now(key).map((chord) => ({ label, chord, ...(scope === undefined ? {} : { scope }) }));
      }),
    use: (next) => {
      writers = next;
    },
    matches: (id, press) => now(find(id)).some((chord) => chordMatches(chord, press)),
    chordsOf: (id) => now(find(id)),
    hint: (id) => {
      const first = now(find(id))[0];
      return first === undefined ? undefined : chordHint(first);
    },
  };
}

/**
 * **Declare a surface's keys** (ADR-0046, amended 2026-12-01), at the
 * surface's own level of the registry: Ctrl+1…7 for the screenplay. The
 * workspace hosting it lists the table in its manifest's `surfaceHotkeys`;
 * Settings ▸ Hotkeys lists the keys from launch under the surface's name
 * (`heading`), after the workspace's own, and **every one is the writer's to
 * rebind**, as every declared key is. They are answered only while the host is
 * on screen (`scope`), so they clash only with its keys and the application's.
 * Kept in `settings.json` under the surface's own ids, unprefixed — the ids a
 * writer's keys for them were always kept under. An application key is
 * refused when the table is made.
 */
export function declareSurfaceHotkeys(
  surface: { readonly name: string },
  host: { readonly id: string },
  keys: readonly DeclaredHotkey[],
): DeclaredHotkeys {
  const idOf = (key: DeclaredHotkey): string => key.id;
  refuseApplicationKeys(surface.name, keys, idOf);
  return declaredTable(keys, idOf, (key) => ({ label: key.label, scope: host.id, heading: surface.name }), surface.name);
}

/**
 * **The application's global keys** (the toolbox survey, 1e and 1f): one key
 * each, the same in every workspace, that the writer sets once in Settings ▸
 * Hotkeys, under Everywhere, and that no workspace or surface may declare or
 * shadow. Hotkeys (Ctrl+K) the application answers itself, wherever focus is.
 * Undo and Redo: what one step is stays each workspace's own — the
 * paper's, a note's, the grid's — and each answers them from its own history,
 * asking `undoOrRedo`. Kept in `settings.json` under the ids the Editor's
 * always were (`undo`, `redo`), so a writer's key for them is still theirs.
 * A workspace's key that is one of them now is quietly left out
 * (`useKeyBindings`), and Settings refuses one, quietly, in a line.
 */
const GLOBAL_DECLARED: readonly DeclaredHotkey[] = [
  { id: "undo", label: "Undo", chord: { key: "z", mod: true } },
  // ⇧⌘Z on a Mac, as every Mac app redoes; ⌘Y is not a Mac's key.
  { id: "redo", label: "Redo", chord: { key: "y", mod: true, mac: { key: "z", mod: true, shift: true } } },
  // View ▸ Hotkeys, for whichever workspace is on screen (1f). Kept under the Editor's old id.
  { id: "keyboard-shortcuts", label: "Hotkeys", chord: { key: "k", mod: true } },
];
export const GLOBAL_KEYS: DeclaredHotkeys = declaredTable(GLOBAL_DECLARED, (key) => key.id, (key) => ({ label: key.label, heading: EVERYWHERE }), "the application");

/**
 * The global keys' own keys, before any writer changed them: no workspace or
 * surface may declare one (`TOOLBOX_VERSION` 3, ADR-0045 amended 2026-12-02).
 */
const GLOBAL_DEFAULTS: readonly TakenKey[] = GLOBAL_DECLARED.map((key) => ({ label: key.label, chord: key.chord }));

/** The global key that opens and closes View ▸ Hotkeys, in every workspace and on Home. */
export const HOTKEYS_KEY = "keyboard-shortcuts";

/** The keys a webview's writing area undoes and redoes with on its own, before the writer changes any. */
const WEBVIEW_HISTORY: readonly Chord[] = [
  { key: "z", mod: true },
  { key: "y", mod: true },
];

/**
 * **Whether a press asks for Undo or Redo**, as the writer has them now: Redo's
 * key, or Undo's with Shift held (Ctrl+Shift+Z redoes, as it always has).
 * `"taken-away"` when it is the webview's own Ctrl+Z or Ctrl+Y and the writer
 * has moved Undo and Redo elsewhere: the workspace swallows it, so the
 * webview does not undo by itself. `undefined` for any other press.
 */
export function undoOrRedo(press: KeyPress & { readonly shiftKey: boolean }): "undo" | "redo" | "taken-away" | undefined {
  if (GLOBAL_KEYS.matches("redo", press)) return "redo";
  if (GLOBAL_KEYS.matches("undo", press)) return press.shiftKey ? "redo" : "undo";
  return WEBVIEW_HISTORY.some((chord) => chordMatches(chord, press)) ? "taken-away" : undefined;
}

/** A key a workspace declares (`declareHotkeys`): a command's name and its own key. */
export interface DeclaredHotkey {
  /** Stable within the workspace; the writer's own keys for it are kept under it. Lower case letters, digits and `-`. */
  readonly id: string;
  /** What Settings ▸ Hotkeys calls it, after which the workspace's name is said. */
  readonly label: string;
  /** Its own key, before the writer changes any. */
  readonly chord: Chord;
  /** Other keys of its own that ask for the same. */
  readonly alsoChords?: readonly Chord[];
}

/**
 * A workspace's declared keys, as the registry keeps them: a `WorkspaceKeyTable`
 * for the manifest, and the questions the workspace asks it while answering a
 * key press.
 */
export interface DeclaredHotkeys extends WorkspaceKeyTable {
  /** Whether a press is one of this command's keys now, the writer's own included. */
  readonly matches: (id: string, press: KeyPress) => boolean;
  /** Every key that asks for it now: the writer's, where they changed them, else its own. */
  readonly chordsOf: (id: string) => readonly Chord[];
  /** The hint beside it in a menu, `[F2]`, from its first key now; `undefined` when the writer took them all away. */
  readonly hint: (id: string) => string | undefined;
}

/**
 * **Declare a workspace's keys** for its manifest (`hotkeys`): each is listed
 * in Settings ▸ Hotkeys from launch, from Home too, under the workspace's
 * name, and **every one is the writer's to rebind** — there is no way to lock
 * one. Their keys are kept in `settings.json` under `<workspace id>-<key id>`.
 * An application key (Escape, Ctrl+S, Alt+Left, Alt+Right) is not a
 * workspace's to declare: it is refused when the table is made. The workspace
 * answers its keys itself, where and when it chooses, asking `matches`; the
 * keeping, the conflicts and the list are the registry's. Save is answered
 * with `SAVE_KEY`, the application's.
 */
export function declareHotkeys(
  workspace: { readonly id: string; readonly name: string },
  keys: readonly DeclaredHotkey[],
  options: DeclareOptions = {},
): DeclaredHotkeys {
  const idOf = (key: DeclaredHotkey): string => `${workspace.id}-${key.id}`;
  refuseApplicationKeys(workspace.name, keys, idOf);
  const locked = options.textEditing === true ? textEditingRows(workspace) : [];
  for (const key of keys) {
    const taken = locked.find((row) => [key.chord, ...(key.alsoChords ?? [])].some((chord) => row.defaults.some((held) => chordsOverlap(held, chord))));
    if (taken !== undefined) throw new Error(`${chordHint(taken.defaults[0]!)} is ${taken.label}, a text-editing key, so ${workspace.name} cannot declare it.`);
  }
  return declaredTable(keys, idOf, (key) => ({ label: key.label, scope: workspace.id, heading: workspace.name }), workspace.name, locked);
}

/** What a workspace may say of itself as it declares its keys. */
export interface DeclareOptions {
  /**
   * It has a writing area, where the text-editing keys (`TEXT_EDITING_KEYS`:
   * Cut, Copy, Paste, Select All) are the webview's own: they are listed in
   * Settings ▸ Hotkeys under the workspace, greyed and locked, as the Editor's
   * typing keys are, and none of its commands may be given one (the toolbox
   * survey, 1d). Added 2026-12-02.
   */
  readonly textEditing?: boolean;
}

/** The text-editing keys as a workspace's locked rows: under ids of its own, which no writer's keys are kept under. */
function textEditingRows(workspace: { readonly id: string; readonly name: string }): readonly ListedHotkey[] {
  return TEXT_EDITING_KEYS.map((key) => ({
    id: `${workspace.id}-typing-${key.id}`,
    label: key.label,
    defaults: [key.chord],
    fixed: true,
    scope: workspace.id,
    heading: workspace.name,
  }));
}
