/**
 * A workspace's files, and only those: what `toolbox.files` is (ADR-0045).
 *
 * A workspace declares in its manifest which files and folders in a project
 * hold its work (`files`; a name ending in `/` is a folder, and everything
 * directly in it — ADR-0025: `plan.md` is Plan's, the `notes/` folder Notes').
 * This hands it the disk **for those and nothing else**: every path is
 * relative to the project's folder, and one that is not declared is refused
 * before the disk is asked anything. So a workspace never reaches the
 * manuscript, the marker, another workspace's work, or anything outside the
 * project.
 *
 * Nothing here is new machinery. Each call is a promise the project layer
 * already keeps, narrowed:
 *
 * - **Reading** is `readWorkspaceFile`: absent is no text, unreadable rejects,
 *   so nothing is ever opened for writing over a file it could not read
 *   (ADR-0008 rule 3, ADR-0016).
 * - **Saving** is the workspace-file session (`workspace-file.ts`): the safe
 *   save (temp, flush, rename), autosave at ADR-0028's moments, outside changes
 *   handled quietly (ADR-0031), and the save pill told how the work stands. A
 *   last save that fails answers `false`, so the work stays on screen.
 * - **Making** a file writes it only where nothing is.
 * - **Moving** (a rename) is `Filesystem.moveFile`: never over another file.
 * - **Deleting** is `Filesystem.removeWorkspaceFile`: one real file directly
 *   inside a declared folder, for good. The workspace asks the writer first,
 *   with the toolbox's confirm (`toolbox.dialogs.confirm`), in its own words.
 *
 * The project is asked for each time (`project()`), because a rename moves its
 * folder while the workspace stays up; an open file follows the move itself
 * (`relocate`).
 */
import type { Clock } from "./autosave.ts";
import type { Project } from "./bundle.ts";
import { basename, join, relativeIn, samePath, type Filesystem } from "./filesystem.ts";
import {
  readWorkspaceFile,
  workspaceFileSession,
  type FileSaveState,
  type WorkspaceFileRead,
  type WorkspaceFileSession,
} from "./workspace-file.ts";

export interface WorkspaceFilesPorts {
  readonly filesystem: Filesystem;
  /** The project as it is now. */
  readonly project: () => Project;
  /** The manifest's `files`: what this workspace may touch. */
  readonly declared: readonly string[];
  /** Trouble an open file's saving runs into, in words for the writer. */
  readonly report?: (trouble: string) => void;
  /** The save pill, for an open file that is not told otherwise. */
  readonly setSaved?: (state: FileSaveState) => void;
  readonly whenSwitchedAway?: (act: () => void) => () => void;
  readonly whenSwitchedBack?: (act: () => void) => () => void;
  readonly clock?: Clock;
  readonly now?: () => Date;
}

/** What a workspace hands an open file: its work as text, and how to take the text back. */
export interface FileWork {
  /** What the file holds, in the writer's words for failures: "your notes". */
  readonly noun: string;
  /** The work as the file's text, asked for at each save. */
  readonly text: () => string;
  /**
   * Something else changed the file and nothing was typed: this is it now.
   * Answer `false` if it cannot be loaded; the writer's version then stands.
   */
  readonly reload: (text: string) => boolean | void;
  /** Where this file's save state goes, if not straight to the save pill. */
  readonly setSaved?: (state: FileSaveState) => void;
}

/** An open file: the workspace-file session, and a rename that waits its turn with the saves. */
export interface OpenFile extends WorkspaceFileSession {
  /** Move the file to `to` (declared, nothing there) between saves, and go on saving there. */
  readonly moveTo: (to: string) => Promise<string>;
}

/** One entry directly inside a declared folder. */
export interface FolderEntry {
  readonly name: string;
  readonly isFolder: boolean;
}

