/**
 * **What the disk refuses, through Tauri** (`app/src/tauri-filesystem.ts`, and
 * `allow_write_beside` and `is_absent` in `src-tauri/src/lib.rs`, 2026-12-06).
 *
 * A file chosen on another disk is written like any other.
 * A save dialog lets the webview write the one file the writer chose. Every
 * write goes through a temporary file beside it, which inside the home folder
 * is allowed anyway — but an export to a USB stick (`/Volumes/…` on a Mac) was
 * refused before a byte was written. The plugin is stood in for here, with the
 * scope the app gives it: the home folder, plus each file a dialog allows.
 *
 * And a folder the system will not let Write-ist into is not an empty one. On
 * a Mac, a writer who answers *Don't Allow* to the Documents folder got an
 * empty Home, as on a first run, with no reason given.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const HOME = "/Users/writer";
const allowed = new Set<string>();
const disk = new Map<string, Uint8Array>();
const calls: string[] = [];
/** Folders the system will not open: `exists` says no, as the plugin's does. */
const refused = new Set<string>();

function inScope(path: string): boolean {
  return path.startsWith(`${HOME}/`) || allowed.has(path);
}

vi.mock("@tauri-apps/plugin-fs", () => ({
  writeFile: async (path: string, bytes: Uint8Array) => {
    calls.push(`write ${path}`);
    if (!inScope(path)) throw new Error(`forbidden path: ${path}`);
    disk.set(path, bytes);
  },
  exists: async (path: string) => {
    if (!inScope(path)) throw new Error(`forbidden path: ${path}`);
    return !refused.has(path) && [...disk.keys()].some((key) => key.startsWith(`${path}/`));
  },
  mkdir: async () => undefined,
  readDir: async (path: string) =>
    [...disk.keys()]
      .filter((key) => key.startsWith(`${path}/`))
      .map((key) => ({ name: key.slice(path.length + 1), isDirectory: false })),
  readFile: async () => new Uint8Array(),
  stat: async () => ({}),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string, args: { temporary: string; path: string }) => {
    calls.push(command);
    if (command === "allow_write_beside") {
      if (!allowed.has(args.path)) throw new Error("Write-ist was not given that file.");
      allowed.add(args.temporary);
      return;
    }
    if (command === "is_absent") {
      if (!args.path.startsWith(`${HOME}/`)) throw "Write-ist only looks inside your home folder.";
      if (refused.has(args.path)) throw "macOS has not allowed Write-ist to use this folder.";
      return true;
    }
    if (command === "commit_write") {
      const bytes = disk.get(args.temporary);
      if (bytes === undefined) throw new Error("no temporary file");
      disk.delete(args.temporary);
      disk.set(args.path, bytes);
    }
  },
}));

vi.mock("@tauri-apps/api/path", () => ({
  appLocalDataDir: async () => "",
  documentDir: async () => "",
  join: async (...parts: string[]) => parts.join("/"),
}));

const { tauriFilesystem } = await import("../../app/src/tauri-filesystem.ts");
const PDF = new TextEncoder().encode("%PDF-1.7 Night Ferry");

beforeEach(() => {
  allowed.clear();
  disk.clear();
  calls.length = 0;
  refused.clear();
});

describe("writing a file", () => {
  it("in the home folder, asks for nothing more than it did", async () => {
    const path = `${HOME}/Documents/Night Ferry.pdf`;
    await tauriFilesystem.writeFile(path, PDF);
    expect(disk.get(path)).toEqual(PDF);
    expect(calls.filter((call) => call === "allow_write_beside")).toEqual([]);
  });

  it("the writer chose on a USB stick, lands there whole, and leaves no temporary file", async () => {
    const path = "/Volumes/STICK/Night Ferry.pdf";
    allowed.add(path); // What the save dialog does.
    await tauriFilesystem.writeFile(path, PDF);
    expect(disk.get(path)).toEqual(PDF);
    expect([...disk.keys()]).toEqual([path]);
  });

  it("on another disk that no dialog gave it, is still refused, with the plugin's own refusal", async () => {
    const path = "/Volumes/STICK/Somewhere Else.pdf";
    await expect(tauriFilesystem.writeFile(path, PDF)).rejects.toThrow(/forbidden path/);
    expect(disk.size).toBe(0);
  });
});

describe("reading a folder", () => {
  const projects = `${HOME}/Documents/write-ist`;

  it("that is not there yet reads as empty, a first run", async () => {
    expect(await tauriFilesystem.readDirectory(projects)).toEqual([]);
  });

  it("that is there reads as what is in it", async () => {
    disk.set(`${projects}/Night Ferry`, PDF);
    expect(await tauriFilesystem.readDirectory(projects)).toEqual([{ name: "Night Ferry", isDirectory: false }]);
  });

  it("that the system will not open fails, saying so, rather than reading as empty", async () => {
    disk.set(`${projects}/Night Ferry`, PDF);
    refused.add(projects);
    await expect(tauriFilesystem.readDirectory(projects)).rejects.toMatch(/not allowed Write-ist/);
  });

  // Main before macOS support read any missing folder as empty. Outside home
  // the plugin refused to say anyway; the one folder it would answer for is one
  // a dialog allowed, and that is a file, never a folder Write-ist lists.
  it("outside the home folder is refused even when it is missing, not read as empty", async () => {
    await expect(tauriFilesystem.readDirectory("/Volumes/STICK/write-ist")).rejects.toThrow(/forbidden path/);
    const allowedButOutside = "/Volumes/STICK/Night Ferry";
    allowed.add(allowedButOutside);
    await expect(tauriFilesystem.readDirectory(allowedButOutside)).rejects.toMatch(/only looks inside your home/);
  });
});
