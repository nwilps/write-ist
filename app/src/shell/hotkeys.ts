/**
 * **The application's one registry of keys** (ADR-0045, amended 2026-12-01):
 * the keys that switch workspaces, read from the registry; the key tables
 * workspaces declare in their manifests (`WorkspaceManifest.hotkeys` — the
 * Editor's command table, and the short lists Notes and Plan declare with
 * `declareHotkeys`); and the keys a workspace adds for the time it is up
 * (`toolbox.hotkeys.add`).
 *
 * Settings ▸ Hotkeys, and View ▸ Hotkeys, read this, so a workspace's keys are
 * listed where every other key is, and a workspace that is not registered has
 * no row: nothing here names one. Adding a workspace adds its Alt key's row,
 * and its declared keys, by itself.
 *
 * **One rule for who may have a key.** The application's own keys — Escape,
 * Ctrl+S, the workspace tabs' Alt keys, Alt+Left and Alt+Right — are the same
 * everywhere, so no workspace may give them to anything else. Every other key belongs to one workspace and is
 * answered only while that workspace is on screen, so two workspaces may each
 * have the same key: Notes' Spellcheck and the Editor's are both Ctrl+;. A key
 * clashes only with an application key or another key of the same workspace.
 * A clash is refused **quietly**: `add` answers `undefined` and nothing is
 * said, the way a greyed menu item says nothing; Settings says whose key it is
 * in a line under the command, and keeps nothing.
 */
import { chordHint, chordMatches, chordsOverlap, ctrlAltAllowed, type Chord, type KeyPress } from "../screens/shortcuts.ts";
import type { ListedHotkey, TakenKey, WorkspaceKeyTable } from "./workspace.ts";
import { NEXT_WORKSPACE, PREVIOUS_WORKSPACE, workspaceChord } from "./workspace-keys.ts";

/** A key as the Hotkeys lists show it. */
export interface HotkeyRow {
  readonly id: string;
  readonly label: string;
  readonly chord: Chord;
}

/** A key a workspace adds, and what pressing it does. */
export interface Hotkey extends HotkeyRow {
  readonly act: () => void;
}

/** A workspace as this list needs it: what it is called, and its Alt key. */
export interface OfferedWorkspace {
  readonly id: string;
  readonly name: string;
  readonly key: string;
  /** Its own table of keys the writer may rebind, declared in its manifest. */
  readonly hotkeys?: WorkspaceKeyTable | undefined;
}

/** Escape: Home, everywhere (`LEAVE`). Never a workspace's. */
const ESCAPE: Chord = { key: "Escape" };
/**
 * Ctrl+S: Save, in every workspace that writes. Each answers it itself, through
 * the toolbox's safe save, but none may give it to anything else.
 */
const SAVE: Chord = { key: "s", mod: true };

let offered: readonly OfferedWorkspace[] = [];
/** The key tables the offered workspaces declare (`WorkspaceManifest.hotkeys`), in the bar's order, each by whose it is. */
let tables: readonly { readonly id: string; readonly table: WorkspaceKeyTable }[] = [];
/** The keys each workspace has added, by workspace id. */
const added = new Map<string, { readonly name: string; readonly keys: Hotkey[] }>();

/**
 * These are the workspaces the application offers now, in the order the bar
 * lists them: their Alt keys are listed from here. The shell says so when it
 * is put up, and the application at launch, so Settings has them from Home.
 */
export function offerWorkspaces(workspaces: readonly OfferedWorkspace[]): void {
  offered = workspaces.map(({ id, name, key }) => ({ id, name, key }));
  tables = workspaces.flatMap((workspace) => (workspace.hotkeys === undefined ? [] : [{ id: workspace.id, table: workspace.hotkeys }]));
  // A workspace no longer offered has no keys to list.
  for (const id of [...added.keys()]) if (!offered.some((workspace) => workspace.id === id)) added.delete(id);
}

/** One row a workspace tab's key: `Notes [Alt + 2]`, from its manifest. */
export function workspaceRows(): readonly HotkeyRow[] {
  return offered.map((workspace) => ({ id: `workspace-${workspace.id}`, label: workspace.name, chord: workspaceChord(workspace.key) }));
}

/** The keys workspaces have added, grouped under each workspace (its id and name), in the bar's order. */
export function addedGroups(): readonly { readonly id: string; readonly name: string; readonly rows: readonly HotkeyRow[] }[] {
  return offered.flatMap((workspace) => {
    const keys = added.get(workspace.id)?.keys ?? [];
    return keys.length === 0 ? [] : [{ id: workspace.id, name: workspace.name, rows: keys.map(({ id, label, chord }) => ({ id, label, chord })) }];
  });
}

/** The keys a workspace has added, to answer while it is on screen. */
export function keysOf(workspaceId: string): readonly Hotkey[] {
  return added.get(workspaceId)?.keys ?? [];
}