export interface WorkspaceFiles {
  /** The manifest's `files`, as declared. */
  readonly declared: readonly string[];
  /** Whether a path is one this workspace may touch: a declared file, or directly inside a declared folder. */
  readonly allows: (path: string) => boolean;
  readonly exists: (path: string) => Promise<boolean>;
  /** Read a file: absent is no text; one that will not read rejects. */
  readonly read: (path: string) => Promise<WorkspaceFileRead>;
  /** Open a file that was read for writing: safe saves, autosave, the save pill. */
  readonly open: (path: string, work: FileWork, read: WorkspaceFileRead) => OpenFile;
  /** What is directly inside a declared folder. An absent folder is empty. */
  readonly list: (folder: string) => Promise<readonly FolderEntry[]>;
  /** Make a declared folder, if it is not there. */
  readonly makeFolder: (folder: string) => Promise<void>;
  /** Make a file holding `text` (empty by default). Rejects, writing nothing, if anything is there. */
  readonly create: (path: string, text?: string) => Promise<void>;
  /** Move a file to a path where nothing is. Never over another file. */
  readonly move: (from: string, to: string) => Promise<void>;
  /** Delete a file directly inside a declared folder, for good. Ask the writer first. */
  readonly remove: (path: string) => Promise<void>;
  /**
   * **The disk, scoped to these files** — the `Filesystem` port, with absolute
   * paths, for code that was written against it (the Editor's manuscript
   * session, its drafts and goals: ADR-0046). Every path must be one this
   * workspace declared, in the project; anything else is refused before the
   * disk is asked, and the project's folder lists only what is declared.
   * Nothing it offers moves or removes a folder. `here` is where the project
   * is now as the caller sees it — a save queued behind a rename goes to the
   * new folder before the shell has heard — and is used only while it is the
   * same project. Added 2026-12-01.
   */
  readonly disk: (here?: () => Project | undefined) => Filesystem;
}

/** Thrown for a path the workspace did not declare; nothing was touched. */
export class NotDeclared extends Error {}

/** A relative path, one or two plain segments: no `..`, no `.`, nothing hidden, no backslash. */
const PLAIN_SEGMENT = /^(?!\.)[^/\\]+$/;

/**
 * The declared folders (without their `/`), files, and file patterns: a
 * declared name with a `*` in it stands for any name with something in its
 * place, no `/` — the Editor's open drafts are `manuscript *.fountain`.
 */
function declarations(declared: readonly string[]): { folders: Set<string>; files: Set<string>; patterns: RegExp[] } {
  const folders = new Set<string>();
  const files = new Set<string>();
  const patterns: RegExp[] = [];
  for (const entry of declared) {
    if (entry.endsWith("/")) folders.add(entry.slice(0, -1));
    else if (entry.includes("*")) patterns.push(new RegExp(`^${entry.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^/]+")}$`));
    else files.add(entry);
  }
  return { folders, files, patterns };
}

/** The declared folder `path` is directly inside, or `undefined`. */
function folderOf(path: string, folders: ReadonlySet<string>): string | undefined {
  const segments = path.split("/");
  if (segments.length !== 2 || !segments.every((segment) => PLAIN_SEGMENT.test(segment))) return undefined;
  return folders.has(segments[0]!) ? segments[0] : undefined;
}

