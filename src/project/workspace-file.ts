/**
 * A workspace's own file, open for writing: a note in `notes/` for Notes,
 * `plan.md` for Plan (ADR-0025).
 *
 * The disk is the safe save's (`safe-save.ts`), the one routine the
 * manuscript is saved by too; this says only what a workspace's file is — text,
 * with the file's own habits kept, and no file a blank page — with nothing in
 * it about what the text holds. A workspace hands it the file's text when asked
 * and takes the text back when something else changed the file:
 *
 * - **When.** ADR-0028's three moments — a couple of seconds after the writer
 *   stops, on switching to another application, and on leaving — plus a
 *   fourth that only a workspace has: switching to another workspace. One
 *   autosave (`autosave.ts`) and one save routine, as for the manuscript.
 * - **Never over a file it could not read** (ADR-0008 rule 3). A session only
 *   exists for a file that was read (`readWorkspaceFile` rejects otherwise), and
 *   every save reads the file again first.
 * - **Outside changes, quietly** (ADR-0031). Changed elsewhere and nothing typed:
 *   the version on disk is loaded. Typed as well: the version found is kept
 *   beside it under a dated name, *then* the writer's is written. Neither says
 *   anything; only failures are reported.
 * - **A last save that fails keeps the workspace up** (`leave` answers false),
 *   so the words on screen are never taken down with nowhere else to be.
 *
 * ## In a folder of its own
 *
 * A file may be in a folder inside the project's (`notes/Ideas.md`). The folder
 * is made if it is not there when the file is first written, the dated copy of
 * an outside change is kept beside the file in that folder, and `rename` moves
 * the file to a new name between saves, as `relocate` moves the project.
 *
 * ## Absent is not unreadable
 *
 * A project that has never had a plan has no `plan.md`, and that is a blank
 * page rather than an error (ADR-0016's *absent and unparseable are
 * different*). Nothing is written until the writer writes something, so
 * opening Notes and leaving never creates an empty file.
 *
 * ## What is kept of the file's own habits
 *
 * A byte-order mark and Windows line endings are the file's, not the writer's
 * text, so they are taken off for editing and put back on every write: a
 * note written on Windows stays a Windows file.
 */
import type { Clock } from "./autosave.ts";
import type { Project } from "./bundle.ts";
import { join, type Filesystem } from "./filesystem.ts";
import { autosaved, safeSave } from "./safe-save.ts";
import { message } from "../message.ts";

/** Where a workspace's work stands against the disk (the save pill's three states). */
export type FileSaveState = "saved" | "unsaved" | "saving";

/** A workspace file as read: its text, and how to write that text back as the file had it. */
export interface WorkspaceFileRead {
  /** The text, with Windows line endings as `\n` and no byte-order mark. */
  readonly text: string;
  /** The bytes found, or `undefined` when there was no file. */
  readonly bytes: Uint8Array | undefined;
  readonly habits: FileHabits;
}

/** What a file does that is not its text. */
export interface FileHabits {
  readonly byteOrderMark: boolean;
  readonly windowsLineEndings: boolean;
}

const PLAIN: FileHabits = { byteOrderMark: false, windowsLineEndings: false };
const BOM = [0xef, 0xbb, 0xbf];

/** The text of a file's bytes. Rejects, in the writer's words, when they are not UTF-8 text. */
export function decodeWorkspaceFile(bytes: Uint8Array, file: string): { text: string; habits: FileHabits } {
  let text: string;
  try {
    // `ignoreBOM` keeps a mark in the text, so it is seen and put back.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error(`${file} is not text Write-ist can read, so it has been left as it is.`);
  }
  const byteOrderMark = text.startsWith("﻿");
  if (byteOrderMark) text = text.slice(1);
  const windowsLineEndings = text.includes("\r\n");
  if (windowsLineEndings) text = text.replace(/\r\n/g, "\n");
  return { text, habits: { byteOrderMark, windowsLineEndings } };
}

/** The bytes for `text`, written the way the file was. */
export function encodeWorkspaceFile(text: string, habits: FileHabits): Uint8Array {
  const lines = habits.windowsLineEndings ? text.replace(/\n/g, "\r\n") : text;
  const body = new TextEncoder().encode(lines);
  if (!habits.byteOrderMark) return body;
  const bytes = new Uint8Array(BOM.length + body.length);
  bytes.set(BOM);
  bytes.set(body, BOM.length);
  return bytes;
}

/**
 * Read a workspace's file from a project's folder. An absent file reads as no
 * text; one that is there and cannot be read **rejects**, so nothing is ever
 * opened for writing over it.
 */
export async function readWorkspaceFile(
  filesystem: Filesystem,
  project: Project,
  file: string,
): Promise<WorkspaceFileRead> {
  const path = join(project.path, file);
  if (!(await filesystem.exists(path))) return { text: "", bytes: undefined, habits: PLAIN };
  const bytes = await filesystem.readFile(path);
  return { ...decodeWorkspaceFile(bytes, file), bytes };
}

