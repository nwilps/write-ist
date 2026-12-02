/**
 * Opening a project: reading the manuscript a bundle already holds.
 *
 * **Opening is not importing** (`GLOSSARY.md`). An import brings in a script
 * Write-ist has never seen, applies ADR-0020's enumerated normalisations and
 * reports them. Opening applies none of them and reports nothing: the
 * manuscript is parsed as it stands, and nothing is written. A writer's file
 * changes when their screenplay does, and opening a project is not that (#37,
 * story 39).
 *
 * That leaves one question this deliberately does not answer: what to do when
 * the manuscript on disk is not what Write-ist last wrote. Comparing the two,
 * reloading, and keeping both when the writer has also typed, is ADR-0028's and
 * is the save routine's (#42, `src/project/save.ts`), which reads the disk
 * before every save. Nothing here guesses at it.
 */
import type { SurfaceProject } from "../surface.ts";
import { MANUSCRIPT_FILE, type Project } from "./bundle.ts";
import { join, type Filesystem } from "./filesystem.ts";

/**
 * **How a manuscript's bytes are read and written**: the surface's
 * (`Surface.read`'s neighbours — `project` and `write`, the toolbox survey,
 * 1i). The project layer reads no format of its own; it is handed this.
 */
export interface ManuscriptFormat<Manuscript = unknown> {
  readonly project: SurfaceProject<Manuscript>;
  /** A manuscript to bytes, as the save routine writes it: the file's every byte. */
  write(manuscript: Manuscript): Uint8Array;
}

export interface OpenedProject<Manuscript = unknown> {
  readonly project: Project;
  /** The manuscript, read as it is (ADR-0019), by its surface. */
  readonly document: Manuscript;
  /** How its bytes are read and written: the surface it was opened with. */
  readonly format: ManuscriptFormat<Manuscript>;
  /**
   * The bytes that were read, kept exactly as they were.
   *
   * This is what Write-ist last saw on disk, which is the comparison ADR-0028
   * makes before every save. Keeping it is also the cheap half of ADR-0008
   * rule 3: a save can only be refused for a manuscript that could not be read
   * if something remembers what was read.
   */
  readonly manuscript: Uint8Array;
  /**
   * Which file in the bundle it is: `manuscript.fountain`, an open draft on a
   * branch (`manuscript 2a.fountain`), or a locked draft (`drafts/2.fountain`,
   * read and never saved). The save routine writes back to this one; left
   * out, it is the manuscript.
   */
  readonly file?: string;
}

/**
 * Read and parse a project's manuscript.
 *
 * **It rejects rather than resolving to an empty screenplay** when the file
 * cannot be read — the `Filesystem` port already promises that, and it is
 * ADR-0008 rule 3's whole point: v1 initialised empty state from a failed read
 * and the next save wrote it over the good file.
 */
export async function openProject<Manuscript>(
  filesystem: Filesystem,
  project: Project,
  format: ManuscriptFormat<Manuscript>,
  file: string = MANUSCRIPT_FILE,
): Promise<OpenedProject<Manuscript>> {
  const manuscript = await filesystem.readFile(join(project.path, file));
  // Read by the surface exactly as it is (`SurfaceProject.open`): nothing put
  // right, so the next save writes back the bytes that were read.
  return { project, document: format.project.open(manuscript), format, manuscript, file };
}
