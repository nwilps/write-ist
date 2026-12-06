/**
 * Drafts: the open drafts a project is written in, the locked drafts behind
 * them, and the index that dates them (ADR-0002, ADR-0014, ADR-0025, all three
 * amended 2026-11-26).
 *
 * ## On disk
 *
 * ```
 * manuscript.fountain       the open draft on the trunk — every project has it
 * manuscript 2a.fountain    an open draft on a branch, one a branch, named for it
 * drafts/1.fountain         a locked draft, under its own name, never written again
 * drafts/1.1.fountain
 * drafts.md                 which open draft the writer is in; each lock's date, whether its
 *                           comments were carried forward, and its note; the draft each
 *                           branch was made from; and what a new draft on a branch follows
 * ```
 *
 * **Everything that says which draft is which is a file name**, so losing
 * `drafts.md` costs lock dates, notes and which open draft was in front, and
 * never the drafts or their order (ADR-0014). A project made before drafts has
 * `manuscript.fountain` alone: one open draft on the trunk, which locks as 1.
 *
 * ## Names
 *
 * A name is a **base** — a draft on the trunk, `2` or `1.1` — then, on a
 * branch, **letters**, then an optional **revision**, `.1` to `.99`: `1`,
 * `1.99`, `2a`, `2a.1`, `1.1a`, `2aa`, `2aaa.1` (amended 2026-11-29). Letters
 * count as a spreadsheet's columns do, without end: a to z, then aa, ab … az,
 * ba … zz, then aaa. Each base has its own letters: `2a` and `1.1a` are on
 * different bases.
 *
 * **New letters are the next free one on the base**, whether for a branch made
 * from any draft on it (2, 2a, 2a.1, 2b.3) or for New Draft on a branch: 2a's
 * open draft locks as 2a, 2a.1, then 2b. So a name does not say which draft it
 * came from; `drafts.md` does — `Branched from:` for a branch, `Follows:` for a
 * new draft on a branch — and the Draft Tree draws from that.
 *
 * Names are never renamed. An older project keeps what it was named under
 * earlier rules: `2aa` (a branch from 2a, by its name) and `2a-2` (2a's second
 * new draft, by its hyphen) still read, draw and count as taken. Nothing mints
 * a hyphen now.
 *
 * ## Writing
 *
 * Every file here lands whole or not at all (ADR-0008 rule 5), a locked draft
 * is never written over, and `drafts.md` is never written when it would not
 * read (ADR-0008 rule 3). Each operation reads the folder afresh rather than
 * trusting what a dialog was opened with.
 */
import { decodeFile } from "../decode.ts";
import { message } from "../message.ts";
import { MANUSCRIPT_FILE, type Project } from "./bundle.ts";
import { ignoresCase, join, relativeIn, type Filesystem } from "./filesystem.ts";

/** The folder locked drafts are kept in, each under its own name. */
export const DRAFTS_FOLDER = "drafts";

/** The draft index: which open draft is in front, and each lock's date and note. */
export const DRAFTS_INDEX = "drafts.md";

/** The longest a lock's note may be, in characters: a line, not a letter. Longer is cut, quietly. */
export const NOTE_MAX = 120;

/** The surface's extension, which every draft file shares with the manuscript (`.md` on the prose surface). */
const EXTENSION = MANUSCRIPT_FILE.slice(MANUSCRIPT_FILE.lastIndexOf("."));
const STEM = MANUSCRIPT_FILE.slice(0, MANUSCRIPT_FILE.lastIndexOf("."));

/** The last revision a draft can have: after `1.99` there is only New Draft. */
export const REVISION_MAX = 99;

// --- Names -------------------------------------------------------------------------

/** A draft's name, read. */
export interface DraftName {
  /** Its name without revision or an older name's `-K`: `""` on the trunk, else its letters' (`2a`, `2b`). */
  readonly line: string;
  /** The trunk's number; on a branch 1, or K in an older `2a-K`. */
  readonly number: number;
  /** Its revision, or 0 for none. */
  readonly revision: number;
}

/** A name read, or `undefined` when it is not one. */
export function parseDraftName(text: string): DraftName | undefined {
  let rest = text;
  let revision = 0;
  const revised = /\.([1-9]\d*)$/.exec(rest);
  if (revised !== null) {
    revision = Number(revised[1]);
    rest = rest.slice(0, revised.index);
  }
  if (/^[1-9]\d*$/.test(rest)) return { line: "", number: Number(rest), revision };
  let number = 1;
  const later = /-([2-9]|[1-9]\d+)$/.exec(rest);
  if (later !== null) {
    number = Number(later[1]);
    rest = rest.slice(0, later.index);
  }
  if (!/[a-z]$/.test(rest) || parseDraftName(rest.slice(0, -1)) === undefined) return undefined;
  return { line: rest, number, revision };
}

/**
 * The draft a branch departs from as its name alone says it: `2` for `2a`, `2a`
 * for an older `2aa`. What `drafts.md` records wins over this (`branchedFrom`);
 * this is for a branch made before that was kept.
 */