export interface WorkspaceFilePorts {
  readonly filesystem: Filesystem;
  /** The project as it was opened; `relocate` is how it changes after that. */
  readonly project: Project;
  /** The file's path in the project's folder (`plan.md`, `notes/Ideas.md`). */
  readonly file: string;
  /** What the file holds, in the writer's words for failures: "your notes". */
  readonly noun: string;
  /** The writer's work as the file's text, asked for at each save. */
  readonly text: () => string;
  /**
   * Something else changed the file and the writer had typed nothing: this is
   * it now. Answer `false` if it cannot be loaded (it is not a plan, say): the
   * writer's version then stands, and the other is kept beside it as if they
   * had typed — so neither is lost and nothing unreadable is ever loaded.
   */
  readonly reload: (text: string) => boolean | void;
  readonly report: (trouble: string) => void;
  readonly setSaved: (state: FileSaveState) => void;
  readonly whenSwitchedAway: (act: () => void) => () => void;
  readonly whenSwitchedBack: (act: () => void) => () => void;
  /** For the dated copy's name. The system clock unless a test is it. */
  readonly now?: () => Date;
  readonly clock?: Clock;
}

export interface WorkspaceFileSession {
  /** The project as it is now: `relocate` replaces it. */
  readonly project: Project;
  /** The writer changed their work: it is unsaved, and saves after the pause. */
  readonly changed: () => void;
  readonly unsaved: () => boolean;
  /** Save now. Never rejects: trouble is reported, and the work stays unsaved. */
  readonly save: () => Promise<void>;
  /**
   * The last save, on leaving. Answers whether it landed; if not, the writer
   * has been told, and whatever holds the words must stay up.
   */
  readonly leave: () => Promise<boolean>;
  /**
   * Resolves when the save under way, if any — the pause's own included — has
   * landed or failed. Starts none.
   */
  readonly settled: () => Promise<void>;
  /** Move the project's folder between saves, and go on saving where it went (`save.ts`'s `relocate`). */
  readonly relocate: (move: () => Promise<Project>) => Promise<Project>;
  /** The file's path in the project's folder, as it is now: `rename` changes it. */
  readonly file: () => string;
  /**
   * Move the file to another path between saves — never during one — and go on
   * saving there. `move` does the move and answers the new path; if it fails,
   * the file and the session are as they were.
   */
  readonly rename: (move: (from: string) => Promise<string>) => Promise<string>;
  /**
   * Stop saving, for good: the file is about to be deleted. Nothing waiting is
   * written, and nothing is written after. Only for a file whose work is on
   * disk (`unsaved()` false) or is being thrown away on the writer's word.
   */
  readonly discard: () => void;
}

/** Open a session over a file that has been read. */
export function workspaceFileSession(ports: WorkspaceFilePorts, read: WorkspaceFileRead): WorkspaceFileSession {
  let habits = read.habits;
  // The text as `blank` found it, for the `encode` that follows it at the same save.
  let text: string | undefined;
  const file = safeSave(
    {
      filesystem: ports.filesystem,
      project: ports.project,
      file: ports.file,
      read: read.bytes,
      ...(ports.now === undefined ? {} : { now: ports.now }),
      ...(ports.clock === undefined ? {} : { clock: ports.clock }),
    },
    {
      // A project that has never had a plan has no `plan.md`: a blank page.
      mayBeAbsent: true,
      blank: () => (text = ports.text()) === "",
      encode: () => {
        const bytes = encodeWorkspaceFile(text ?? ports.text(), habits);
        text = undefined;
        return bytes;
      },
      // Hand the version found to the workspace; whether it took it. A file
      // deleted elsewhere loads as a blank page, and stays deleted until the
      // writer writes again.
      load: (found) => {
        if (found === undefined) return ports.reload("") !== false;
        let decoded: { text: string; habits: FileHabits };
        try {
          decoded = decodeWorkspaceFile(found, file.file());
        } catch {
          return false;
        }
        if (ports.reload(decoded.text) === false) return false;
        habits = decoded.habits;
        return true;
      },
    },
  );

  const failed = (error: unknown): string =>
    `Write-ist could not save ${ports.noun}, so your last changes are only on screen. ${message(error)}`;
  const saving = autosaved(file, {
    report: ports.report,
    setSaved: ports.setSaved,
    words: {
      failed,
      unchecked: (error) =>
        `Write-ist could not check whether ${ports.noun} changed outside it. Nothing has been changed. ${message(error)}`,
      staysOpen: "It stays open until it saves, so nothing you have written is lost.",
    },
    ...(ports.clock === undefined ? {} : { clock: ports.clock }),
  });

  const stopAway = ports.whenSwitchedAway(() => void saving.save());
  const stopBack = ports.whenSwitchedBack(() => void saving.save());

  return {
    get project() {
      return file.project;
    },
    changed: saving.changed,
    unsaved: file.unsaved,
    save: saving.save,
    leave: async () => {
      if (!(await saving.leave())) return false;
      stopAway();
      stopBack();
      return true;
    },
    settled: file.settled,
    relocate: file.relocate,
    file: file.file,
    discard: () => {
      saving.discard();
      stopAway();
      stopBack();
    },
    rename: file.rename,
  };
}
