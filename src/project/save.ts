/**
 * Saving the manuscript: **one routine** (ADR-0028).
 *
 * > **Autosave and an explicit save are one save.** There is a single routine,
 * > and both call it, so everything the round-trip gate proves about saving is
 * > proved about autosave too.
 *
 * `src/project/autosave.ts` decides *when* this is called. This decides what
 * happens when it is, and it is the only place in Write-ist that writes a
 * manuscript.
 *
 * **The disk is the safe save's** (`safe-save.ts`), which saves a workspace's
 * own file by the same routine. This says only what is the manuscript's own:
 * its bytes come from the serialiser, a version found on disk is loaded as an
 * import, and a manuscript that is not there is trouble, never a blank page.
 *
 * ## Why a session rather than a function
 *
 * **ADR-0008 rule 3 — never write over a file that could not be read — is a
 * type here rather than a check.** A session is made from an `OpenedProject`,
 * and an `OpenedProject` only exists because `openProject` read the manuscript
 * and parsed it; a read that failed rejects and produces nothing. So there is
 * no way to reach this routine for a manuscript Write-ist could not read.
 *
 * That is deliberate. The v1 failure was *"a failed read initialising empty
 * state, which the next autosave writes over the good file"* — a sequence in
 * which every individual step looked reasonable. A rule that has to be
 * remembered would have been remembered in v1 too.
 *
 * ## What it writes, and what it does not
 *
 * The bytes come from **the existing serialiser** and nothing else (#37):
 * `exportScreenplay` over the model, never ProseMirror's own format and never
 * the DOM.
 *
 * ## When something else changed the file (#42)
 *
 * **Every save reads the manuscript on disk first**, and compares it with what
 * Write-ist last read or wrote. Switching back to Write-ist is a save too, so
 * the comparison runs then as well — the two moments ADR-0028 names. What
 * happens next depends on one thing: whether the writer typed since the last
 * save.
 *
 * - **Not changed.** The save goes on as it always did.
 * - **Changed, and nothing typed.** The new version is loaded, treated as an
 *   import — ADR-0020's normalisations applied to the model and reported — and
 *   *nothing is written*. Loading a file is not a change to it; the
 *   normalisations reach the disk with the writer's next typed save, which is
 *   ADR-0028's *"the next save may apply"* and ADR-0020 point 2 both.
 * - **Changed, and typed.** Both are kept. The version found is written beside
 *   the manuscript byte for byte, under a dated name, **before** the manuscript
 *   is replaced — a copy that could not be written stops the save, because
 *   until it exists the manuscript is the only place those words are. Then the
 *   writer's version is saved as the manuscript and the writer is told where
 *   the other went.
 *
 * A manuscript that cannot be read at that moment is not written over: the
 * save refuses and the typing stays unsaved, which is ADR-0008 rule 3 at save
 * time as `OpenedProject` is at open time.
 *
 * ## What it does not do
 *
 * `(CONT'D)` maintenance is deliberately **not** run here, although
 * `reopenAndSave` runs it. ADR-0026 has the application maintaining the
 * extension *live*, as the writer moves from a cue to its dialogue (#45), so
 * running it again at save time would make saving a second, quieter author of
 * the writer's text — and one whose result the writer never saw on screen.
 */
import type { Clock } from "./autosave.ts";
import type { BroughtInReport } from "../surface.ts";
import { MANUSCRIPT_FILE, type Project } from "./bundle.ts";
import type { Filesystem } from "./filesystem.ts";
import type { OpenedProject } from "./open.ts";
import { safeSave, type SaveOutcome } from "./safe-save.ts";

export { copyNameFor, DISK_LIMIT, identical, withinLimit, type SaveOutcome } from "./safe-save.ts";

/**
 * What the editor does when the manuscript was changed by something else
 * (ADR-0028). **Required**, because a session that found a change and had
 * nowhere to load it would go on saving the old words — and the next typed
 * save would put them over the new ones with nobody told.
 */