export function departsFrom(line: string): string {
  return line.slice(0, -1);
}

/**
 * The draft on the trunk a name is lettered on: `2` for 2, 2a, 2a.1, 2b.3,
 * 2aa and 2a-2; `1.1` for 1.1 and 1.1a. A draft on the trunk is its own base.
 */
export function branchBase(name: string): string | undefined {
  if (parseDraftName(name) === undefined) return undefined;
  return /^[1-9]\d*(?:\.[1-9]\d*)?/.exec(name)![0];
}

/** Letters as a number, as a spreadsheet counts its columns: a 1, z 26, aa 27, az 52, ba 53, zz 702, aaa 703. */
export function lettersNumber(letters: string): number {
  return [...letters].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 96, 0);
}

/** The letters for a number, from 1: `lettersNumber`'s other way round. Never runs out. */
export function numberLetters(number: number): string {
  let letters = "";
  for (let left = number; left > 0; left = Math.floor((left - 1) / 26)) {
    letters = String.fromCharCode(97 + ((left - 1) % 26)) + letters;
  }
  return letters;
}

/** Whether a name is a branch's own, `2a`: what an open draft on a branch is named for. */
function isBranch(line: string): boolean {
  const read = parseDraftName(line);
  return read !== undefined && read.line === line && line !== "";
}

// --- Files -------------------------------------------------------------------------

/** An open draft: written in, and not yet locked. */
export interface OpenDraft {
  /** Its branch, `""` for the trunk. */
  readonly line: string;
  /** Its file, in the project's folder: `manuscript.fountain`, `manuscript 2a.fountain`. */
  readonly file: string;
}

/** The file an open draft on this branch is kept in. */
export function openDraftFile(line: string): string {
  return line === "" ? MANUSCRIPT_FILE : `${STEM} ${line}${EXTENSION}`;
}

/** The branch an open draft's file is for, or `undefined` when the file is not one. */
export function lineOfOpenDraft(file: string): string | undefined {
  if (file === MANUSCRIPT_FILE) return "";
  if (!file.startsWith(`${STEM} `) || !file.endsWith(EXTENSION)) return undefined;
  const line = file.slice(STEM.length + 1, -EXTENSION.length);
  return isBranch(line) ? line : undefined;
}

/** Where a locked draft is kept, in the project's folder: `drafts/1.1.fountain`. */
export function lockedDraftFile(name: string): string {
  return `${DRAFTS_FOLDER}/${name}${EXTENSION}`;
}

/** The trunk's open draft: `manuscript.fountain`. */
export const TRUNK: OpenDraft = { line: "", file: MANUSCRIPT_FILE };

/** One of a project's drafts, as a file in its folder says: an open one, or a locked one. */
export type DraftFile = { readonly kind: "open"; readonly line: string } | { readonly kind: "locked"; readonly name: string };

/**
 * **The one rule for which files are the project's drafts**: whether `path`
 * is one, and which. An open draft — the trunk's `manuscript.fountain`, or a
 * branch's `manuscript 2a.fountain` — or a locked one, `drafts/1.1.fountain`.
 * `undefined` for anything else, in the project or out of it: `drafts.md`, a
 * dated copy kept beside the manuscript, a workspace's file.
 *
 * Anything that writes a file the writer chose asks this first, so nothing but
 * the save routine ever writes an open draft, and nothing at all writes a
 * locked one (ADR-0002). Paths are compared as written, as the project's own
 * are made (`join`).
 */
export function draftFileAt(project: Project, path: string): DraftFile | undefined {
  // Compared as paths, not strings: on Windows a dialog may hand back either
  // separator, and any case, for the same file. Every draft's file name is
  // lower case, so there a name in another case is read as the draft it is.
  const relative = relativeIn(project.path, path);
  if (relative === undefined || relative === "") return undefined;
  const file = ignoresCase(project.path) ? relative.toLowerCase() : relative;
  const line = lineOfOpenDraft(file);
  if (line !== undefined) return { kind: "open", line };
  const folder = `${DRAFTS_FOLDER}/`;
  if (!file.startsWith(folder) || !file.endsWith(EXTENSION)) return undefined;
  const name = file.slice(folder.length, -EXTENSION.length);
  return parseDraftName(name) === undefined ? undefined : { kind: "locked", name };
}

/**
 * Whether `path` is the project's own `drafts.md`, there yet or not. Not a
 * draft (`draftFileAt` says `undefined` for it), but an export over it would
 * cost the writer their lock dates and notes, so an export refuses it as it
 * refuses a draft (Noah, on #168). Compared as `draftFileAt` compares.
 */
export function isDraftsIndexAt(project: Project, path: string): boolean {
  const relative = relativeIn(project.path, path);
  return relative !== undefined && (ignoresCase(project.path) ? relative.toLowerCase() : relative) === DRAFTS_INDEX;
}

