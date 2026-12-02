/**
 * The safe save (`src/project/safe-save.ts`): the one routine the manuscript
 * and every workspace's file are saved by. Tested through its own interface,
 * with a file kind made up here — so what is proved is the routine's, whatever
 * the file holds — and real files in a temporary folder.
 *
 * `save.test.ts`, `changed-elsewhere.test.ts` and `workspace-file.test.ts` go
 * on proving each kind of file keeps its own behaviour over it.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { autosaved, safeSave, type SavedFile } from "../../src/project/safe-save.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

let temporary: { path: string; remove: () => void };
let project: Project;
beforeEach(async () => {
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-safe-save" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
});
afterEach(() => temporary.remove());

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const text = (data: Uint8Array | undefined): string | undefined => (data === undefined ? undefined : new TextDecoder().decode(data));
const MOMENT = new Date(2026, 10, 30, 9, 15, 0);

/** A kind of file that is plain text, held in `work`; what it loaded and was told is kept for the test to read. */
function plain(work: { text: string }, options: { mayBeAbsent: boolean; refuse?: boolean; throws?: boolean }) {
  const loaded: (string | undefined)[] = [];
  const kept: string[] = [];
  const kind: SavedFile = {
    mayBeAbsent: options.mayBeAbsent,
    encode: () => bytes(work.text),
    blank: () => work.text === "",
    load: (found) => {
      if (options.throws === true) throw new Error("not a file this kind can read");
      loaded.push(text(found));
      if (options.refuse === true) return false;
      work.text = text(found) ?? "";
      return true;
    },
    keptBoth: (path) => kept.push(path),
  };
  return { kind, loaded, kept };
}

function open(file: string, kind: SavedFile) {
  const path = join(project.path, file);
  const read = existsSync(path) ? new Uint8Array(readFileSync(path)) : undefined;
  return safeSave({ filesystem: nodeFilesystem, project, file, read, now: () => MOMENT }, kind);
}

describe("a file that must be there (the manuscript's kind)", () => {
  it("is never written when it has gone: the save rejects and the work stays unsaved", async () => {
    writeFileSync(join(project.path, "script.txt"), "first");
    const work = { text: "first" };
    const saving = open("script.txt", plain(work, { mayBeAbsent: false }).kind);
    rmSync(join(project.path, "script.txt"));

    work.text = "second";
    saving.changed();
    await expect(saving.save()).rejects.toThrow();

    expect(existsSync(join(project.path, "script.txt"))).toBe(false);
    expect(saving.unsaved()).toBe(true);
  });
});

describe("a file that may be absent (a workspace's kind)", () => {
  it("writes nothing for a blank page, and makes the folder for the first words", async () => {
    const work = { text: "" };
    const saving = open("notes/Ideas.txt", plain(work, { mayBeAbsent: true }).kind);

    saving.changed();
    expect(await saving.save()).toEqual({ written: false });
    expect(existsSync(join(project.path, "notes"))).toBe(false);

    work.text = "A ferry at night.";
    saving.changed();
    expect(await saving.save()).toEqual({ written: true });
    expect(readFileSync(join(project.path, "notes", "Ideas.txt"), "utf8")).toBe("A ferry at night.");
  });
});