/** A manuscript brought in from the disk: the model with the surface's normalisations applied, and the report naming them. */
export interface BroughtIn<Manuscript> {
  readonly document: Manuscript;
  readonly report: BroughtInReport;
}

export interface ChangedElsewhere<Manuscript = unknown> {
  /**
   * Nothing was typed since the last save, so the version on disk replaces the
   * one on screen. It arrives as an import: the model with ADR-0020's
   * normalisations applied, and the report naming them.
   *
   * Called synchronously, and the session's `manuscript` must answer with the
   * new document once it returns.
   */
  readonly reload: (imported: BroughtIn<Manuscript>) => void;
  /**
   * The writer had typed too, so both were kept: theirs as the manuscript, the
   * other at this path, beside it. Tell them where. Called only once the
   * writer's version has been saved.
   */
  readonly keptBoth: (path: string) => void;
  /** When it is, for dating the copy. The system clock unless a test is it. */
  readonly now?: () => Date;
  readonly clock?: Clock;
}

/**
 * A project open for editing: what the writer has, against what is on disk.
 *
 * The session is the only thing that knows both halves, so it is the only
 * thing that can tell whether a save has anything to do — and whether the
 * disk still holds what Write-ist left there (#42).
 */
export interface EditingSession {
  /** The project as it is now: `relocate` replaces it. */
  readonly project: Project;
  /** The writer changed the manuscript. */
  readonly changed: () => void;
  /** Whether anything has changed since the last save. */
  readonly unsaved: () => boolean;
  /**
   * The one save routine. Autosave and an explicit save both call this, and so
   * does switching back to Write-ist: it is what compares the disk with what
   * Write-ist last read or wrote, and a switch back is a save with nothing
   * typed more often than not.
   */
  readonly save: () => Promise<SaveOutcome>;
  /**
   * Move the project's folder **between saves**, and go on saving where it went.
   *
   * `move` takes its turn in the line saves stand in: it starts once the save
   * under way has finished, and a save asked for meanwhile waits and then writes
   * to the new place, so nothing is written to a folder that has gone. What the
   * writer has typed stays unsaved until that save. A move that fails leaves the
   * session where it was.
   */
  readonly relocate: (move: () => Promise<Project>) => Promise<Project>;
}

/**
 * Open a session over a project that has been read.
 *
 * The manuscript is asked for rather than held, because the model behind the
 * editor is rebuilt from the editing engine's document and that is work worth
 * doing once per save rather than once per keystroke — `docs/STANDARDS.md`,
 * *Measure the measurer*. A save is the only thing that needs it, so a save is
 * when it is asked for.
 */
export function editingSession<Manuscript>(
  filesystem: Filesystem,
  opened: OpenedProject<Manuscript>,
  manuscript: () => Manuscript,
  { reload, keptBoth, now, clock }: ChangedElsewhere<Manuscript>,
): EditingSession {
  const { format } = opened;
  const file = safeSave(
    {
      filesystem,
      project: opened.project,
      // The open draft's own file: the trunk's, or a branch's (`drafts.ts`).
      file: opened.file ?? MANUSCRIPT_FILE,
      read: opened.manuscript,
      ...(now === undefined ? {} : { now }),
      ...(clock === undefined ? {} : { clock }),
    },
    {
      // A manuscript that is not there is a read that fails: never a blank page
      // written over whatever happened to it.
      mayBeAbsent: false,
      // From the surface's serialiser and nothing else (#37).
      encode: () => format.write(manuscript()),
      // Brought in, as an import is. A version that will not read rejects the
      // save, with nothing written.
      load: (found) => {
        const brought = format.project.bringIn(found!);
        reload({ document: brought.manuscript, report: brought.report });
        return true;
      },
      keptBoth,
    },
  );
  return {
    get project() {
      return file.project;
    },
    changed: file.changed,
    unsaved: file.unsaved,
    save: file.save,
    relocate: file.relocate,
  };
}