/**
 * `path` as the project spells its own file, when on disk it **is** one of
 * the project's drafts or its `drafts.md` under another spelling; otherwise
 * `path` unchanged. An export asks `draftFileAt` and `isDraftsIndexAt` of
 * what this answers, not of what the save dialog handed back.
 *
 * On macOS the disk usually ignores case, so `Manuscript.fountain` typed into
 * the save dialog is the manuscript, and the spelling rules (which keep case
 * off Windows, since on Linux it is another file) let an export write over
 * it. Whether it is the same file depends on the disk, not the path —
 * case-sensitive APFS exists — so the disk is asked (`sameFile`), and only
 * when the path, read without case, names one of the project's own files:
 * every draft's file name is lower case, and so is `drafts.md`.
 */
export async function asTheProjectSpellsIt(filesystem: Filesystem, project: Project, path: string): Promise<string> {
  if (draftFileAt(project, path) !== undefined || isDraftsIndexAt(project, path)) return path;
  const relative = relativeIn(project.path.toLowerCase(), path.toLowerCase());
  if (relative === undefined || relative === "") return path;
  const own = join(project.path, relative);
  if (draftFileAt(project, own) === undefined && !isDraftsIndexAt(project, own)) return path;
  return (await filesystem.sameFile(path, own)) ? own : path;
}

/** What an export says when it is pointed at the project's `drafts.md`, before "Choose another place". */
export const DRAFTS_INDEX_REFUSAL = `That is ${DRAFTS_INDEX}, where this project keeps its drafts' names and notes.`;

// --- The index ---------------------------------------------------------------------

/** What `drafts.md` says about one locked draft. */
export interface DraftRecord {
  /** The day it was locked, `YYYY-MM-DD`, in the writer's own time. */
  readonly locked?: string;
  /**
   * Whether *Carry comments forward* was ticked at the lock: `Comments: carried`
   * or `Comments: not carried`. Absent for a lock recorded before it was kept
   * (amended 2026-11-29), and then never written in.
   */
  readonly carried?: boolean;
  /** The writer's note, one line. */
  readonly note?: string;
  /**
   * For a branch's section (`## 2b`), the locked draft it was made from:
   * `Branched from: 2a`. Absent for a branch made before it was kept
   * (amended 2026-11-29), whose name says it (`departsFrom`).
   */
  readonly from?: string;
  /**
   * For a new draft locked on a branch (`## 2b`, locked from 2a's open draft),
   * the lock it came after on that open draft: `Follows: 2a.1`. What keeps it
   * on 2a's row of the Draft Tree, since its letters are its own.
   */
  readonly follows?: string;
}

/** `drafts.md`, read. */
export interface DraftIndex {
  /** The open draft's file the writer was last in. */
  readonly writingIn: string | undefined;
  readonly records: ReadonlyMap<string, DraftRecord>;
  /** Sections that name no draft, kept as they were found and written back after the rest. */
  readonly others: readonly string[];
}

const HEADING = "# Drafts";
const CARRIED = "carried";
const NOT_CARRIED = "not carried";
const EMPTY_INDEX: DraftIndex = { writingIn: undefined, records: new Map(), others: [] };

/** Read `drafts.md`. Throws, in words, for a file that is not one. */
export function parseDraftIndex(text: string): DraftIndex {
  const lines = text.split(/\r\n?|\n/);
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first < 0 || lines[first]!.trim() !== HEADING) throw new Error(`it does not begin with “${HEADING}”.`);

  let writingIn: string | undefined;
  const records = new Map<string, DraftRecord>();
  const others: string[] = [];
  // The section being read: a draft's, or one kept as found.
  let draft: { name: string; locked?: string; carried?: boolean; from?: string; follows?: string; note: string[] } | undefined;
  let other: string[] | undefined;

  const finish = (): void => {
    if (draft !== undefined) {
      const note = cleanNote(draft.note.join(" "));
      records.set(draft.name, {
        ...(draft.locked === undefined ? {} : { locked: draft.locked }),
        ...(draft.carried === undefined ? {} : { carried: draft.carried }),
        ...(note === "" ? {} : { note }),
        ...(draft.from === undefined ? {} : { from: draft.from }),
        ...(draft.follows === undefined ? {} : { follows: draft.follows }),
      });
    }
    if (other !== undefined) others.push(other.join("\n").trimEnd());
    draft = undefined;
    other = undefined;
  };

  for (const line of lines.slice(first + 1)) {
    const heading = /^##[ \t]+(.*?)[ \t]*$/.exec(line);
    if (heading !== null) {
      finish();
      if (parseDraftName(heading[1]!) !== undefined) draft = { name: heading[1]!, note: [] };
      else other = [line];
      continue;
    }
    if (other !== undefined) {
      other.push(line);
      continue;
    }
    if (draft === undefined) {
      const labelled = /^Writing in:[ \t]*(.*?)[ \t]*$/.exec(line);
      if (labelled !== null) writingIn = labelled[1]!;
      continue;
    }
    // The labelled lines come before the note; once the note has begun, a line is the note's.
    const locked = /^Locked:[ \t]*(\d{4}-\d{2}-\d{2})[ \t]*$/.exec(line);
    const comments = /^Comments:[ \t]*(carried|not carried)[ \t]*$/.exec(line);
    // Only a draft's name: anything else on the line is the note's, kept as it was.
    const from = /^Branched from:[ \t]*(\S+)[ \t]*$/.exec(line);
    const follows = /^Follows:[ \t]*(\S+)[ \t]*$/.exec(line);
    if (locked !== null && draft.note.length === 0) draft.locked = locked[1]!;
    else if (comments !== null && draft.note.length === 0) draft.carried = comments[1] === CARRIED;
    else if (from !== null && draft.note.length === 0 && parseDraftName(from[1]!) !== undefined) draft.from = from[1]!;
    else if (follows !== null && draft.note.length === 0 && parseDraftName(follows[1]!) !== undefined) draft.follows = follows[1]!;
    else if (line.trim() !== "") draft.note.push(line.trim());
  }
  finish();
  return { writingIn, records, others };
}

