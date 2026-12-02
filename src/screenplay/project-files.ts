/**
 * **The screenplay's project files** (`Surface.project`, the toolbox survey,
 * 1i): what the project layer asks of the screenplay — opening, bringing a
 * file in, a new project's manuscript, a title to name a project by, the
 * ledger's counts, the files Import and Save a Copy offer, and the formatting
 * choices New Project Defaults draws. Each is what
 * the project layer did itself before (`open.ts`, `save.ts`, `create.ts`,
 * `import.ts`, `ledger.ts`, and the choosers in `main.ts`), moved here so the
 * project layer reads no format of its own. Nothing here is new behaviour:
 * the bytes written are the bytes that were written.
 */
import { decodeFile } from "../decode.ts";
import { cleanFolderName } from "../project/bundle.ts";
import type { FormattingChoice, SurfaceProject } from "../surface.ts";
import type { Formatting } from "./formatting.ts";
import type { ScreenplayDocument, TitlePageField } from "./document.ts";
import { exportScreenplay, importScreenplay } from "./import.ts";
import { pageCount } from "./paginate.ts";
import { parse } from "./parse.ts";

/**
 * The words a day records (ADR-0017): every element's but the omitted ones,
 * split on white space. Comments never enter element text.
 */
export function wordCount(document: ScreenplayDocument): number {
  let total = 0;
  for (const element of document.elements) {
    if (element.omitted === true) continue;
    const text = element.text.trim();
    if (text === "") continue;
    total += text.split(/\s+/).length;
  }
  return total;
}

/**
 * The title page's Title on one line, its lines joined and its marks gone.
 * Undefined when there is none, or none a project could be called: a title
 * that leaves no folder name, or one that would hide the folder from the list.
 */
export function titleOf(titlePage: readonly TitlePageField[]): string | undefined {
  const field = titlePage.find(({ key }) => key.trim().toLowerCase() === "title");
  if (field === undefined) return undefined;
  const title = [field.inline, ...field.continuations]
    .map((line) => line.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const folder = cleanFolderName(title);
  return folder === "Untitled" || folder.startsWith(".") ? undefined : title;
}

/**
 * A screenplay's formatting choices (`formatting.ts`), as Settings ▸ New
 * Project Defaults has always drawn them: each kept under its `Formatting` name.
 */
export const SCREENPLAY_FORMATTING_CHOICES = [
  { kind: "switch", id: "bold-headings", setting: "boldSceneHeadings", label: "Bold scene headings" },
  { kind: "switch", id: "bold-transitions", setting: "boldTransitions", label: "Bold transitions" },
  { kind: "choice", id: "blank-lines", setting: "blankLinesBeforeSceneHeadings", label: "Blank lines before scene headings", values: [1, 2] },
] as const satisfies readonly (FormattingChoice & { readonly setting: keyof Formatting })[];

export const screenplayProject: SurfaceProject<ScreenplayDocument> = {
  // The same lenient-in, strict-out decode the importer uses (ADR-0020):
  // Write-ist writes UTF-8, and a manuscript edited elsewhere and saved as
  // "Unicode" still opens with every character intact. Nothing is put right:
  // the file is read as Write-ist left it.
  open: (bytes) => parse(decodeFile(bytes).text),
  bringIn: (bytes) => {
    const { document, report } = importScreenplay(bytes);
    return { manuscript: document, report };
  },
  // A newline would end the title early and turn the rest into another field,
  // so the title is one line (New Project collapses it).
  blank: (title) => exportScreenplay(importScreenplay(new TextEncoder().encode(`Title: ${title}\n\n`)).document),
  titleOf: (document) => titleOf(document.titlePage),
  ledgerCounts: (document) => ({ words: wordCount(document), pages: pageCount(document) }),
  importFiles: { name: "Fountain screenplay", extensions: ["fountain", "spmd", "txt"] },
  copyFiles: { title: "Save a copy as Fountain", name: "Fountain screenplay", extension: "fountain" },
  formattingChoices: SCREENPLAY_FORMATTING_CHOICES,
};
