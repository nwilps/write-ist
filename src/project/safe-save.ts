/**
 * **The safe save**: the one routine that writes a writer's file, whatever the
 * file holds — the manuscript (`save.ts`) and a workspace's own file
 * (`workspace-file.ts`) alike (ADR-0008, ADR-0028, ADR-0031).
 *
 * Each kind of file says only what is its own — how the work becomes bytes, how
 * bytes found on disk become the work again, and whether no file at all is a
 * blank page — as a `SavedFile`. Everything about the disk is here, once:
 *
 * - **Read first, every time.** Each save reads the file and compares it with
 *   every version Write-ist itself left there (`ours`). A read that fails
 *   rejects before anything is written: never over a file that could not be
 *   read (ADR-0008 rule 3).
 * - **Changed elsewhere, nothing typed:** the version found is loaded and
 *   nothing is written, because loading is not a change. A file that will not
 *   load is treated as if the writer had typed.
 * - **Changed elsewhere, and typed:** the version found is kept beside the file,
 *   in its folder, byte for byte under a dated name (`copyNameFor`), *before*
 *   the file is replaced; a copy that could not be written stops the save.
 * - **Atomic** — temp, flush, rename — which the `Filesystem` port promises
 *   (ADR-0008 rule 5), and **never for ever**: every question to the disk waits
 *   at most `DISK_LIMIT` (#64).
 * - **A failed write leaves the work unsaved**, and its bytes are counted as
 *   Write-ist's, since they may land yet.
 * - **One at a time.** Saves, a move of the project's folder (`relocate`) and a
 *   move of the file (`rename`) stand in one line.
 *
 * `autosaved` puts the save pill, autosave's pause (`autosave.ts`) and leaving
 * over it, with the words each file uses for its trouble.
 */
import { autosave, windowClock, type Clock } from "./autosave.ts";
import { MANUSCRIPT_FILE, type Project } from "./bundle.ts";
import { join, type Filesystem } from "./filesystem.ts";

/**
 * How long a save waits for the disk before it stops waiting (#64).
 *
 * A write crosses from the webview into the operating system, and an answer
 * that never comes back is a promise that never settles. Everything waiting
 * behind it would wait for ever: every later save, and closing the project,
 * which saves first (ADR-0028). So a save that has not landed by now is a save
 * that failed, and is said as one.
 *
 * Long enough that no disk this runs on takes it for a manuscript — a save is
 * a couple of hundred kilobytes and takes milliseconds — and short enough that
 * a writer closing Write-ist is not left waiting on a disk that is not there.
 */
export const DISK_LIMIT = 10_000;

export interface SaveOutcome {
  /**
   * Whether the file on disk was replaced.
   *
   * False when there was nothing to save, **and** when what the writer has
   * encodes to the bytes already there — typing a letter and deleting it again
   * is not a change to their work, so it is not a change to their file
   * (ADR-0020 point 2).
   */
  readonly written: boolean;
}

/** What one kind of file is: all a save needs to know of what it holds. */
export interface SavedFile {
  /**
   * Whether no file there is a blank page (a project that has never had a
   * plan) rather than trouble. When it is not, a file that is not there is a
   * read that fails, and nothing is written.
   */
  readonly mayBeAbsent: boolean;
  /** The writer's work as the file's bytes, asked for at a save with something to write. */
  readonly encode: () => Uint8Array;
  /**
   * Whether the work is a blank page, which is no file: where there is none,
   * nothing is written. Asked at every save with something to write, just
   * before `encode`, so the two may share one look at the work.
   */
  readonly blank?: () => boolean;
  /**
   * Something else changed the file and the writer had typed nothing: this is
   * it now (`undefined`: the file was deleted). Answer `false` if it cannot be
   * loaded: the writer's version then stands, and the one found is kept beside
   * it, as if they had typed. Throwing stops the save with nothing written.
   */
  readonly load: (found: Uint8Array | undefined) => boolean;
  /** Both were kept, and the writer's version is saved: the other is at this path. */
  readonly keptBoth?: (path: string) => void;
}

export interface SafeSavePorts {
  readonly filesystem: Filesystem;
  /** The project as it was opened; `relocate` is how it changes after that. */
  readonly project: Project;
  /** The file's path in the project's folder: `manuscript.fountain`, `notes/Ideas.md`. */
  readonly file: string;
  /** The bytes the file was opened from; `undefined` when there was no file. */
  readonly read: Uint8Array | undefined;
  /** For the dated copy's name. The system clock unless a test is it. */
  readonly now?: () => Date;
  /** What `DISK_LIMIT` is counted on. The window's clock unless a test is it. */
  readonly clock?: Clock;
}

