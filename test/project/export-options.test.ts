/**
 * Export As's options (pre-MVP polish, 2026-12-03; Noah's list: blank lines
 * before scene headings, which draft, the draft's name in the file's name and
 * on the title page): what `exportScript` makes of them.
 *
 * - **Left alone, nothing changes**: byte for byte the file it always wrote.
 * - The draft's name goes before the extension, and into the title page's
 *   notes — of this export only; the script handed in is not changed.
 *
 * Invented scripts only.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CourierPrimeFaces } from "../../src/pdf/render.ts";
import { EXPORT_FORMATS, exportScript, withNameSuffix, type ExportJob } from "../../src/project/export-formats.ts";
import { fountainCopyOf } from "../../src/screenplay/fountain-copy.ts";
import { DEFAULT_FORMATTING } from "../../src/screenplay/formatting.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { pdfPagesOf } from "../../src/screenplay/pdf-pages.ts";
import { formOf, withTitlePageNote } from "../../src/screenplay/title-page.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const font = (name: string): Uint8Array => new Uint8Array(readFileSync(join(root, "app", "public", "fonts", `CourierPrime-${name}.ttf`)));
const faces: CourierPrimeFaces = { regular: font("Regular"), bold: font("Bold"), italic: font("Italic"), boldItalic: font("BoldItalic") };

const pdf = EXPORT_FORMATS.find((format) => format.id === "pdf")!;
const fountain = EXPORT_FORMATS.find((format) => format.id === "fountain")!;
const fdx = EXPORT_FORMATS.find((format) => format.id === "fdx")!;

const TITLED = "Title: Night Ferry\nAuthor: Ada Moss\nNotes: For Sam.\n\nINT. FERRY - NIGHT\n\nThe deck rolls.\n\nEXT. HARBOUR - DAWN\n\nGulls.\n";
const UNTITLED = "INT. FERRY - NIGHT\n\nThe deck rolls.\n";

afterEach(() => void vi.useRealTimers());

/** One export, every byte it wrote, and the name the save dialog was offered. */
async function exported(format: (typeof EXPORT_FORMATS)[number], source: string, extra: Partial<ExportJob> = {}) {
  const writes: Uint8Array[] = [];
  const offered: string[] = [];
  const ask = async (name: string): Promise<string> => (offered.push(name), "/out/file");
  await exportScript(format, {
    filesystem: { writeFile: async (_path: string, bytes: Uint8Array) => void writes.push(bytes) } as never,
    project: { path: "/p", marker: { name: "Night Ferry" } } as never,
    places: { chooseCopyLocation: ask, choosePdfLocation: ask },
    document: () => parse(source),
    faces: async () => faces,
    formatting: DEFAULT_FORMATTING,
    ...extra,
  });
  return { bytes: writes[0]!, offered: offered[0]! };
}

describe("an export with none of the new options", () => {
  it("writes the very bytes it always wrote, PDF and Fountain alike", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T09:00:00Z"));
    for (const format of [pdf, fountain]) {
      const before = await exported(format, TITLED);
      const after = await exported(format, TITLED, { nameSuffix: undefined, titlePageNote: undefined });
      expect(after.bytes, format.id).toEqual(before.bytes);
      expect(after.offered, format.id).toBe(before.offered);
    }
    expect((await exported(fountain, TITLED)).bytes).toEqual(fountainCopyOf(parse(TITLED)));
  });
});

describe("the draft's name in the file's name", () => {
  it("goes before the extension, the project's name first", async () => {
    expect((await exported(pdf, TITLED, { nameSuffix: "Draft 1.1" })).offered).toBe("Night Ferry - Draft 1.1.pdf");
    expect((await exported(fountain, TITLED, { nameSuffix: "Draft 2a" })).offered).toBe("Night Ferry - Draft 2a.fountain");
  });

  it("keeps nothing a file's name cannot hold, and adds nothing for an empty name", () => {
    expect(withNameSuffix("Night Ferry.pdf", "Draft 1/1")).toBe("Night Ferry - Draft 11.pdf");
    expect(withNameSuffix("Night Ferry.pdf", "  ")).toBe("Night Ferry.pdf");
    expect(withNameSuffix("Night Ferry.pdf", undefined)).toBe("Night Ferry.pdf");
    expect(withNameSuffix("Untitled", "Draft 1")).toBe("Untitled - Draft 1");
  });
});

describe("the draft's name on the title page", () => {
  it("is one more line of the notes, under what they say, for this export only", () => {
    const document = parse(TITLED);
    const noted = withTitlePageNote(document, "Draft 1.1");
    expect(formOf(noted.titlePage).values.Notes).toBe("For Sam.\nDraft 1.1");
    // The rest of the title page, and the script, as they were; the document handed in untouched.
    expect(formOf(noted.titlePage).values.Title).toBe("Night Ferry");
    expect(noted.elements).toBe(document.elements);
    expect(formOf(document.titlePage).values.Notes).toBe("For Sam.");
  });

  it("is the notes' only line when there were none, and makes a title page if there was not one", () => {
    expect(formOf(withTitlePageNote(parse("Title: Night Ferry\n\nINT. FERRY - NIGHT\n"), "Draft 2").titlePage).values.Notes).toBe("Draft 2");
    expect(formOf(withTitlePageNote(parse(UNTITLED), "Draft 1").titlePage).values.Notes).toBe("Draft 1");
  });

  it("is in the Fountain copy's title page, and printed on the PDF's", async () => {
    const copy = new TextDecoder().decode((await exported(fountain, TITLED, { titlePageNote: "Draft 1.1" })).bytes);
    expect(copy).toMatch(/^Title: Night Ferry\nAuthor: Ada Moss\nNotes: For Sam\.\n\s+Draft 1\.1\n/);
    const titlePage = pdfPagesOf(withTitlePageNote(parse(TITLED), "Draft 1.1")).titlePage.map((run) => run.text).join("\n");
    expect(titlePage).toContain("Draft 1.1");
    expect(pdfPagesOf(parse(TITLED)).titlePage.map((run) => run.text).join("\n")).not.toContain("Draft 1.1");
    // And the PDF written is a different file for it.
    const plain = await exported(pdf, TITLED);
    const noted = await exported(pdf, TITLED, { titlePageNote: "Draft 1.1" });
    expect(noted.bytes).not.toEqual(plain.bytes);
  });

  it("is never added for a format that has no title page to put it on", () => {
    expect(fdx.titlePageNote).toBe(false);
    expect([pdf.titlePageNote, fountain.titlePageNote]).toEqual([true, true]);
  });
});

describe("blank lines before scene headings, for one export", () => {
  it("is a formatting choice the PDF takes and the Fountain copy does not", () => {
    expect(pdf.formatting).toEqual(["blank-lines"]);
    expect(fountain.formatting).toEqual([]);
    expect(fdx.formatting).toEqual([]);
  });

  it("moves the PDF's lines as it moves the paper's", () => {
    const two = pdfPagesOf(parse(TITLED), { ...DEFAULT_FORMATTING, blankLinesBeforeSceneHeadings: 2 });
    const one = pdfPagesOf(parse(TITLED), { ...DEFAULT_FORMATTING, blankLinesBeforeSceneHeadings: 1 });
    const harbour = (pages: typeof one) => pages.pages[0]!.find((run) => run.text.startsWith("EXT. HARBOUR"))!.y;
    expect(harbour(one)).toBeLessThan(harbour(two));
  });
});
