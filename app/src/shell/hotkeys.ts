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
 * workspace tabs' Alt keys, Alt+Left and Alt+Right — which are the same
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
import { TEXT_EDITING_KEYS } from "../menus/shared-items.ts";
import { chordHint, chordMatches, chordsOverlap, type Chord, type KeyPress } from "../screens/shortcuts.ts";
import type { ListedHotkey, TakenKey, WorkspaceKeyTable } from "./workspace.ts";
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

/** Escape: Home, everywhere (`LEAVE`). Never a workspace's. */
const ESCAPE: Chord = { key: "Escape" };
/**
 * Ctrl+S: Save, in every workspace that writes. Each answers it itself, through
 * the toolbox's safe save, but none may give it to anything else.
 */
export const SAVE_KEY: Chord = { key: "s", mod: true };

/** The application's keys that never change with the workspaces offered: no table may declare one. */
const FIXED_EVERYWHERE: readonly TakenKey[] = [
  { label: "Home", chord: ESCAPE },
  { label: "Save", chord: SAVE_KEY },
  { label: "Previous Workspace", chord: PREVIOUS_WORKSPACE },
  { label: "Next Workspace", chord: NEXT_WORKSPACE },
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
 * The application's own keys: Home, Save, the workspace tabs, and Previous and
 * Next Workspace. The same on every screen, so never a workspace's to declare,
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
  const held = [...applicationKeys(), ...tables.filter(({ id }) => mine(id)).flatMap(({ table }) => [...table.taken(), ...table.reserved])];
  return held.find((each) => chordsOverlap(each.chord, chord))?.label;
}

/**
 * The application's own keys as Settings ▸ Hotkeys lists them: first, greyed
 * and locked. Under ids of their own, which no writer's keys are kept under.
 */
export function applicationRows(): readonly ListedHotkey[] {
  return [
    { id: "app-home", label: "Home", defaults: [ESCAPE], fixed: true },
    { id: "app-save", label: "Save", defaults: [SAVE_KEY], fixed: true },
    ...workspaceRows().map((row) => ({ id: row.id, label: row.label, defaults: [row.chord], fixed: true })),
    { id: "app-previous-workspace", label: "Previous Workspace", defaults: [PREVIOUS_WORKSPACE], fixed: true },
    { id: "app-next-workspace", label: "Next Workspace", defaults: [NEXT_WORKSPACE], fixed: true },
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

/** Whether this workspace answers the press now with a key it declared, the writer's own included. */
export function answersPress(scope: string, press: KeyPress): boolean {
  return tables.some(({ id, table }) => id === scope && table.taken().some((key) => chordMatches(key.chord, press)));
}

/**
 * Whether a press is one of the webview's zoom keys that the workspace on
 * screen (`scope`) does not answer: the shell keeps it from the webview, so
 * the window never zooms.
 */
export function swallowsWindowZoom(scope: string | undefined, press: KeyPress): boolean {
  return WINDOW_ZOOM.some((chord) => chordMatches(chord, press)) && (scope === undefined || !answersPress(scope, press));
}

// --- The keys the writer may rebind (Settings ▸ Hotkeys) ----------------------------

/**
 * The writer's own keys, as Settings keeps them (`Settings.keyBindings`): each
 * table declared is handed them, now and whenever they change. Under the ids
 * the tables list, so a binding a writer made before is the same binding now.
 */
export function useKeyBindings(bindings: Readonly<Record<string, readonly Chord[]>>): void {
  for (const { table } of tables) table.use(bindings);
}

/**
 * What Settings ▸ Hotkeys lists, in order: **every key**. The application's
 * own first, locked; then each declared table's — its commands, the writer's
 * to rebind, and after them any of the fixed set that is only that workspace's
 * (the Editor's typing keys), locked.
 */
export function listedHotkeys(): readonly ListedHotkey[] {
  return [...applicationRows(), ...tables.flatMap(({ table }) => table.listed())];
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
    const owner = FIXED_EVERYWHERE.find((fixed) => [key.chord, ...(key.alsoChords ?? [])].some((chord) => chordsOverlap(fixed.chord, chord)));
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
  return declaredTable(keys, idOf, (key) => ({ label: `${key.label} (${workspace.name})`, scope: workspace.id }), workspace.name, locked);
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
    label: `${key.label} (${workspace.name})`,
    defaults: [key.chord],
    fixed: true,
    scope: workspace.id,
  }));
}