/** A file open for saving. */
export interface SafeSave {
  /** The project as it is now: `relocate` replaces it. */
  readonly project: Project;
  /** The file's path in the project's folder, as it is now: `rename` changes it. */
  readonly file: () => string;
  /** The writer changed their work. */
  readonly changed: () => void;
  /** Whether anything has changed since the last save. */
  readonly unsaved: () => boolean;
  /** The one save. Rejects when the disk did, with the work still unsaved. */
  readonly save: () => Promise<SaveOutcome>;
  /** Resolves when the save or move under way, if any, has landed or failed. Starts none. */
  readonly settled: () => Promise<void>;
  /**
   * Move the project's folder **between saves**, and go on saving where it went.
   * A save asked for meanwhile waits and then writes to the new place, so
   * nothing is written to a folder that has gone. A move that fails leaves the
   * file where it was.
   */
  readonly relocate: (move: () => Promise<Project>) => Promise<Project>;
  /**
   * Move the file to another path between saves — never during one — and go on
   * saving there. `move` does the move and answers the new path; if it fails,
   * the file and the session are as they were.
   */
  readonly rename: (move: (from: string) => Promise<string>) => Promise<string>;
  /**
   * Stop saving, for good: the file is about to be deleted. The work counts as
   * saved, and a save asked for after this writes nothing. Only for a file whose
   * work is on disk (`unsaved()` false) or is being thrown away on the writer's word.
   */
  readonly discard: () => void;
}

