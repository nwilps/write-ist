/**
 * **Named things**: lists of names a manuscript uses, of whatever kinds the
 * caller declares — counts of what the elements say, what the writer added
 * and removed by hand, the names file that keeps those, and the offer by
 * prefix autocomplete reads (ADR-0046: the toolbox's, so any workspace may
 * read them; ADR-0022, ADR-0025).
 *
 * Nothing here knows what a name is or how one is read off an element: the
 * caller feeds it `{ kind, name }` pairs (the screenplay's `NameLists`,
 * `src/screenplay/names.ts`, reads cues and headings). A kind is a plain id,
 * and **no shape is assumed of a name**: any non-empty name under a declared
 * kind is kept, in capitals and single-spaced, so `Edward` and `EDWARD` are
 * one entry.
 *
 * ## On the list
 *
 * A name is on its list once it is used, or once the writer adds it by hand.
 * A name used and then no longer used leaves its list; one added by hand
 * stays. **Remove** deletes it from the list and keeps it as removed, so the
 * uses already in the script do not put it back; typing it again as a new use
 * does (`typed`).
 *
 * ## The names file
 *
 * What the writer did by hand is kept as plain text, a section a kind: a
 * heading on a line of its own, then one indented name per line — the added
 * names of every kind in the order the kinds are declared, then the removed
 * ones. Each kind declares its headings. Reading ignores blank lines and
 * headings it does not know, and reads a kind's older headings as removed,
 * anything after a tab ignored. An absent file is a first run; one that
 * exists and will not read **rejects**, so nothing writes over it (ADR-0008
 * rule 3).
 */
import type { Project } from "../project/bundle.ts";
import { join, type Filesystem } from "../project/filesystem.ts";

/** A name as the lists key it: capitals, single-spaced. */
export function normaliseName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().toUpperCase();
}

/** The most names offered at once: the best three, first the one Tab or Enter takes. */
export const MOST_OFFERED = 3;

/**
 * **The names offered for one being typed**, wherever it is typed: a cue on
 * the paper (`src/screenplay/autocomplete.ts`) and the name after `by:` in
 * Search (`src/search-commands.ts`, Noah's retest, 2026-12-05) offer these,
 * by this one rule. From the names on a list, in the list's order, those that
 * begin with what is typed and are not it already, the best few. A name typed
 * whole is offered nothing more, unless a longer one begins with it and a
 * space (`MARGO ` offers MARGO LANE).
 */
export function namesFinishing(onList: readonly string[], typed: string): readonly string[] {
  if (normaliseName(typed) === "") return [];
  const start = normaliseName(typed);
  const exactly = typed.toUpperCase();
  return onList.filter((name) => name.startsWith(start) && name.startsWith(exactly) && name !== exactly).slice(0, MOST_OFFERED);
}

/** A kind of named thing, as its caller declares it, with the names file's headings for it. */
export interface NamedKind<K extends string = string> {
  readonly id: K;
  /** The heading its added names go under: `characters`. */
  readonly heading: string;
  /** The heading its removed names go under: `removed characters`. */
  readonly removedHeading: string;
  /** Headings an older file used for its removed names, read and never written: `hidden characters`. */
  readonly olderRemovedHeadings?: readonly string[];
}

/** The names the writer added to each kind's list by hand, and those they removed. */
export type ByHand<K extends string = string> = Readonly<Record<K, readonly string[]>> & {
  /** The names removed from each list by hand. Absent: none. */
  readonly removed?: Readonly<Record<K, readonly string[]>>;
};

/** One name the manuscript gives, of one kind. */
export interface NamedEntry<K extends string = string> {
  readonly kind: K;
  readonly name: string;
}

/** One name, as the census counts it. */
export interface NameEntry {
  /** In capitals, as it is offered and inserted. */
  readonly name: string;
  /** Uses in the manuscript that give this name. */
  readonly uses: number;
  /** On its list: not removed by the writer. */
  readonly listed: boolean;
}

export interface NamedThingsOptions<K extends string = string> {
  /** Names the writer added by hand, from the names file. */
  readonly added?: Readonly<Partial<Record<K, Iterable<string>>>>;
  /** Names the writer removed, from the names file. */
  readonly removed?: Readonly<Partial<Record<K, Iterable<string>>>>;
}

/** Every kind, each with a map or set of its own. */
function perKind<K extends string, V>(kinds: readonly K[], make: () => V): Record<K, V> {
  return Object.fromEntries(kinds.map((kind) => [kind, make()])) as Record<K, V>;
}

