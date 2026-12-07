/**
 * The `Filesystem` port over Tauri's filesystem plugin.
 *
 * This is the only file in the application that knows the disk is reached
 * through Tauri. Everything the import and the projects list actually do lives
 * in `src/project/`, above the port, where the tests reach it through
 * `node:fs` and real files in a temporary folder.
 */
import { exists, mkdir, readDir, readFile, stat, writeFile } from "@tauri-apps/plugin-fs";
import { invoke } from "@tauri-apps/api/core";
import { appLocalDataDir, documentDir, join } from "@tauri-apps/api/path";
import { samePath, type DirectoryEntry, type Filesystem } from "../../src/project/filesystem.ts";

/**
 * The number of the last write begun.
 *
 * Starts from the time rather than from nought, so that a webview reloaded
 * under a shell that is still running numbers its writes above the ones the
 * shell has already seen land.
 */
let written = Date.now();

export const tauriFilesystem: Filesystem = {
  async readDirectory(path: string): Promise<readonly DirectoryEntry[]> {
    // Absent reads as empty: a writer who has never imported anything has no
    // default location yet, and that is a first run rather than an error.
    // `exists` also says no to a folder the system will not let Write-ist
    // into — macOS's Documents folder, refused — so a no is checked
    // (`is_absent`), and a refusal rejects with the reason, not an empty list.
    // On every platform, and outside the home folder a missing folder rejects
    // too, where it once read as empty: `exists` refuses anything outside the
    // scope already, and no folder Write-ist lists is in scope but outside home
    // (`absent_within` in `src-tauri/src/lib.rs` says why).
    if (!(await exists(path)) && (await invoke<boolean>("is_absent", { path }))) return [];
    const entries = await readDir(path);
    return entries.map((entry) => ({ name: entry.name, isDirectory: entry.isDirectory }));
  },

  async readFile(path: string): Promise<Uint8Array> {
    // Rejects when the file cannot be read, and never resolves to empty bytes
    // — ADR-0008 rule 3, the exact failure that cost v1 its highlights.
    return readFile(path);
  },

  async writeFile(path: string, bytes: Uint8Array): Promise<void> {
    // **Temp, flush, rename** (ADR-0008 rule 5), and all three words matter.
    // The rename is atomic within a filesystem, so a reader — another tool, or
    // Write-ist next time — never sees a half-written manuscript. The flush is
    // what makes that true after a power cut rather than only after a crash,
    // and the plugin has no call for it, so the last two steps are one command
    // in `src-tauri/src/lib.rs`. The bytes do not cross that boundary: the
    // plugin writes the temporary file, and the command only finishes it.
    //
    // **Every write is numbered, and has a temporary file of its own.** The
    // save routine gives up on a write the disk has not answered (#64), and
    // the write carries on regardless. Its own file means a later write cannot
    // overwrite it half-way through, and its number means that if it lands
    // late, the command throws it away instead of putting older words over newer.
    const sequence = ++written;
    const temporary = `${path}.writing-${sequence}`;
    try {
      await writeFile(temporary, bytes);
    } catch (refused) {
      // A file chosen in a save dialog on another disk — an export to a USB
      // stick — is allowed, but its temporary file is not. Ask for that one
      // file and try once more; anywhere else the refusal stands.
      try {
        await invoke("allow_write_beside", { temporary, path });
      } catch {
        throw refused;
      }
      await writeFile(temporary, bytes);
    }
    await invoke("commit_write", { temporary, path, sequence });
  },

  async createDirectory(path: string): Promise<void> {
    await mkdir(path, { recursive: true });
  },

  async exists(path: string): Promise<boolean> {
    return exists(path);
  },

  async sameFile(a: string, b: string): Promise<boolean> {
    // Device and inode, as `stat` reads them through the link; Windows gives
    // neither, and there the spellings decide (a Windows path ignores case).
    try {
      const [first, second] = await Promise.all([stat(a), stat(b)]);
      if (first.dev === null || first.ino === null || second.dev === null || second.ino === null) return samePath(a, b);
      return first.dev === second.dev && first.ino === second.ino;
    } catch {
      return false;
    }
  },

  async modifiedAt(path: string): Promise<Date | undefined> {
    // Never rejects: an absent file, or a platform that keeps no time, is a
    // project sorted lower, not one dropped from the list.
    try {
      return (await stat(path)).mtime ?? undefined;
    } catch {
      return undefined;
    }
  },

  async appendFile(path: string, bytes: Uint8Array): Promise<void> {
    // True append via the plugin's `append` flag — never a full rewrite.
    await writeFile(path, bytes, { append: true });
  },

  async moveFolder(from: string, to: string): Promise<void> {
    // A command rather than the plugin's `rename`, which replaces an empty
    // folder at `to` without a word. The command never replaces anything, and
    // moves only inside the projects folder (`move_folder`, `src-tauri/src/lib.rs`).
    await invoke("move_folder", { from, to });
  },

  async removeEmptyFolder(path: string): Promise<void> {
    // A command, so that nothing here is given the plugin's recursive remove.
    await invoke("remove_empty_folder", { path });
  },

  async moveFile(from: string, to: string): Promise<void> {
    // A command, which links the new name before dropping the old, and never
    // replaces anything (`move_file`, `src-tauri/src/lib.rs`).
    await invoke("move_file", { from, to });
  },

  async removeWorkspaceFile(path: string, folder: string): Promise<void> {
    // A command, which deletes one file directly inside a project's folder
    // of that name and refuses anything else (`remove_workspace_file`,
    // `src-tauri/src/lib.rs`).
    await invoke("remove_workspace_file", { path, folder });
  },

  async exileFromGraveyard(path: string, projectId: string): Promise<void> {
    // A command, which checks the folder and its project id itself, on disk,
    // just before the one erase (`exile_project`, `src-tauri/src/lib.rs`).
    await invoke("exile_project", { path, projectId });
  },
};

/** The folder inside `Documents` that holds every project (ADR-0016). */
export const PROJECTS_FOLDER = "write-ist";

/**
 * `~/Documents/write-ist/` (ADR-0016) — the place the writer never has to
 * think about.
 *
 * Resolved through Tauri rather than built from `$HOME`, so that the folder is
 * the platform's own Documents directory on each of the three.
 */
export async function defaultProjectsDirectory(): Promise<string> {
  return join(await documentDir(), PROJECTS_FOLDER);
}

/**
 * `appLocalDataDir()` — where the ledger (and, later, the registry) live
 * (ADR-0016, ADR-0017). Local, never Roaming.
 */
export async function defaultLedgerDirectory(): Promise<string> {
  return appLocalDataDir();
}