export function workspaceFiles(ports: WorkspaceFilesPorts): WorkspaceFiles {
  const { folders, files, patterns } = declarations(ports.declared);
  const quiet = (): (() => void) => () => {};

  const isDeclaredFile = (path: string): boolean => files.has(path) || patterns.some((pattern) => pattern.test(path));
  const allows = (path: string): boolean =>
    (isDeclaredFile(path) && path.split("/").every((segment) => PLAIN_SEGMENT.test(segment))) || folderOf(path, folders) !== undefined;
  const check = (path: string): string => {
    if (!allows(path)) throw new NotDeclared(`${path} is not one of this workspace's files, so it has been left alone.`);
    return path;
  };
  const checkFolder = (folder: string): string => {
    if (!folders.has(folder) || !PLAIN_SEGMENT.test(folder)) {
      throw new NotDeclared(`${folder} is not one of this workspace's folders, so it has been left alone.`);
    }
    return folder;
  };
  const at = (path: string): string => join(ports.project().path, path);

  const makeFolder = async (folder: string): Promise<void> => {
    await ports.filesystem.createDirectory(at(checkFolder(folder)));
  };

  return {
    declared: ports.declared,
    allows,
    exists: async (path) => ports.filesystem.exists(at(check(path))),
    read: async (path) => readWorkspaceFile(ports.filesystem, ports.project(), check(path)),
    open: (path, work, read) => {
      const session = workspaceFileSession(
        {
          filesystem: ports.filesystem,
          project: ports.project(),
          file: check(path),
          noun: work.noun,
          text: work.text,
          reload: work.reload,
          report: ports.report ?? (() => {}),
          setSaved: work.setSaved ?? ports.setSaved ?? (() => {}),
          whenSwitchedAway: ports.whenSwitchedAway ?? quiet,
          whenSwitchedBack: ports.whenSwitchedBack ?? quiet,
          ...(ports.clock === undefined ? {} : { clock: ports.clock }),
          ...(ports.now === undefined ? {} : { now: ports.now }),
        },
        read,
      );
      return {
        // The session's own project, which follows a rename of the folder.
        get project() {
          return session.project;
        },
        changed: session.changed,
        unsaved: session.unsaved,
        save: session.save,
        leave: session.leave,
        settled: session.settled,
        relocate: session.relocate,
        file: session.file,
        rename: session.rename,
        discard: session.discard,
        moveTo: (to) =>
          session.rename(async (from) => {
            check(to);
            if (from === to) return to;
            // Asked here, in the session's turn: a rename of the project may have moved the folder.
            const folder = session.project.path;
            await ports.filesystem.moveFile(join(folder, from), join(folder, to));
            return to;
          }),
      };
    },
    list: async (folder) => {
      const entries = await ports.filesystem.readDirectory(at(checkFolder(folder)));
      return entries.map((entry) => ({ name: entry.name, isFolder: entry.isDirectory }));
    },
    makeFolder,
    create: async (path, text = "") => {
      check(path);
      const folder = folderOf(path, folders);
      if (folder !== undefined) await makeFolder(folder);
      // Asked again just before: a file made elsewhere a moment ago is never written over.
      if (await ports.filesystem.exists(at(path))) throw new Error(`${path} appeared just now, so it has been left as it is.`);
      await ports.filesystem.writeFile(at(path), new TextEncoder().encode(text));
    },
    move: async (from, to) => {
      check(from);
      check(to);
      if (from === to) return;
      await ports.filesystem.moveFile(at(from), at(to));
    },
    remove: async (path) => {
      const folder = folderOf(check(path), folders);
      if (folder === undefined) throw new NotDeclared(`${path} is not inside one of this workspace's folders, so it has been left alone.`);
      await ports.filesystem.removeWorkspaceFile(at(path), folder);
    },
    disk: (here) => scopedDisk(ports.filesystem, () => roots(ports.project(), here?.()), { allows, isFolder: (name) => folders.has(name) && PLAIN_SEGMENT.test(name), isDeclaredFile }),
  };
}

/** The project's folder as the shell has it, and as the caller has it if that differs and is the same project. */
function roots(shell: Project, here: Project | undefined): readonly string[] {
  return here === undefined || here.marker.projectId !== shell.marker.projectId || samePath(here.path, shell.path)
    ? [shell.path]
    : [here.path, shell.path];
}

/** What a path is, against the declaration: a declared file or folder, the project's folder itself, or neither. */
interface Scope {
  readonly allows: (relative: string) => boolean;
  readonly isFolder: (relative: string) => boolean;
  readonly isDeclaredFile: (relative: string) => boolean;
}