function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The lists of named things, of the kinds declared. */
export class NamedThings<K extends string = string> {
  readonly kinds: readonly K[];
  private readonly counts: Record<K, Map<string, number>>;
  private readonly addedByHand: Record<K, Set<string>>;
  /** Removed by hand, and not typed again since. */
  private readonly removedByHand: Record<K, Set<string>>;
  private changes = 0;
  private removedChanges = 0;
  private listCache: { version: number; lists: Record<K, readonly string[]> } | undefined;

  constructor(kinds: readonly K[], options: Pick<NamedThingsOptions<K>, "added"> = {}) {
    this.kinds = kinds;
    this.counts = perKind(kinds, () => new Map<string, number>());
    this.addedByHand = perKind(kinds, () => new Set<string>());
    this.removedByHand = perKind(kinds, () => new Set<string>());
    for (const kind of kinds) {
      for (const name of options.added?.[kind] ?? []) {
        const key = normaliseName(name);
        if (key !== "") this.addedByHand[kind].add(key);
      }
    }
  }

  /**
   * After the whole manuscript has been fed: the names removed by hand that
   * it uses are kept as removed; one it does not use is simply off the list,
   * and forgotten.
   */
  protected settleRemoved(removed: NamedThingsOptions<K>["removed"]): void {
    for (const kind of this.kinds) {
      for (const name of removed?.[kind] ?? []) {
        const key = normaliseName(name);
        if (key === "" || this.addedByHand[kind].has(key)) continue;
        if (this.counts[kind].has(key)) this.removedByHand[kind].add(key);
      }
    }
    this.changes += 1;
  }

  /** The lists for a whole manuscript's names, counted once. */
  static ofEntries<K extends string>(kinds: readonly K[], entries: readonly NamedEntry<K>[], options: NamedThingsOptions<K> = {}): NamedThings<K> {
    const things = new NamedThings(kinds, options);
    things.applyEntries([], entries);
    things.settleRemoved(options.removed);
    return things;
  }

  /**
   * An edit took away the uses `removed` and gave `inserted`, each name put in
   * capitals and single-spaced; an empty one is no use. Cost: the size of the
   * edit. Answers whether any count changed. A removed name is not
   * brought back here: that is `typed`'s.
   */
  applyEntries(removed: readonly NamedEntry<K>[], inserted: readonly NamedEntry<K>[]): boolean {
    let changed = false;
    for (const found of removed) {
      const counts = this.counts[found.kind];
      const name = normaliseName(found.name);
      if (counts === undefined || name === "") continue;
      const left = (counts.get(name) ?? 0) - 1;
      if (left > 0) counts.set(name, left);
      else counts.delete(name);
      changed = true;
    }
    for (const found of inserted) {
      const counts = this.counts[found.kind];
      const name = normaliseName(found.name);
      if (counts === undefined || name === "") continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
      changed = true;
    }
    if (changed) this.changes += 1;
    return changed;
  }

  /**
   * The writer typed a name as a new use, and the caret has left it: a
   * removed name is back on its list, and no longer removed. Answers whether
   * it was removed.
   */
  typed(kind: K, name: string): boolean {
    if (!this.removedByHand[kind].delete(normaliseName(name))) return false;
    this.changes += 1;
    this.removedChanges += 1;
    return true;
  }

  /** Bumps whenever the names removed by hand change: what the names file holds changed. */
  get removedVersion(): number {
    return this.removedChanges;
  }

  /** Bumps whenever anything an answer depends on changes. */
  get version(): number {
    return this.changes;
  }

  /** The names on a list, by name: used or added by hand, and not removed. */
  list(kind: K): readonly string[] {
    return this.cachedLists()[kind];
  }

  /** Every name used or added, by name, with its uses and whether it is on the list. */
  entries(kind: K): readonly NameEntry[] {
    const names = new Set<string>([...this.counts[kind].keys(), ...this.addedByHand[kind]]);
    return [...names].sort(compareNames).map((name) => ({
      name,
      uses: this.counts[kind].get(name) ?? 0,
      listed: !this.removedByHand[kind].has(name),
    }));
  }

  /** How many times the manuscript uses a name. */
  uses(kind: K, name: string): number {
    return this.counts[kind].get(normaliseName(name)) ?? 0;
  }

  isListed(kind: K, name: string): boolean {
    const key = normaliseName(name);
    if (this.removedByHand[kind].has(key)) return false;
    return this.addedByHand[kind].has(key) || (this.counts[kind].get(key) ?? 0) > 0;
  }

  isRemoved(kind: K, name: string): boolean {
    return this.removedByHand[kind].has(normaliseName(name));
  }

  /** The writer adds a name to its list: on it at once, and no longer removed. Answers whether anything changed. */
  add(kind: K, name: string): boolean {
    const key = normaliseName(name);
    if (key === "") return false;
    const unremoved = this.removedByHand[kind].delete(key);
    const added = !this.addedByHand[kind].has(key);
    this.addedByHand[kind].add(key);
    if (!unremoved && !added) return false;
    if (unremoved) this.removedChanges += 1;
    this.changes += 1;
    return true;
  }