/** Open a file for saving: one that has been read, or found not there. */
export function safeSave(ports: SafeSavePorts, kind: SavedFile): SafeSave {
  const { filesystem } = ports;
  const clock = ports.clock ?? windowClock;
  const now = ports.now ?? (() => new Date());
  let project = ports.project;
  let file = ports.file;
  /**
   * Every version the file may hold **because of Write-ist** — what it last
   * read, what it last wrote. Anything else on disk was put there by something
   * else. `undefined` is *no file*, which is Write-ist's too until it writes one.
   *
   * One entry, except after a write that failed: that write may still have
   * landed, or may yet land, so its bytes are Write-ist's too and finding them
   * is not a change made elsewhere.
   */
  let ours: (Uint8Array | undefined)[] = [ports.read];
  /**
   * Whether a write was given up on, so the disk may yet change under a save
   * that found it holding the right bytes. Such a save writes anyway.
   */
  let unsettled = false;
  /** The writer typed since the last save. */
  let dirty = false;
  let discarded = false;
  /** A copy kept beside the file that the writer has not been told of. */
  let untold: string | undefined;
  /**
   * Saves run one at a time. Autosave fires on a pause and on losing focus, and
   * a writer who stops typing and immediately switches away asks for both
   * within a few milliseconds. Each waits at most `DISK_LIMIT`, so one that
   * never lands cannot hold up the next.
   */
  let running: Promise<unknown> = Promise.resolve();

  const same = (one: Uint8Array | undefined, other: Uint8Array | undefined): boolean =>
    one === undefined || other === undefined ? one === other : identical(one, other);

  const write = async (): Promise<SaveOutcome> => {
    // Asked here rather than once: a rename moves the folder, or the file, between saves.
    const path = join(project.path, file);
    const slash = file.lastIndexOf("/");
    const folder = slash < 0 ? project.path : join(project.path, file.slice(0, slash));
    const name = file.slice(slash + 1);
    // A file that must be there is simply read: if it is not, the read rejects.
    const there = kind.mayBeAbsent ? await withinLimit(filesystem.exists(path), clock) : true;
    const found = there ? await withinLimit(filesystem.readFile(path), clock) : undefined;

    if (!ours.some((bytes) => same(bytes, found))) {
      if (!dirty) {
        // Nothing typed, so nothing is lost by loading it, and nothing is
        // written: loading is not a change.
        if (kind.load(found)) {
          ours = [found];
          return { written: false };
        }
        // It could not be loaded, so the writer's version stands, and the one
        // found is kept beside it, exactly as if they had typed.
        dirty = true;
      }
      // Typed as well. The other version goes beside the file first, exactly as
      // found; if that fails, this rejects with the file still holding it. A
      // file deleted elsewhere has nothing to keep.
      if (found !== undefined) {
        // Within the limit like every other question a save asks of the disk.
        const entries = await withinLimit(filesystem.readDirectory(folder), clock);
        const copy = join(folder, copyNameFor(now(), new Set(entries.map((entry) => entry.name)), name));
        await withinLimit(filesystem.writeFile(copy, found), clock);
        // Told once the writer's version is saved too, and not before.
        untold = copy;
      }
      // It is kept, so it is safe to replace — and a retry after the file's own
      // write fails must not keep it a second time.
      ours.push(found);
    }

    if (!dirty) return told({ written: false });
    // Nothing written and nothing to write: an empty page is not a file.
    const blank = kind.blank?.() === true;
    if (found === undefined && blank) {
      dirty = false;
      return told({ written: false });
    }
    const bytes = kind.encode();
    // Cleared before the write, so a keystroke that arrives *during* it is
    // still unsaved afterwards rather than being lost to a flag cleared too late.
    dirty = false;
    if (!unsettled && found !== undefined && identical(bytes, found)) return told({ written: false });

    try {
      if (!there && slash >= 0) await withinLimit(filesystem.createDirectory(folder), clock);
      // Atomic: a save interrupted before the rename leaves the previous file intact.
      await withinLimit(filesystem.writeFile(path, bytes), clock);
    } catch (error) {
      // **The writer's work is still only in memory, so it is still unsaved.**
      // A failed write authorising silence is ADR-0008 rule 3 wearing the
      // other face. And the disk is no longer known: these bytes may land yet,
      // so the next save writes whatever it has rather than trusting a comparison.
      dirty = true;
      ours.push(bytes);
      unsettled = true;
      throw error;
    }
    ours = [bytes];
    unsettled = false;
    return told({ written: true });
  };

  /**
   * The writer's version is on disk, so a copy kept beside it can be said.
   * Held across a failed write, because the retry finds the other version
   * already kept and would otherwise never mention it.
   */
  const told = (outcome: SaveOutcome): SaveOutcome => {
    if (untold !== undefined) {
      kind.keptBoth?.(untold);
      untold = undefined;
    }
    return outcome;
  };

  /** `act` in the line, after whatever is in it, landed or failed. */
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const done = running.then(act, act);
    running = done.catch(() => {});
    return done;
  };

  return {
    get project() {
      return project;
    },
    file: () => file,
    changed: () => {
      dirty = true;
    },
    unsaved: () => dirty,
    // Refused once discarded; a save already in the line goes on, as it was asked before.
    save: () => (discarded ? Promise.resolve({ written: false }) : inTurn(write)),
    settled: () => running.then(() => {}),
    // Within the limit like a save, so a disk that never answers cannot hold up
    // every save behind it, or closing. If the move lands after that, the saves
    // still follow it.
    relocate: (move) => inTurn(() => withinLimit(move().then((moved) => (project = moved)), clock)),
    rename: (move) => inTurn(() => withinLimit(move(file).then((moved) => (file = moved)), clock)),
    discard: () => {
      discarded = true;
      dirty = false;
    },
  };
}

/** What a file's trouble is called, in the writer's words. */
export interface SaveWords {
  /** A save that failed: the work is only on screen. Ends with the error's own words. */
  readonly failed: (error: unknown) => string;
  /** A save with nothing typed that could not read the disk to compare: nothing was at risk. */
  readonly unchecked: (error: unknown) => string;
  /** Said after `failed` when the last save, on leaving, failed. */
  readonly staysOpen: string;
}

export interface AutosavedPorts {
  /** Trouble the writer must see. */
  readonly report: (trouble: string) => void;
  /** The save pill's three states. */
  readonly setSaved: (state: "saved" | "unsaved" | "saving") => void;
  readonly words: SaveWords;
  /** Autosave's clock; a test drives it. */
  readonly clock?: Clock;
}

/** A file saved by itself: after a pause, when asked, and once more on leaving. */
export interface Autosaved {
  /** The writer changed their work: it is unsaved, and saves after the pause. */
  readonly changed: () => void;
  /** Save now. Never rejects: trouble is reported, and the work stays unsaved. */
  readonly save: () => Promise<void>;
  /**
   * The last save, on leaving. Answers whether it landed; if not, the writer
   * has been told, and whatever holds the words must stay up.
   */
  readonly leave: () => Promise<boolean>;
  /** Stop saving, for good (`SafeSave.discard`), without a word to the pill. */
  readonly discard: () => void;
}