describe("a file changed elsewhere", () => {
  it("is loaded, and nothing written, when nothing was typed", async () => {
    writeFileSync(join(project.path, "script.txt"), "first");
    const work = { text: "first" };
    const { kind, loaded } = plain(work, { mayBeAbsent: false });
    const saving = open("script.txt", kind);
    writeFileSync(join(project.path, "script.txt"), "theirs");

    expect(await saving.save()).toEqual({ written: false });

    expect(loaded).toEqual(["theirs"]);
    expect(work.text).toBe("theirs");
    expect(readdirSync(project.path).filter((name) => name.startsWith("script"))).toEqual(["script.txt"]);
  });

  it("is kept beside the file, in its own folder and named for it, when the writer typed too — and they are told after", async () => {
    mkdirSync(join(project.path, "notes"));
    writeFileSync(join(project.path, "notes", "Ideas.txt"), "first");
    const work = { text: "first" };
    const { kind, kept } = plain(work, { mayBeAbsent: true });
    const saving = open("notes/Ideas.txt", kind);
    writeFileSync(join(project.path, "notes", "Ideas.txt"), "theirs");

    work.text = "mine";
    saving.changed();
    expect(await saving.save()).toEqual({ written: true });

    const copy = "Ideas changed elsewhere 2026-11-30 09.15.00.txt";
    expect(readdirSync(join(project.path, "notes")).sort()).toEqual(["Ideas changed elsewhere 2026-11-30 09.15.00.txt", "Ideas.txt"]);
    expect(readFileSync(join(project.path, "notes", copy), "utf8")).toBe("theirs");
    expect(readFileSync(join(project.path, "notes", "Ideas.txt"), "utf8")).toBe("mine");
    expect(kept).toEqual([join(project.path, "notes", copy)]);
  });

  it("is kept beside, as if typed, when this kind of file will not load it", async () => {
    writeFileSync(join(project.path, "plan.txt"), "first");
    const work = { text: "first" };
    const saving = open("plan.txt", plain(work, { mayBeAbsent: true, refuse: true }).kind);
    writeFileSync(join(project.path, "plan.txt"), "not a plan");

    expect(await saving.save()).toEqual({ written: true });

    expect(readFileSync(join(project.path, "plan.txt"), "utf8")).toBe("first");
    expect(readFileSync(join(project.path, "plan changed elsewhere 2026-11-30 09.15.00.txt"), "utf8")).toBe("not a plan");
  });

  it("stops the save with nothing written when loading it throws", async () => {
    writeFileSync(join(project.path, "script.txt"), "first");
    const saving = open("script.txt", plain({ text: "first" }, { mayBeAbsent: false, throws: true }).kind);
    writeFileSync(join(project.path, "script.txt"), "unreadable");

    await expect(saving.save()).rejects.toThrow(/not a file/);

    expect(readFileSync(join(project.path, "script.txt"), "utf8")).toBe("unreadable");
    expect(readdirSync(project.path).filter((name) => name.startsWith("script"))).toEqual(["script.txt"]);
  });
});

describe("a write that fails", () => {
  it("leaves the work unsaved, and the next save writes it", async () => {
    writeFileSync(join(project.path, "script.txt"), "first");
    const work = { text: "second" };
    let refuse = true;
    const disk = {
      ...nodeFilesystem,
      writeFile: async (path: string, data: Uint8Array) => {
        if (refuse) throw new Error("disk full");
        return nodeFilesystem.writeFile(path, data);
      },
    };
    const saving = safeSave(
      { filesystem: disk, project, file: "script.txt", read: bytes("first") },
      plain(work, { mayBeAbsent: false }).kind,
    );

    saving.changed();
    await expect(saving.save()).rejects.toThrow(/disk full/);
    expect(saving.unsaved()).toBe(true);

    refuse = false;
    expect(await saving.save()).toEqual({ written: true });
    expect(readFileSync(join(project.path, "script.txt"), "utf8")).toBe("second");
  });
});

describe("autosaved", () => {
  it("shows the pill, says a failure once with the file's own words, and will not leave over it", async () => {
    writeFileSync(join(project.path, "script.txt"), "first");
    const said: string[] = [];
    const pill: string[] = [];
    const disk = { ...nodeFilesystem, writeFile: async () => Promise.reject(new Error("disk full")) };
    const file = safeSave({ filesystem: disk, project, file: "script.txt", read: bytes("first") }, plain({ text: "second" }, { mayBeAbsent: false }).kind);
    const saving = autosaved(file, {
      report: (trouble) => said.push(trouble),
      setSaved: (state) => pill.push(state),
      words: { failed: () => "Could not save the script.", unchecked: () => "Could not check the script.", staysOpen: "It stays." },
      clock: { wait: () => 0, cancel: () => {} },
    });

    saving.changed();
    await saving.save();
    expect(said).toEqual(["Could not save the script. It will try again."]);

    expect(await saving.leave()).toBe(false);
    expect(said.at(-1)).toBe("Could not save the script. It stays.");
    expect(pill).toEqual(["unsaved", "saving", "unsaved", "saving", "unsaved"]);
  });

  it("writes nothing once discarded, and leaves the pill alone", async () => {
    const pill: string[] = [];
    const work = { text: "" };
    const file = open("notes/Gone.txt", plain(work, { mayBeAbsent: true }).kind);
    const saving = autosaved(file, {
      report: () => {},
      setSaved: (state) => pill.push(state),
      words: { failed: () => "", unchecked: () => "", staysOpen: "" },
      clock: { wait: () => 0, cancel: () => {} },
    });

    work.text = "thrown away";
    saving.changed();
    saving.discard();
    await saving.save();

    expect(existsSync(join(project.path, "notes"))).toBe(false);
    expect(pill).toEqual(["unsaved"]);
    expect(file.unsaved()).toBe(false);
  });
});