  /**
   * The writer removes a name from its list: deleted from it, and kept as
   * removed so the uses the script has now do not put it back. Answers
   * whether anything changed.
   */
  remove(kind: K, name: string): boolean {
    const key = normaliseName(name);
    if (key === "") return false;
    const wasAdded = this.addedByHand[kind].delete(key);
    const removes = this.counts[kind].has(key) && !this.removedByHand[kind].has(key);
    if (removes) {
      this.removedByHand[kind].add(key);
      this.removedChanges += 1;
    }
    if (!wasAdded && !removes) return false;
    this.changes += 1;
    return true;
  }

  /** The names the writer added by hand, for the names file. */
  added(kind: K): readonly string[] {
    return [...this.addedByHand[kind]].sort(compareNames);
  }

  /** The names the writer removed and that have not come back, for the names file. */
  removed(kind: K): readonly string[] {
    return [...this.removedByHand[kind]].sort(compareNames);
  }

  /** The names on a list a prefix begins, for autocomplete. Case is the writer's; the answer is in capitals. */
  startingWith(kind: K, prefix: string): readonly string[] {
    const start = normaliseName(prefix);
    return this.list(kind).filter((name) => name.startsWith(start));
  }

  private cachedLists(): Record<K, readonly string[]> {
    if (this.listCache?.version === this.changes) return this.listCache.lists;
    const build = (kind: K): string[] => {
      const names = new Set<string>([...this.counts[kind].keys(), ...this.addedByHand[kind]]);
      return [...names].filter((name) => !this.removedByHand[kind].has(name)).sort(compareNames);
    };
    const lists = Object.fromEntries(this.kinds.map((kind) => [kind, build(kind)])) as unknown as Record<K, readonly string[]>;
    this.listCache = { version: this.changes, lists };
    return lists;
  }
}

// --- The names file ------------------------------------------------------------

/** One section's text: its heading, then its names, each once, in order; nothing when there are none. */
function section(heading: string, names: readonly string[]): string {
  const kept = [...new Set(names.map(normaliseName).filter((name) => name !== ""))].sort();
  return kept.length === 0 ? "" : `${heading}\n${kept.map((name) => `  ${name}\n`).join("")}`;
}

/** The names file's text for what the writer did by hand, of the kinds declared. */
export function serialiseByHand<K extends string>(kinds: readonly NamedKind<K>[], byHand: ByHand<K>): string {
  return [
    ...kinds.map((kind) => section(kind.heading, byHand[kind.id] ?? [])),
    ...kinds.map((kind) => section(kind.removedHeading, byHand.removed?.[kind.id] ?? [])),
  ].join("");
}

/** What a names file's text holds, of the kinds declared; `removed` only when some name was. */
export function parseByHand<K extends string>(kinds: readonly NamedKind<K>[], text: string): ByHand<K> {
  const added = perKind(kinds.map((kind) => kind.id), (): string[] => []);
  const removed = perKind(kinds.map((kind) => kind.id), (): string[] => []);
  let into: string[] | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    if (!/^\s/.test(line)) {
      const heading = line.trim().toLowerCase();
      const kind = kinds.find((one) => heading === one.heading);
      const gone = kinds.find((one) => heading === one.removedHeading || (one.olderRemovedHeadings ?? []).includes(heading));
      into = kind !== undefined ? added[kind.id] : gone !== undefined ? removed[gone.id] : undefined;
      continue;
    }
    if (into === undefined) continue;
    // An older file's removed name may carry a count after a tab: the name is what is before it.
    const name = normaliseName(line.trim().split("\t")[0]!);
    if (name !== "" && !into.includes(name)) into.push(name);
  }
  return kinds.every((kind) => removed[kind.id].length === 0) ? added : { ...added, removed };
}

/** What the names file at `name` in the project holds; nothing done by hand when there is no file. */
export async function readByHand<K extends string>(
  filesystem: Filesystem,
  project: Project,
  name: string,
  kinds: readonly NamedKind<K>[],
): Promise<ByHand<K>> {
  const path = join(project.path, name);
  if (!(await filesystem.exists(path))) return parseByHand(kinds, "");
  const bytes = await filesystem.readFile(path);
  return parseByHand(kinds, new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

/** Write it, whole or not at all (temp, flush, rename). */
export async function writeByHand<K extends string>(
  filesystem: Filesystem,
  project: Project,
  name: string,
  kinds: readonly NamedKind<K>[],
  byHand: ByHand<K>,
): Promise<void> {
  await filesystem.writeFile(join(project.path, name), new TextEncoder().encode(serialiseByHand(kinds, byHand)));
}
