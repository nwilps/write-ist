/**
 * Saving a copy as Fountain (slice 2, step 7): the finished-product export.
 *
 * The bytes are `fountainCopyOf` — comments and the boneyard left out — and
 * they go through the filesystem port's `writeFile`, so the copy lands whole
 * or not at all like every other write (ADR-0008 rule 5). It is **not a
 * save**: nothing here touches the manuscript, the model, the undo history or
 * the autosave, and the copy is not tracked — the project is not re-pointed
 * at it, and no record of it is kept (ADR-0009).
 */
import { fountainCopyOf } from "../screenplay/fountain-copy.ts";
import type { ScreenplayDocument } from "../screenplay/document.ts";
import type { Project } from "./bundle.ts";
import { draftFileAt, DRAFTS_INDEX_REFUSAL, isDraftsIndexAt } from "./drafts.ts";
import type { Filesystem } from "./filesystem.ts";

/** The name offered in the save dialog: the project's own, with `.fountain`. */
export function suggestedCopyName(project: Project): string {
  const name = project.marker.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim();
  return `${name === "" ? "Untitled" : name}.fountain`;
}

/**
 * Write the copy to `destination`, wherever the writer chose.
 *
 * Refuses the project's own drafts (`draftFileAt`): a "copy" over an open
 * draft would be a save that dropped the writer's comments (ADR-0020), and a
 * locked draft is never written again (ADR-0002). Refuses the project's
 * `drafts.md` too, which holds the drafts' names and notes.
 */
export async function saveFountainCopy(
  filesystem: Filesystem,
  project: Project,
  document: ScreenplayDocument,
  destination: string,
): Promise<void> {
  const draft = draftFileAt(project, destination);
  if (draft?.kind === "open") {
    throw new Error(
      "That is the project's own manuscript. A copy there would leave out your comments " +
        "and cut material. Choose another place.",
    );
  }
  if (draft?.kind === "locked") {
    throw new Error(`That is Draft ${draft.name}, which is locked and never written over. Choose another place.`);
  }
  if (isDraftsIndexAt(project, destination)) throw new Error(`${DRAFTS_INDEX_REFUSAL} Choose another place.`);
  await filesystem.writeFile(destination, fountainCopyOf(document));
}