/**
 * The application's own keys: Home, Save, the workspace tabs, and Previous and
 * Next Workspace. The same on every screen, so never a workspace's to give to
 * anything else — not through `add`, and never the writer's to give another
 * command in Settings.
 */
export function applicationKeys(): readonly TakenKey[] {
  return [
    { label: "Home", chord: ESCAPE },
    { label: "Save", chord: SAVE },
    { label: "Previous Workspace", chord: PREVIOUS_WORKSPACE },
    { label: "Next Workspace", chord: NEXT_WORKSPACE },
    ...workspaceRows(),
  ];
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
    ...[...added].filter(([id]) => mine(id)).flatMap(([, each]) => each.keys),
    ...tables.filter(({ id }) => mine(id)).flatMap(({ table }) => table.taken()),
  ];
  return held.find((each) => chordsOverlap(each.chord, chord))?.label;
}

/**
 * Whether a chord may be a key at all (`shortcuts.ts`): never a bare
 * character, which is the writer typing, and Ctrl with Alt only on a named
 * key, never a character AltGr types.
 */
export function isKeyable(chord: Chord): boolean {
  const named = ctrlAltAllowed(chord.key);
  if (chord.mod === true && chord.alt === true) return named;
  return chord.mod === true || chord.alt === true || named;
}

/**
 * Add a key for a workspace, for as long as it is up (`toolbox.hotkeys.add`):
 * listed, locked, and never the writer's to rebind. Answers how to take it
 * away again, or `undefined` — quietly — when the key is the application's or
 * already the workspace's own, or the id is, or it is not a key a writer could
 * press without typing (`isKeyable`).
 */
export function addHotkey(workspace: { readonly id: string; readonly name: string }, hotkey: Hotkey): (() => void) | undefined {
  if (!isKeyable(hotkey.chord) || ownerOf(hotkey.chord, workspace.id) !== undefined) return undefined;
  const own = added.get(workspace.id) ?? { name: workspace.name, keys: [] };
  if (own.keys.some((key) => key.id === hotkey.id)) return undefined;
  own.keys.push(hotkey);
  added.set(workspace.id, own);
  return () => {
    const at = own.keys.indexOf(hotkey);
    if (at >= 0) own.keys.splice(at, 1);
    if (own.keys.length === 0 && added.get(workspace.id) === own) added.delete(workspace.id);
  };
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
 * What Settings ▸ Hotkeys lists, in order: each declared table's commands,
 * then the keys workspaces added through their toolbox — theirs, so locked.
 */
export function listedHotkeys(): readonly ListedHotkey[] {
  return [
    ...tables.flatMap(({ table }) => table.listed()),
    // Named by workspace, so two workspaces' keys of one id are two rows.
    ...addedGroups().flatMap((group) =>
      group.rows.map((row) => ({ id: `${group.id}-${row.id}`, label: `${row.label} (${group.name})`, defaults: [row.chord], fixed: true, scope: group.id })),
    ),
  ];
}

/** Keys no command may be given: the application's, everywhere; then each table's own, for its workspace. */
export function reservedKeys(): readonly TakenKey[] {
  return [...applicationKeys(), ...tables.flatMap(({ table }) => table.reserved)];
}

// --- A workspace's declared keys ------------------------------------------------------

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
  /** Locked: listed, and never the writer's to change — Save, Undo, Redo. */
  readonly fixed?: true;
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
 * name; the writer may rebind any that is not `fixed`, and their keys are
 * kept in `settings.json` under `<workspace id>-<key id>`. The workspace
 * answers its keys itself, where and when it chooses, asking `matches`; the
 * keeping, the conflicts and the list are the registry's.
 */
export function declareHotkeys(workspace: { readonly id: string; readonly name: string }, keys: readonly DeclaredHotkey[]): DeclaredHotkeys {
  const idOf = (key: DeclaredHotkey): string => `${workspace.id}-${key.id}`;
  for (const key of keys) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(idOf(key))) throw new Error(`${key.id} cannot be kept as a key's id: use lower case letters, digits and "-".`);
  }
  let writers: Readonly<Record<string, readonly Chord[]>> = {};
  const defaults = (key: DeclaredHotkey): readonly Chord[] => [key.chord, ...(key.alsoChords ?? [])];
  const now = (key: DeclaredHotkey): readonly Chord[] => (key.fixed === true ? undefined : writers[idOf(key)]) ?? defaults(key);
  const find = (id: string): DeclaredHotkey => {
    const found = keys.find((key) => key.id === id);
    if (found === undefined) throw new Error(`${id} is not one of ${workspace.name}'s keys.`);
    return found;
  };
  return {
    listed: () =>
      keys.map((key) => ({ id: idOf(key), label: `${key.label} (${workspace.name})`, defaults: defaults(key), fixed: key.fixed === true, scope: workspace.id })),
    reserved: [],
    taken: () => keys.flatMap((key) => now(key).map((chord) => ({ label: `${key.label} (${workspace.name})`, chord, scope: workspace.id }))),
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
