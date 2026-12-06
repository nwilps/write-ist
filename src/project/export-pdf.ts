/**
 * Exporting the PDF (slice 2, step 5): the finished-product copy as paper.
 *
 * Like the Fountain copy, **not a save**: it reads the model it is handed,
 * touches no manuscript, history or autosave, and keeps no record of the file
 * (ADR-0009). It goes through the filesystem port's `writeFile`, so the PDF
 * lands whole or not at all (ADR-0008 rule 5).
 */
import {
  pageRangeProblem,
  pdfPagesInRange,
  pdfPagesOf,
  PLAIN_EMPHASIS,
  type PageRange,
  type PdfEmphasis,
} from "../screenplay/pdf-pages.ts";
import type { ScreenplayDocument } from "../screenplay/document.ts";
import { DEFAULT_FORMATTING, type Formatting } from "../screenplay/formatting.ts";
import { renderPdf, type CourierPrimeFaces } from "../pdf/render.ts";
import type { Project } from "./bundle.ts";
import { asTheProjectSpellsIt, draftFileAt, DRAFTS_INDEX_REFUSAL, isDraftsIndexAt } from "./drafts.ts";
import type { Filesystem } from "./filesystem.ts";

/** The name offered in the save dialog: the project's own, with `.pdf`. */
export function suggestedPdfName(project: Project): string {
  const name = project.marker.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim();
  return `${name === "" ? "Untitled" : name}.pdf`;
}

/**
 * Write the PDF to `destination`: the whole script, or only `range`. The range
 * is checked against the pages being printed now, since the script can change
 * while the writer is choosing where the file goes. Headings and transitions
 * print regular unless `emphasis` asks for bold — this export's choice, never
 * the project's (`formatting.ts`). Never over one of the project's own drafts
 * (`draftFileAt`, ADR-0002), nor over its `drafts.md`.
 */
export async function exportPdf(
  filesystem: Filesystem,
  project: Project,
  document: ScreenplayDocument,
  faces: CourierPrimeFaces,
  destination: string,
  range?: PageRange,
  formatting: Formatting = DEFAULT_FORMATTING,
  emphasis: PdfEmphasis = PLAIN_EMPHASIS,
): Promise<void> {
  // Asked of the file the destination is on disk: on macOS `Manuscript.fountain` is
  // usually the manuscript (`asTheProjectSpellsIt`).
  const target = await asTheProjectSpellsIt(filesystem, project, destination);
  const draft = draftFileAt(project, target);
  if (draft?.kind === "open") {
    throw new Error("That is the project's own manuscript. Choose another place for the PDF.");
  }
  if (draft?.kind === "locked") {
    throw new Error(`That is Draft ${draft.name}, which is locked and never written over. Choose another place for the PDF.`);
  }
  if (isDraftsIndexAt(project, target)) throw new Error(`${DRAFTS_INDEX_REFUSAL} Choose another place for the PDF.`);
  const all = pdfPagesOf(document, formatting, emphasis);
  const problem = range === undefined ? undefined : pageRangeProblem(range, all.pages.length);
  if (problem !== undefined) throw new Error(problem);
  const pages = range === undefined ? all : pdfPagesInRange(all, range);
  await filesystem.writeFile(destination, await renderPdf(pages, faces));
}
