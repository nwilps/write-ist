/**
 * The draft pill (pre-MVP polish, 2026-12-03): which draft is on the paper,
 * at a glance. For an open draft it names the draft its lock will take, and
 * **that name is the one Lock this Draft… locks as when the writer changes
 * nothing** — checked here through the real dialog, in every kind of state a
 * project's drafts can be in.
 *
 * Invented drafts in a temporary folder, read as the Editor reads them.
 */
// @vitest-environment jsdom
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Project } from "../../src/project/bundle.ts";
import { createProject } from "../../src/project/create.ts";
import { DRAFTS_FOLDER, lockNames, openDraftFile, readDrafts, TRUNK, type OpenDraft } from "../../src/project/drafts.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { draftPillFor } from "../../app/src/workspaces/editor/draft-pill.ts";
import { openLockDialog, type LockChoice } from "../../app/src/workspaces/editor/lock-dialog.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

let temporary: { path: string; remove: () => void };
let project: Project;
beforeEach(async () => {
  temporary = temporaryDirectory();
  project = await createProject({ filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "id-pill" }, join(temporary.path, "write-ist"), {
    title: "Night Ferry",
    type: "Feature",
  });
});
afterEach(() => {
  document.body.replaceChildren();
  temporary.remove();
});

const SCRIPT = "INT. FERRY - NIGHT\n\nThe deck rolls.\n";
/** Locked drafts by name, written straight into `drafts/`, as a project that locked them has them. */
function locked(...names: string[]): void {
  mkdirSync(join(project.path, DRAFTS_FOLDER), { recursive: true });
  for (const name of names) writeFileSync(join(project.path, DRAFTS_FOLDER, `${name}.fountain`), SCRIPT);
}
/** An open draft on a branch, beside the manuscript. */
function branch(line: string): OpenDraft {
  const file = openDraftFile(line);
  writeFileSync(join(project.path, file), SCRIPT);
  return { line, file };
}

/** What the real Lock dialog locks this open draft as, the writer pressing Lock and nothing else. */
async function lockedByDialog(open: OpenDraft): Promise<string> {
  const names = lockNames(await readDrafts(nodeFilesystem, project), open);
  let chosen: LockChoice | undefined;
  const modal = openLockDialog(document.body, {
    names,
    lock: async (choice) => {
      chosen = choice;
      return undefined;
    },
    closed: () => {},
  });
  modal.querySelector("form")!.requestSubmit();
  await new Promise((settle) => setTimeout(settle, 0));
  if (chosen === undefined) throw new Error("the dialog locked nothing");
  return chosen.name;
}

async function pillFor(open: OpenDraft): Promise<ReturnType<typeof draftPillFor>> {
  return draftPillFor({ kind: "open", open }, await readDrafts(nodeFilesystem, project));
}

describe("the draft pill, on an open draft", () => {
  const states: [string, () => OpenDraft, string][] = [
    ["a project never locked: the one name, 1", () => TRUNK, "1"],
    ["after 1: Revision or New Draft, and the revision by default", () => (locked("1"), TRUNK), "1.1"],
    ["after 1.1 and 2: the next revision of the latest", () => (locked("1", "1.1", "2"), TRUNK), "2.1"],
    ["after .99: no revision, only the next draft", () => (locked("1", "1.99"), TRUNK), "2"],
    ["on a branch never locked: the branch's own name", () => (locked("1", "2"), branch("2a")), "2a"],
    ["on a branch after 2a and 2a.1: its next revision", () => (locked("1", "2", "2a", "2a.1"), branch("2a")), "2a.2"],
    ["on a branch at 2a.99: the next free letters on the base", () => (locked("1", "2", "2a", "2a.99", "2b"), branch("2a")), "2c"],
    ["with an older name, 2a-2, on the line: its revision", () => (locked("1", "2", "2a", "2a-2"), branch("2a")), "2a-2.1"],
    [
      "with every letter a to z taken on the base: bijective base-26, aa",
      () => {
        const letters = [..."abcdefghijklmnopqrstuvwxyz"];
        locked("1", "2", ...letters.map((letter) => `2${letter}`), "2z.99");
        return branch("2z");
      },
      "2aa",
    ],
  ];

  it.each(states)("%s", async (_state, arrange, expected) => {
    const open = arrange();
    const pill = await pillFor(open);
    expect(pill.locked).toBe(false);
    // The bare name, no "Draft" (Noah, 2026-12-03): the icon says what it is.
    expect(pill.text).toBe(expected);
    // The same name the lock takes, never a second rule for it.
    expect(pill.text).toBe(await lockedByDialog(open));
    expect(pill.label).toBe(`Open draft, will lock as Draft ${expected}. Open the Draft Tree`);
  });
});

describe("the draft pill, on a locked draft", () => {
  it("says its name with a lock", async () => {
    locked("1", "1.1");
    const drafts = await readDrafts(nodeFilesystem, project);
    const draft = drafts.locked.find((each) => each.name === "1.1")!;
    const pill = draftPillFor({ kind: "locked", draft, live: TRUNK }, drafts);
    expect(pill).toEqual({ text: "1.1", locked: true, label: "Locked draft: Draft 1.1. Open the Draft Tree" });
  });
});
