/**
 * Paths as the project layer builds and compares them, on every platform.
 *
 * Run on Linux, these still check Windows: the helpers decide by the path's
 * spelling (a drive or a share), not by the machine they run on, because on
 * Windows the paths come from Tauri and the file dialogs with `\` in them.
 */
import { describe, expect, it } from "vitest";
import { basename, join, relativeIn, samePath } from "../../src/project/filesystem.ts";

describe("join", () => {
  it("joins a Linux or macOS path with /", () => {
    expect(join("/home/noah/Documents/write-ist", "Paper Boats", "manuscript.fountain")).toBe(
      "/home/noah/Documents/write-ist/Paper Boats/manuscript.fountain",
    );
    expect(join("/home/noah/", "/Paper Boats/")).toBe("/home/noah/Paper Boats");
  });

  it("joins a Windows path with \\, as the dialog spells it", () => {
    expect(join("C:\\Users\\Noah\\Documents\\write-ist", "Paper Boats", "manuscript.fountain")).toBe(
      "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats\\manuscript.fountain",
    );
    expect(join("C:\\Users\\Noah\\", "\\Paper Boats\\")).toBe("C:\\Users\\Noah\\Paper Boats");
    expect(join("\\\\nas\\scripts", "Paper Boats")).toBe("\\\\nas\\scripts\\Paper Boats");
  });

  it("spells a workspace's own path, notes/scene.md, with \\ inside a Windows path", () => {
    expect(join("C:\\Users\\Noah\\Paper Boats", "notes/scene.md")).toBe("C:\\Users\\Noah\\Paper Boats\\notes\\scene.md");
    expect(join("C:/Users/Noah/Paper Boats", "drafts/2a.fountain")).toBe("C:\\Users\\Noah\\Paper Boats\\drafts\\2a.fountain");
  });

  it("leaves a \\ in a Linux name alone, since it is part of the name there", () => {
    expect(join("/home/noah", "back\\slash", "notes/scene.md")).toBe("/home/noah/back\\slash/notes/scene.md");
  });
});

describe("relativeIn", () => {
  it("is the path inside a Linux folder, by its segments, or undefined outside it", () => {
    expect(relativeIn("/home/noah/Paper Boats", "/home/noah/Paper Boats/notes/scene.md")).toBe("notes/scene.md");
    expect(relativeIn("/home/noah/Paper Boats/", "/home/noah/Paper Boats")).toBe("");
    expect(relativeIn("/home/noah/Paper Boats", "/home/noah/Paper Boats 2/manuscript.fountain")).toBeUndefined();
    expect(relativeIn("/home/noah/Paper Boats", "/home/noah/paper boats/manuscript.fountain")).toBeUndefined();
  });

  it("is the path inside a Windows folder, however either is spelled, with / between its segments", () => {
    const project = "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats";
    expect(relativeIn(project, `${project}\\drafts\\2a.fountain`)).toBe("drafts/2a.fountain");
    expect(relativeIn(project, "c:/users/noah/documents/write-ist/paper boats/Drafts.md")).toBe("Drafts.md");
    expect(relativeIn(project, `${project}\\`)).toBe("");
    expect(relativeIn(project, `${project} 2\\manuscript.fountain`)).toBeUndefined();
    expect(relativeIn("\\\\nas\\scripts", "\\\\nas\\scripts\\Paper Boats\\project.md")).toBe("Paper Boats/project.md");
  });
});

describe("basename", () => {
  it("is the last segment of a Linux path, and a \\ there is part of the name", () => {
    expect(basename("/home/noah/Paper Boats/")).toBe("Paper Boats");
    expect(basename("/home/noah/back\\slash.fountain")).toBe("back\\slash.fountain");
  });

  it("is the last segment of a Windows path, whichever separator it uses", () => {
    expect(basename("C:\\Users\\Noah\\Downloads\\Paper Boats.fountain")).toBe("Paper Boats.fountain");
    expect(basename("C:/Users/Noah/Downloads/Paper Boats.fountain")).toBe("Paper Boats.fountain");
    expect(basename("C:\\Users\\Noah\\Paper Boats\\")).toBe("Paper Boats");
  });
});

describe("samePath", () => {
  it("compares a Linux path exactly, case and all", () => {
    expect(samePath("/home/noah/a.fountain", "/home/noah/a.fountain")).toBe(true);
    expect(samePath("/home/noah//a.fountain", "/home/noah/a.fountain")).toBe(true);
    expect(samePath("/home/noah/A.fountain", "/home/noah/a.fountain")).toBe(false);
  });

  it("finds the manuscript in a Windows path however it is spelled", () => {
    // What the save dialog hands back, against what `join` built.
    const chosen = "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats\\manuscript.fountain";
    expect(samePath(chosen, join("C:\\Users\\Noah\\Documents\\write-ist", "Paper Boats", "manuscript.fountain"))).toBe(true);
    expect(samePath(chosen, "c:/users/noah/documents/write-ist/paper boats/MANUSCRIPT.fountain")).toBe(true);
    expect(samePath(chosen, "C:\\Users\\Noah\\Documents\\write-ist\\Paper Boats\\copy.fountain")).toBe(false);
  });
});
