/**
 * The disk, as the project layer is allowed to see it.
 *
 * Everything above this file — importing, listing, the marker — is ordinary
 * TypeScript with no filesystem in it. That is deliberate and it is the whole
 * reason this interface exists: the application reaches the disk through
 * Tauri's filesystem plugin, and the tests reach it through `node:fs`, and
 * both are running the same code. Slice 1's testing decision is *"the disk,
 * with real files in a temporary folder"* — real files, not a fake, so this
 * port exists to let a temporary folder stand in for `~/Documents/write-ist/`
 * rather than to let the disk be mocked away.
 *
 * It stays narrow on purpose. Every question the project layer asks of the
 * disk is one of these, and the port stays cheap to implement twice.
 */

/** One entry directly inside a directory. */
export interface DirectoryEntry {
  readonly name: string;
  readonly isDirectory: boolean;
}

export interface Filesystem {
  /**
   * The entries directly inside a directory.
   *
   * **An absent directory reads as empty.** A writer who has never imported
   * anything has no `~/Documents/write-ist/` yet, and that is a first run
   * rather than an error (ADR-0016: *absent and unparseable are different*).
   */
  readDirectory(path: string): Promise<readonly DirectoryEntry[]>;

  /**
   * A file's bytes, exactly as they sit on disk.
   *
   * **Rejects when the file is absent or cannot be read.** It never resolves
   * to empty bytes: ADR-0008 rule 3 exists because v1 initialised empty state
   * from a failed read and the next save wrote it over the good file. A read
   * that could not happen has to be distinguishable from a file that is empty.
   */
  readFile(path: string): Promise<Uint8Array>;

  /**
   * Write bytes to a file, **landing whole or not at all** — temp, flush,
   * rename (ADR-0008 rule 5).
   *
   * The atomicity is the implementation's to provide, because only it knows
   * what its platform offers. Nothing above this line may assume a partially
   * written file is possible.
   *
   * **A write its caller gave up on never lands over a later one.** The save
   * routine stops waiting for a disk that has not answered (#64), and stopping
   * waiting does not stop the write. If it lands at all, it lands before the
   * next write or not at all, so older words never replace newer ones.
   */
  writeFile(path: string, bytes: Uint8Array): Promise<void>;

  /** Create a directory and any missing parents. Succeeds if it already exists. */
  createDirectory(path: string): Promise<void>;

  /**
   * Whether a path exists on disk.
   *
   * Needed above the bundle (ADR-0016 / ADR-0017): *absent* and *unreadable*
   * are different answers. Absent means first run; unreadable means refuse to
   * write. `readFile` rejects for both, so this is how a caller tells them apart.
   */
  exists(path: string): Promise<boolean>;

  /**
   * Whether two paths are one file on disk now, however each is spelled.
   *
   * A path's spelling cannot say this on macOS: APFS ignores case unless it
   * was formatted case-sensitive, so `Manuscript.fountain` there may be the
   * manuscript or another file, by disk. The disk is asked (device and inode).
   * Where the platform cannot say, the spellings decide (`samePath`).
   * **Never rejects:** a path that is absent or cannot be read is no file, and
   * the same as nothing.
   */
  sameFile(a: string, b: string): Promise<boolean>;

  /**
   * When a file was last written, or `undefined` when that cannot be said.
   *
   * **Never rejects.** It orders the projects list (most recently edited
   * first), and a file that is absent or whose time will not read is a
   * project listed lower down, never a project left off the list.
   */
  modifiedAt(path: string): Promise<Date | undefined>;

  /**
   * Append bytes to a file without rewriting what is already there.
   *
   * Creates the file when it is absent. The ledger (ADR-0017) is append-only
   * so a crash can damage at most the last line; a full rewrite would put every
   * earlier day at risk again.
   */
  appendFile(path: string, bytes: Uint8Array): Promise<void>;

  /**
   * Move a folder, whole, to a path where nothing is — **one atomic rename,
   * never a copy and never a delete**.
   *
   * Rejects, leaving both paths exactly as they were, when anything at all is
   * already at `to` (an empty folder too: nothing is ever replaced), when `from`
   * is not a folder, when `to` is inside `from`, and when the two are on
   * different disks — a move across disks would have to copy and then delete,
   * and this refuses rather than do that. Renaming and deleting a project are
   * both this (`rename.ts`, `delete.ts`).
   */
  moveFolder(from: string, to: string): Promise<void>;

  /**
   * Remove a folder **only if nothing is in it**. Rejects, leaving it as it
   * was, when anything is, and when it is not a folder.
   */
  removeEmptyFolder(path: string): Promise<void>;

  /**
   * Move a file to a path where nothing is: renaming a workspace's file (a
   * note), or bringing an old `notes.md` into the `notes` folder. **Never replaces anything**: rejects,
   * leaving both paths as they were, when anything at all is at `to`, and when
   * `from` is not a file. In the application the file is linked under its new
   * name before the old name goes, so the words are never under no name, and
   * nothing outside `~/Documents/write-ist/` is moved (`move_file_within`,
   * `src-tauri/src/folders.rs`).
   */
  moveFile(from: string, to: string): Promise<void>;