/** `drafts.md`, written: a heading, the open draft the writer is in, and a section for each lock. */
export function serialiseDraftIndex(index: DraftIndex): string {
  const out = [HEADING, ""];
  if (index.writingIn !== undefined) out.push(`Writing in: ${index.writingIn}`, "");
  for (const name of [...index.records.keys()].sort(byName)) {
    const { locked, carried, note, from, follows } = index.records.get(name)!;
    out.push(`## ${name}`, "");
    // A record from before `Comments:` or `Branched from:` was kept is written as it was found: without them.
    const labels = [
      ...(from === undefined ? [] : [`Branched from: ${from}`]),
      ...(follows === undefined ? [] : [`Follows: ${follows}`]),
      ...(locked === undefined ? [] : [`Locked: ${locked}`]),
      ...(carried === undefined ? [] : [`Comments: ${carried ? CARRIED : NOT_CARRIED}`]),
    ];
    if (labels.length > 0) out.push(...labels, "");
    if (note !== undefined && note !== "") out.push(note, "");
  }
  for (const other of index.others) out.push(other, "");
  return out.join("\n");
}

/**
 * A note as it is kept: one line, without a heading's `#` in front, and at most
 * `NOTE_MAX` characters. Put right quietly, never refused.
 */
export function cleanNote(typed: string): string {
  const line = typed.replace(/\s+/g, " ").trim().replace(/^#+\s*/, "");
  return [...line].slice(0, NOTE_MAX).join("").trim();
}

// --- Reading ---------------------------------------------------------------------

/** A locked draft: its name, and what the index says of it. */
export interface LockedDraft {
  readonly name: string;
  readonly parsed: DraftName;
  /**
   * The open draft's line it was locked from: `""` for the trunk, else that
   * branch's own name. Its own letters, unless `drafts.md` says it follows a
   * lock on another line (`Follows:`): 2b locked from 2a's open draft is on 2a.
   */
  readonly line: string;
  readonly locked: string | undefined;
  /** Whether its comments were carried forward at the lock; `undefined` when that was not recorded. */
  readonly carried: boolean | undefined;
  readonly note: string | undefined;
}

/** Every draft a project has. */
export interface Drafts {
  /** Locked, in name order. */
  readonly locked: readonly LockedDraft[];
  /** Open, the trunk's first. */
  readonly open: readonly OpenDraft[];
  /** The open draft the writer is in. */
  readonly active: OpenDraft;
  /**
   * `drafts.md`, or `undefined` when it is there and would not read — then it
   * is never written, so nothing can be locked or branched, and why is here.
   */
  readonly index: DraftIndex | undefined;
  readonly trouble?: string;
}

/** Why something could not be done to the drafts, in the writer's words. Nothing was changed. */
export class CannotChangeDrafts extends Error {}

/**
 * Read a project's drafts from its folder. Never rejects for `drafts.md`: one
 * that is missing is an empty index, and one that will not read is said in
 * `trouble` and left alone. Rejects only when the folder cannot be listed.
 */
export async function readDrafts(filesystem: Filesystem, project: Project): Promise<Drafts> {
  const [root, folder] = await Promise.all([
    filesystem.readDirectory(project.path),
    // An absent folder reads as empty: a project that has never locked.
    filesystem.readDirectory(join(project.path, DRAFTS_FOLDER)),
  ]);
  const branches = root
    .filter((entry) => !entry.isDirectory)
    .map((entry) => lineOfOpenDraft(entry.name))
    .filter((line): line is string => line !== undefined && line !== "")
    .sort(byName);
  // The trunk's is always there: it is the manuscript every project has.
  const open: OpenDraft[] = [TRUNK, ...branches.map((line) => ({ line, file: openDraftFile(line) }))];

  let index: DraftIndex | undefined = EMPTY_INDEX;
  let trouble: string | undefined;
  const indexPath = join(project.path, DRAFTS_INDEX);
  if (await filesystem.exists(indexPath)) {
    try {
      index = parseDraftIndex(decodeFile(await filesystem.readFile(indexPath)).text);
    } catch (error) {
      index = undefined;
      trouble = `Write-ist could not read this project's ${DRAFTS_INDEX}, so it will not change it. ${message(error)}`;
    }
  }

  const locked = folder
    .filter((entry) => !entry.isDirectory && entry.name.endsWith(EXTENSION))
    .map((entry) => entry.name.slice(0, -EXTENSION.length))
    .map((name) => ({ name, parsed: parseDraftName(name) }))
    .filter((each): each is { name: string; parsed: DraftName } => each.parsed !== undefined)
    .sort((a, b) => byName(a.name, b.name))
    .map(({ name, parsed }): LockedDraft => {
      const record = index?.records.get(name);
      return { name, parsed, line: lineOf(index, parsed.line), locked: record?.locked, carried: record?.carried, note: record?.note };
    });

  const active = open.find((each) => each.file === index?.writingIn) ?? TRUNK;
  return { locked, open, active, index, ...(trouble === undefined ? {} : { trouble }) };
}

/**
 * The line a name's own letters (`DraftName.line`) are on: followed back
 * through `Follows:` to the branch whose open draft locked it. Without the
 * index, or with nothing recorded, its own.
 */
function lineOf(index: DraftIndex | undefined, own: string): string {
  const seen = new Set<string>();
  let line = own;
  for (;;) {
    const follows = index?.records.get(line)?.follows;
    const next = follows === undefined ? "" : parseDraftName(follows)!.line;
    // Only ever along a branch; and a loop written by hand ends where it began again.
    if (next === "" || seen.has(line)) return line;
    seen.add(line);
    line = next;
  }
}

// --- What a lock would be called -----------------------------------------------------

/**
 * What locking an open draft would call it. The first lock on a line has one
 * name — 1 on the trunk, the branch's own (2a) on a branch — and the writer is
 * not asked to choose. After that, a revision continues the latest lock on the
 * line (1.1 after 1, 1.2 after 1.1, 2b.1 after 2b), up to .99; and a new draft
 * is, on the trunk, the next number (2 after 1.1) and, on a branch, the next
 * free letters on its base (2b after 2a.1, `nextLetters`) — never 2a-2, never
 * 3a. After .99 there is no revision, so only New Draft is offered (`"new"`).
 */
export type LockNames =
  | { readonly kind: "first"; readonly name: string }
  | { readonly kind: "choose"; readonly revision: string; readonly newDraft: string }
  | { readonly kind: "new"; readonly name: string };

export function lockNames(drafts: Drafts, open: OpenDraft): LockNames {
  const latest = continues(drafts, open);
  if (latest === undefined) return { kind: "first", name: open.line === "" ? "1" : open.line };
  const newDraft =
    open.line === ""
      ? String(Math.max(...drafts.locked.filter((draft) => draft.line === "").map((draft) => draft.parsed.number)) + 1)
      : nextLetters(drafts, branchBase(open.line)!);
  if (latest.parsed.revision >= REVISION_MAX) return { kind: "new", name: newDraft };
  // The latest lock's own draft with the next revision: 2b.1 after 2b, and an older 2a-2.1 after 2a-2.
  const draft = latest.parsed.revision === 0 ? latest.name : latest.name.slice(0, latest.name.lastIndexOf("."));
  return { kind: "choose", revision: `${draft}.${latest.parsed.revision + 1}`, newDraft };
}

/**
 * **The name a lock of this open draft takes when the writer changes nothing**
 * in Lock this Draft…: the one name there is, or, given the choice, the
 * revision — the dialog's first and default choice. The draft pill says it
 * beside an open draft (pre-MVP polish, 2026-12-03), and the dialog starts
 * on it, both from here, so the two cannot disagree.
 */
export function lockNameByDefault(names: LockNames): string {
  return names.kind === "choose" ? names.revision : names.name;
}

/** The names a lock of this open draft may take now, whichever is chosen. */
function lockable(names: LockNames): string[] {
  return names.kind === "choose" ? [names.revision, names.newDraft] : [names.name];
}

/** The latest locked draft on an open draft's line — what it continues — or `undefined` before its first lock. */
export function continues(drafts: Drafts, open: OpenDraft): LockedDraft | undefined {
  // In name order, a line's locks are in the order they were made: each new letter was the next free one.
  return drafts.locked.filter((draft) => draft.line === open.line).sort((a, b) => byName(a.name, b.name)).at(-1);
}

/**
 * The name the next branch from a locked draft takes: the next free letters on
 * the base it sits on (`nextLetters`). From 2, 2a, 2a.1 or 2b.3 alike, 2a then
 * 2b then 2c; from 1.1 or 1.1a, 1.1a then 1.1b. `undefined` only for a name
 * that is not a draft's.
 */
export function nextBranch(drafts: Drafts, from: string): string | undefined {
  const base = branchBase(from);
  return base === undefined ? undefined : nextLetters(drafts, base);
}

/**
 * The base's first letters no draft has: none locked, open or recorded in
 * `drafts.md` under them, whatever rule named it — so an older `2aa` or `2a-2`
 * counts. Never runs out: after z comes aa (or ab, when aa is taken).
 */
export function nextLetters(drafts: Drafts, base: string): string {
  const names = [
    ...drafts.locked.map((draft) => draft.name),
    ...drafts.open.map((open) => open.line),
    ...(drafts.index?.records.keys() ?? []),
  ];
  const taken = new Set(
    names
      .filter((name) => branchBase(name) === base)
      .map((name) => /^[a-z]*/.exec(name.slice(base.length))![0])
      .filter((letters) => letters !== "")
      .map(lettersNumber),
  );
  let number = 1;
  while (taken.has(number)) number++;
  return `${base}${numberLetters(number)}`;
}

/**
 * The locked draft a branch was made from: what `drafts.md` recorded, else what
 * its name says, for a branch made before that was kept. Never written back
 * for an older one: it is read, not invented.
 */
export function branchedFrom(drafts: Drafts, line: string): string {
  return drafts.index?.records.get(line)?.from ?? departsFrom(line);
}

// --- Changing them -------------------------------------------------------------------

/** What the writer asked a lock to do. */
export interface LockRequest {
  /** The open draft being locked. */
  readonly open: OpenDraft;
  /** The name to lock it as: one of `lockNames`. */
  readonly name: string;
  /** The open draft's bytes as they are now — comments and all, since a locked draft keeps its comments (ADR-0018). */
  readonly bytes: Uint8Array;
  /** The writer's note; cleaned (`cleanNote`), and left out when empty. */
  readonly note: string;
  /** Whether *Carry comments forward* was ticked, kept in the index as `Comments:` (ADR-0018). */
  readonly carried: boolean;
  /** The day, `YYYY-MM-DD` (`localDay`). */
  readonly today: string;
}

/**
 * Lock: copy the open draft **backward** into `drafts/<name>`, never to be
 * written again, and date it in the index (ADR-0014). The open draft is not
 * touched: the writer goes on in it.
 *
 * Whole or not at all. The locked file is written first, landing whole or not
 * at all, and then the index; if the index cannot be written the locked file
 * is taken away again, so a failed lock leaves the project as it was. Answers
 * the drafts as they are now.
 */
export async function lockDraft(filesystem: Filesystem, project: Project, request: LockRequest): Promise<Drafts> {
  const drafts = await readDrafts(filesystem, project);
  const index = writable(drafts);
  const names = lockNames(drafts, request.open);
  if (!lockable(names).includes(request.name)) {
    throw new CannotChangeDrafts(`Draft ${request.name} is not the next name for this draft, so nothing was locked.`);
  }
  const path = join(project.path, lockedDraftFile(request.name));
  // Never over a locked draft: that is what makes locking trustworthy (ADR-0002).
  if (await filesystem.exists(path)) {
    throw new CannotChangeDrafts(`There is already a Draft ${request.name} in this project, so nothing was locked.`);
  }
  await filesystem.createDirectory(join(project.path, DRAFTS_FOLDER));
  await filesystem.writeFile(path, request.bytes);

  const note = cleanNote(request.note);
  const records = new Map(index.records);
  // A branch's first lock keeps the `Branched from:` its branching wrote.
  const from = index.records.get(request.name)?.from;
  // A new draft on a branch has letters of its own, so what it follows is what keeps it on this line.
  const parsed = parseDraftName(request.name)!;
  const follows = parsed.line !== "" && parsed.line !== request.open.line && parsed.revision === 0 ? continues(drafts, request.open)?.name : undefined;
  records.set(request.name, {
    locked: request.today,
    carried: request.carried,
    ...(note === "" ? {} : { note }),
    ...(from === undefined ? {} : { from }),
    ...(follows === undefined ? {} : { follows }),
  });
  const updated: DraftIndex = { ...index, writingIn: request.open.file, records };
  try {
    await writeIndex(filesystem, project, updated);
  } catch (error) {
    // Taken back, so there is no lock half made. If even that fails, what is
    // left is a locked draft without its date, which is still a locked draft.
    await filesystem.removeWorkspaceFile(path, DRAFTS_FOLDER).catch(() => {});
    throw error;
  }
  const locked: LockedDraft = {
    name: request.name,
    parsed,
    line: request.open.line,
    locked: request.today,
    carried: request.carried,
    note: note === "" ? undefined : note,
  };
  return {
    ...drafts,
    locked: [...drafts.locked, locked].sort((a, b) => byName(a.name, b.name)),
    active: request.open,
    index: updated,
  };
}

/**
 * Branch from a locked draft: a new open draft on a branch of its own (2a),
 * starting as a copy of it, and the one the writer is in from now on. Every
 * other open draft stays as it is, unlocked. `drafts.md` records which draft
 * it came from, under the branch's own heading. Answers the new open draft.
 */
export async function branchFrom(filesystem: Filesystem, project: Project, from: string): Promise<OpenDraft> {
  const drafts = await readDrafts(filesystem, project);
  const index = writable(drafts);
  if (!drafts.locked.some((draft) => draft.name === from)) {
    throw new CannotChangeDrafts(`There is no locked Draft ${from} to branch from.`);
  }
  const line = nextBranch(drafts, from)!;
  const open: OpenDraft = { line, file: openDraftFile(line) };
  const path = join(project.path, open.file);
  if (await filesystem.exists(path)) {
    throw new CannotChangeDrafts(`There is already a file called “${open.file}” in this project, so no branch was made.`);
  }
  const bytes = await filesystem.readFile(join(project.path, lockedDraftFile(from)));
  await filesystem.writeFile(path, bytes);
  // If this fails the branch is still there, in the tree, drawn from what its
  // name says, and the project opens in the draft it opened in before.
  const records = new Map(index.records);
  records.set(line, { ...records.get(line), from });
  await writeIndex(filesystem, project, { ...index, writingIn: open.file, records });
  return open;
}

/** The writer moves to another open draft: the one the project opens in from now on. */
export async function chooseOpenDraft(filesystem: Filesystem, project: Project, open: OpenDraft): Promise<void> {
  const drafts = await readDrafts(filesystem, project);
  const index = writable(drafts);
  if (!drafts.open.some((each) => each.file === open.file)) {
    throw new CannotChangeDrafts(`“${open.file}” is no longer in this project.`);
  }
  if (index.writingIn === open.file || (index.writingIn === undefined && open.file === TRUNK.file)) return;
  await writeIndex(filesystem, project, { ...index, writingIn: open.file });
}

/** The index, if it may be written. */
function writable(drafts: Drafts): DraftIndex {
  if (drafts.index === undefined) {
    throw new CannotChangeDrafts(`${drafts.trouble ?? `Write-ist could not read ${DRAFTS_INDEX}.`} Nothing was changed.`);
  }
  return drafts.index;
}

async function writeIndex(filesystem: Filesystem, project: Project, index: DraftIndex): Promise<void> {
  await filesystem.writeFile(join(project.path, DRAFTS_INDEX), new TextEncoder().encode(serialiseDraftIndex(index)));
}

/** Today in the writer's own time, `YYYY-MM-DD`: a lock's date. */
export function localDay(moment: Date): string {
  const two = (value: number): string => String(value).padStart(2, "0");
  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
}

/**
 * Names in the order a person counts them, and the order a line's locks were
 * made in: numbers as numbers (1.9 before 1.10), letters as a spreadsheet's
 * columns (2z before 2aa, 2az before 2ba), and a draft before its revisions,
 * its revisions before its branches' letters, and an older `-K` after them:
 * 2, 2.1, 2a, 2a.1, 2a-2, 2b.
 */
export function byName(a: string, b: string): number {
  const [left, right] = [nameParts(a), nameParts(b)];
  for (let at = 0; at < Math.min(left.length, right.length); at++) {
    const [x, y] = [left[at]!, right[at]!];
    const order = partRank(x) - partRank(y) || (/\d/.test(x) ? Number(x) - Number(y) : x.length - y.length || (x < y ? -1 : x > y ? 1 : 0));
    if (order !== 0) return order;
  }
  return left.length - right.length;
}

const nameParts = (name: string): string[] => name.match(/\d+|[a-z]+|[^\da-z]/g) ?? [];
/** Which kind of part comes first where two names differ: a revision's point, then letters, then a hyphen, then anything else. */
const partRank = (part: string): number => (part === "." ? 0 : /^[a-z]/.test(part) ? 1 : part === "-" ? 2 : 3);

// --- The map ---------------------------------------------------------------------

/** Where a node sits on the Draft Tree's map: a column and a row of a grid. */
interface Place {
  /** Left to right, from 0. */
  readonly column: number;
  /** Top to bottom, from 0: the trunk is row 0. */
  readonly row: number;
  /** The line it is on: `""` for the trunk, else the branch's own name (`2a`). */
  readonly line: string;
}

/** One node of the map: a locked draft, or an open draft at the tip of its line. */
export type MapNode =
  | (Place & {
      readonly kind: "locked";
      readonly draft: LockedDraft;
      /** A revision (1.1), drawn smaller than a draft. */
      readonly revision: boolean;
    })
  | (Place & {
      readonly kind: "open";
      readonly open: OpenDraft;
      /** What it continues, or `undefined` before its first lock. */
      readonly after: LockedDraft | undefined;
      /** What its first lock will be called, before it has one. */
      readonly first: string;
    });

/**
 * A line drawn between two nodes, by their place in `nodes`. On one row it
 * runs along a line; between rows it is a branch leaving the draft above.
 */
export interface MapLink {
  readonly from: number;
  readonly to: number;
}

/** The Draft Tree as a map: its nodes, the lines between them, and how many columns and rows it takes. */
export interface DraftMap {
  readonly nodes: readonly MapNode[];
  readonly links: readonly MapLink[];
  readonly columns: number;
  readonly rows: number;
}

/**
 * The Draft Tree as a map of nodes. **The trunk runs left to right along the
 * top** — 1, its revisions 1.1 and 1.2 stepping on from it, then 2, 3 — and its
 * open draft is the last node. A line is in the order it was locked, so a
 * revision sits between its draft and the next one.
 *
 * **A branch forks below the draft it leaves** — the one `drafts.md` says it
 * was made from, else the one its name says (`branchedFrom`) — starting one column to its
 * right, and runs on left to right with its own drafts, revisions and open
 * draft. Branches from the rightmost drafts are nearest the line they leave and
 * a branch's own branches come straight under it, so the line dropping from a
 * draft to its branch never crosses another. A branch whose draft is not there
 * is drawn on a row of its own at the foot, so nothing is ever left out.
 */
export function draftMap(drafts: Drafts): DraftMap {
  const nodes: MapNode[] = [];
  const links: MapLink[] = [];
  const lines = new Set<string>([...drafts.locked.map((draft) => draft.line), ...drafts.open.map((open) => open.line)]);
  const drawn = new Set<string>();
  /** Each row's taken columns, as `[first, last]` spans, with the node a branch's span drops from. */
  const taken: [number, number, number | undefined][][] = [];
  const branchesFrom = (name: string): string[] =>
    [...lines].filter((line) => line !== "" && branchedFrom(drafts, line) === name).sort(byName);
  const free = (row: number, first: number, last: number): boolean =>
    (taken[row] ?? []).every(([a, b]) => b < first || a > last);
  /** Whether the drop from `origin`, down its column, may pass a row: nothing there but another drop from it. */
  const passes = (row: number, column: number, origin: number): boolean =>
    (taken[row] ?? []).every(([a, b, from]) => b < column || a > column || (from === origin && a === column));
  const take = (row: number, first: number, last: number, origin?: number): void => {
    (taken[row] ??= []).push([first, last, origin]);
  };

  /** A line's drafts in the order they were locked, then its open draft. */
  const onLine = (line: string): (Omit<MapNode & { kind: "locked" }, keyof Place> | Omit<MapNode & { kind: "open" }, keyof Place>)[] => {
    const locked = drafts.locked
      .filter((draft) => draft.line === line)
      .sort((a, b) => byName(a.name, b.name))
      .map((draft) => ({ kind: "locked" as const, draft, revision: draft.parsed.revision !== 0 }));
    const open = drafts.open.find((each) => each.line === line);
    return open === undefined
      ? locked
      : [...locked, { kind: "open" as const, open, after: continues(drafts, open), first: line === "" ? "1" : line }];
  };

  /**
   * The first row under the node at `origin` with room for a branch from its
   * column to `last`, reached by a drop down that column crossing nothing but
   * the drops to its other branches, which it runs along.
   */
  const rowFor = (origin: number, last: number): number => {
    const { row: from, column: first } = nodes[origin]!;
    for (let row = from + 1; ; row++) {
      if (free(row, first, last)) return row;
      if (!passes(row, first, origin)) break;
    }
    // Not reached by the order lines are drawn in; still, somewhere, rather than nowhere.
    let row = from + 1;
    while (!free(row, first, last)) row++;
    return row;
  };

  const drawLine = (line: string, row: number, column: number, origin: number | undefined): void => {
    drawn.add(line);
    const start = nodes.length;
    const shown = onLine(line);
    shown.forEach((node, at) => {
      nodes.push({ ...node, column: column + at, row, line } as MapNode);
      if (at > 0) links.push({ from: start + at - 1, to: start + at });
    });
    if (origin !== undefined) {
      links.push({ from: origin, to: start });
      const above = nodes[origin]!;
      take(row, above.column, column + shown.length - 1, origin);
      for (let between = above.row + 1; between < row; between++) take(between, above.column, above.column, origin);
    } else {
      take(row, column, column + shown.length - 1);
    }
    // Rightmost first, so the branches leaving later drafts sit nearer the line.
    for (let at = shown.length - 1; at >= 0; at--) {
      const node = nodes[start + at]!;
      if (node.kind !== "locked") continue;
      for (const branch of branchesFrom(node.draft.name)) {
        if (drawn.has(branch)) continue;
        const length = onLine(branch).length;
        drawLine(branch, rowFor(start + at, node.column + length), node.column + 1, start + at);
      }
    }
  };

  drawLine("", 0, 0, undefined);
  for (const line of [...lines].sort(byName)) {
    if (!drawn.has(line)) drawLine(line, taken.length, 0, undefined);
  }
  return {
    nodes,
    links,
    columns: Math.max(...nodes.map((node) => node.column)) + 1,
    rows: Math.max(...nodes.map((node) => node.row)) + 1,
  };
}