/** The `Filesystem` port, held to a workspace's declared files (`WorkspaceFiles.disk`). */
function scopedDisk(filesystem: Filesystem, rootsNow: () => readonly string[], scope: Scope): Filesystem {
  /** The path inside the project, or `undefined` when it is not in it; `""` is the folder itself. */
  const inside = (path: string): string | undefined => {
    for (const root of rootsNow()) {
      // As a path, so the `\` of a Windows path counts as a separator.
      const relative = relativeIn(root, path);
      if (relative !== undefined) return relative;
    }
    return undefined;
  };
  const refuse = (path: string): never => {
    throw new NotDeclared(`${path} is not one of this workspace's files, so it has been left alone.`);
  };
  const file = (path: string): string => {
    const relative = inside(path);
    return relative !== undefined && scope.allows(relative) ? path : refuse(path);
  };
  const folder = (path: string): string => {
    const relative = inside(path);
    return relative !== undefined && relative !== "" && scope.isFolder(relative) ? path : refuse(path);
  };
  const never = async (path: string): Promise<never> => refuse(path);
  return {
    readDirectory: async (path) => {
      const relative = inside(path);
      // The project's folder lists only what is declared; a declared folder, all of it.
      if (relative === "") {
        const entries = await filesystem.readDirectory(path);
        return entries.filter((entry) => (entry.isDirectory ? scope.isFolder(entry.name) : scope.isDeclaredFile(entry.name)));
      }
      return filesystem.readDirectory(folder(path));
    },
    readFile: async (path) => filesystem.readFile(file(path)),
    writeFile: async (path, bytes) => filesystem.writeFile(file(path), bytes),
    createDirectory: async (path) => filesystem.createDirectory(folder(path)),
    exists: async (path) => filesystem.exists(file(path)),
    // Only against a declared file: whether a place chosen outside the workspace is
    // one of its own (an export, on a disk that ignores case). Reads nothing.
    sameFile: async (a, b) => filesystem.sameFile(a, file(b)),
    modifiedAt: async (path) => filesystem.modifiedAt(file(path)),
    appendFile: async (path, bytes) => filesystem.appendFile(file(path), bytes),
    moveFile: async (from, to) => filesystem.moveFile(file(from), file(to)),
    removeWorkspaceFile: async (path, name) => {
      file(path);
      if (!scope.isFolder(name) || inside(path) !== `${name}/${basename(path)}`) refuse(path);
      return filesystem.removeWorkspaceFile(path, name);
    },
    moveFolder: never,
    removeEmptyFolder: never,
    exileFromGraveyard: never,
  };
}

/**
 * The `Filesystem` port for an export, which writes outside the project: it
 * writes only through `write` — the toolbox's `writeChosen`, to the place the
 * writer has just chosen — and does nothing else at all, but answer
 * `sameFile` through `sameFile` when one is given: the workspace's own disk
 * (`WorkspaceFiles.disk`), which answers only of its declared files, so an
 * export can tell that the chosen place is one of them under another
 * spelling (`asTheProjectSpellsIt`). Without one, that question is refused too.
 */
export function chosenPlaceDisk(
  write: (path: string, bytes: Uint8Array) => Promise<void>,
  sameFile?: (a: string, b: string) => Promise<boolean>,
): Filesystem {
  const never = async (path: string): Promise<never> => {
    throw new NotDeclared(`An export writes only where it was asked to, so ${path} has been left alone.`);
  };
  return {
    readDirectory: never,
    readFile: never,
    writeFile: write,
    createDirectory: never,
    exists: never,
    sameFile: sameFile ?? never,
    modifiedAt: never,
    appendFile: never,
    moveFile: never,
    removeWorkspaceFile: never,
    moveFolder: never,
    removeEmptyFolder: never,
    exileFromGraveyard: never,
  };
}