  /**
   * Delete one file, for good, directly inside the project's folder called
   * `folder` — a folder a workspace declared in its manifest (`files`,
   * ADR-0045). The writer chose Delete on it and confirmed. Only a real file,
   * not hidden, directly inside a real folder of exactly that name, directly
   * inside a project; rejects, touching nothing, for anything else
   * (`remove_file_within`, `src-tauri/src/folders.rs`). Never replaces
   * anything, and reaches nothing outside that one folder.
   */
  removeWorkspaceFile(path: string, folder: string): Promise<void>;

  /**
   * Erase one project in the Graveyard, for good: **Exile**, the one erase
   * anywhere in Write-ist (ADR-0044, `exile.ts`).
   *
   * Only a real folder directly inside a folder named `Graveyard`, whose own
   * `project.md` is a real file holding `projectId` when it is read, a moment
   * before the erase. Rejects, touching nothing, for anything else: a link, a
   * file, a relative path or one with `..` in it, the Graveyard itself, a
   * folder deeper in it or outside it, a hidden folder, a missing marker, or
   * another project id. In the application the command also refuses anything
   * outside `~/Documents/write-ist/Graveyard/` (`exile_within`,
   * `src-tauri/src/folders.rs`).
   */
  exileFromGraveyard(path: string, projectId: string): Promise<void>;
}

/**
 * Whether a path is spelled the Windows way: a drive (`C:\`, `C:/`) or a share
 * (`\\server\share`). Decided by the path, not the machine, so the Windows
 * rules are tested on Linux too, and a Linux path is never read as one.
 */
function isWindowsPath(path: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");
}

/** The separators of a path: `/` and `\` on Windows, where both are, and `/` only elsewhere. */
function separatorsOf(path: string): RegExp {
  return isWindowsPath(path) ? /[\\/]+/ : /\/+/;
}

/**
 * Join path segments with the separator the first one uses.
 *
 * `/` on Linux and macOS (ADR-0001). On Windows the projects folder comes from
 * Tauri and the file dialogs spelled with `\`, so a path built from it uses `\`
 * throughout, the `/` inside a segment (`notes/scene.md`) included — otherwise a
 * path built here and one handed back by a dialog would be the same file with
 * two spellings. Empty segments are dropped so that joining onto a root, or
 * onto a path that already ends in a separator, does not produce a doubled
 * separator.
 */
export function join(...segments: readonly string[]): string {
  const windows = isWindowsPath(segments[0] ?? "");
  const separator = windows ? "\\" : "/";
  const separators = windows ? /[\\/]+/ : /\/+/;
  // The path keeps what it starts with: `/` on Linux and macOS, `\\` for a share.
  const first = segments[0] ?? "";
  const lead = first.match(windows ? /^\\\\/ : /^\//)?.[0] ?? "";
  const parts = segments
    .flatMap((segment, index) => (index === 0 ? segment.slice(lead.length) : segment).split(separators))
    .filter((part) => part !== "");
  return lead + parts.join(separator);
}

/** The last segment of a path — the file or folder's own name. */
export function basename(path: string): string {
  const segments = path.split(separatorsOf(path)).filter((segment) => segment !== "");
  return segments[segments.length - 1] ?? "";
}

/**
 * A path in one spelling, for comparing: `\` throughout and no case on
 * Windows, where `C:/A/b` and `c:\a\B` are one file; on Linux and macOS
 * exactly as written, less doubled and trailing slashes. (macOS ignores case
 * by default too, but not always, so case counts there.)
 */
function canonical(path: string): string {
  if (!isWindowsPath(path)) return path.replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
  return path.replace(/[\\/]+/g, "\\").replace(/^\\/, "\\\\").replace(/\\$/, "").toLowerCase();
}

/** Whether names under this path are compared without case: on Windows. */
export function ignoresCase(path: string): boolean {
  return isWindowsPath(path);
}

/** Whether two paths name the same file, however each is spelled (see `canonical`). */
export function samePath(a: string, b: string): boolean {
  return canonical(a) === canonical(b);
}

/**
 * Where `path` is inside the folder `root`, as `/`-separated segments
 * (`notes/scene.md`); `""` when it is the folder itself, and `undefined` when it
 * is not inside it. Compared as `samePath` compares.
 */
export function relativeIn(root: string, path: string): string | undefined {
  const folder = canonical(root);
  const full = canonical(path);
  if (full === folder) return "";
  const separator = isWindowsPath(root) ? "\\" : "/";
  const prefix = folder.endsWith(separator) ? folder : folder + separator;
  if (!full.startsWith(prefix)) return undefined;
  // The original spelling's segments, so a name keeps its case.
  const segments = path.split(separatorsOf(path)).filter((segment) => segment !== "");
  const depth = folder.split(separator).filter((segment) => segment !== "").length;
  return segments.slice(depth).join("/");
}