/**
 * Autosave and the save pill over a safe save (ADR-0028: autosave and an
 * explicit save are one save). Autosave is the thing the writer is not
 * watching, so a failure it swallowed would be a failure nobody ever learned
 * about (ADR-0008 rule 4): it is said, and the next save tries again — **except
 * on the way out**, where there is no next save, and `leave` says something
 * truer instead. Two panels for one failure would be the application talking
 * over itself.
 */
export function autosaved(
  file: Pick<SafeSave, "changed" | "unsaved" | "save"> & Partial<Pick<SafeSave, "discard">>,
  ports: AutosavedPorts,
): Autosaved {
  let discarded = false;
  let leaving = false;
  let unfinished: unknown;

  // Whether the work is on disk, for the save pill. A save that lands with
  // more typed since (the flag is cleared before the write, so a keystroke
  // during it stays unsaved) leaves the pill unsaved rather than green.
  const saveAndShow = async (): Promise<void> => {
    if (discarded) return;
    ports.setSaved("saving");
    try {
      await file.save();
    } finally {
      ports.setSaved(file.unsaved() ? "unsaved" : "saved");
    }
  };

  const saving = autosave({
    save: saveAndShow,
    trouble: (error) => {
      if (leaving) {
        unfinished = error;
        return;
      }
      // A save with nothing typed still reads the disk to compare it (#42),
      // and a read that failed then put nothing at risk — so it says so,
      // rather than that words are only on screen.
      ports.report(file.unsaved() ? `${ports.words.failed(error)} It will try again.` : ports.words.unchecked(error));
    },
    ...(ports.clock === undefined ? {} : { clock: ports.clock }),
  });

  return {
    changed: () => {
      file.changed();
      ports.setSaved("unsaved");
      saving.typed();
    },
    save: () => saving.now(),
    leave: async () => {
      unfinished = undefined;
      leaving = true;
      await saving.now();
      leaving = false;
      // **The one save with nothing after it.** There is no later autosave to
      // try again, because what holds the words is about to go — so it does not go.
      if (unfinished !== undefined) {
        ports.report(`${ports.words.failed(unfinished)} ${ports.words.staysOpen}`);
        return false;
      }
      return true;
    },
    discard: () => {
      discarded = true;
      file.discard?.();
    },
  };
}

/**
 * The name the version found on disk is kept under, when the writer had typed
 * too (ADR-0028: *"saved beside it as a dated copy"*).
 *
 * Said in words, so a writer looking in the folder knows what it is without
 * being told, and dated year first in their own time, so a folder of them
 * sorts by when they happened. No colons: the bundle may be copied to Windows,
 * which refuses them. Names are compared without case, as `folderNameFor`
 * compares them, and for the same reason.
 *
 * Named for the file it is a copy of, the manuscript's by default: `manuscript.fountain` is kept as
 * `manuscript changed elsewhere ….fountain`, `notes/Ideas.md` beside itself as
 * `Ideas changed elsewhere ….md`.
 */
export function copyNameFor(moment: Date, taken: ReadonlySet<string>, file: string = MANUSCRIPT_FILE): string {
  const two = (value: number): string => String(value).padStart(2, "0");
  const date = `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
  const time = `${two(moment.getHours())}.${two(moment.getMinutes())}.${two(moment.getSeconds())}`;
  const dot = file.lastIndexOf(".");
  const stem = file.slice(0, dot);
  const extension = file.slice(dot);
  const base = `${stem} changed elsewhere ${date} ${time}`;

  const lowercased = new Set([...taken].map((name) => name.toLowerCase()));
  for (let suffix = 1; ; suffix++) {
    const candidate = `${base}${suffix === 1 ? "" : ` ${suffix}`}${extension}`;
    if (!lowercased.has(candidate.toLowerCase())) return candidate;
  }
}

/** The disk's answer, or a failure in the writer's words once `DISK_LIMIT` has passed. */
export function withinLimit<T>(write: Promise<T>, clock: Clock): Promise<T> {
  return new Promise((resolve, reject) => {
    const limit = clock.wait(
      () => reject(new Error(`Your disk did not answer within ${DISK_LIMIT / 1000} seconds.`)),
      DISK_LIMIT,
    );
    write.then(
      (value) => {
        clock.cancel(limit);
        resolve(value);
      },
      (error: unknown) => {
        clock.cancel(limit);
        reject(error);
      },
    );
  });
}

/**
 * Whether two files hold the same bytes.
 *
 * A plain loop, because every save makes this comparison at least once (#42):
 * `every` took 3.9 ms over the acceptance corpus, and this takes 0.3.
 */
export function identical(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}
