/**
 * Export As: every format in one dialog, and a page range where the format has
 * pages.
 *
 * File Type, then Pages and the From → To row under it, then two switches —
 * Bold scene headings, Bold transitions — that print those bold in **this
 * export only**. They start off, so an export left alone prints headings and
 * transitions regular; the project's own bold choices are the paper's and do
 * not reach the PDF (Noah, 2026-11-22). Everything is always shown: what does
 * not apply to the chosen file type is dimmed and the keys step over it, and
 * Export is dimmed for a file type nothing writes yet.
 *
 * **Which draft, and the rest of this export's choices** (pre-MVP polish,
 * 2026-12-03, Noah's list): Draft — the project's drafts, the one on the
 * paper chosen to begin with, a locked one only ever read; the surface's own
 * formatting choices a format declares it may set for one export (the PDF's
 * blank lines before scene headings, starting at the project's own); and two
 * switches, off to begin with, that put the draft's name in the file's name
 * and in the title page's notes. Left as they open, the file is the one it
 * always was.
 *
 * New Project's dialog, built from its pieces, its shared button, drop-down and
 * keys among them: a modal `<dialog>`, Escape cancels it natively, Enter on
 * Export or in a page box being edited exports. It stays up until the file is written, so a range
 * that will not do, or a file that could not be written, is said here and the
 * writer can change it and try again. The formats are
 * `src/project/export-formats.ts`'s; this draws them and listens.
 */
import type { ExportFormat, ExportWrite } from "../../../../src/project/export-formats.ts";
import type { FormattingChoice } from "../../../../src/surface.ts";
import { FIRST_SURFACE, type HostedSurface } from "../../surfaces/index.ts";

/** Pages chosen, first and last. */
type PageRange = NonNullable<ExportWrite["range"]>;
/** Which types this export prints bold, for a format set in type. */
type PdfEmphasis = NonNullable<ExportWrite["emphasis"]>;
import { rowArrow } from "./goals-dialog.ts";
import { chevron, dialogAction, dialogKeys, dialogSelect, type DialogToggle, dialogToggle, element, enterSubmits, field, message, trouble } from "../../toolbox/index.ts";

/** One draft Export As offers. */
export interface ExportDraft {
  /** Which it is to the Editor: its file. */
  readonly value: string;
  /** In the drop-down: `Draft 1.1 · locked`. */
  readonly label: string;
  /** Its name, for the file's name and the title page: `Draft 1.1`. */
  readonly name: string;
}

/** A formatting choice of the surface's an export may set for itself (`ExportFormat.formatting`), and its value now. */
export interface ExportFormattingChoice {
  readonly choice: Extract<FormattingChoice, { readonly kind: "choice" }>;
  /** The project's own: what the export prints unless the writer changes it here. */
  readonly initial: number;
}

/** This export's other choices (2026-12-03). */
export interface ExportMore {
  /** The draft chosen (`ExportDraft.value`), or none where no drafts were offered. */
  readonly draft: string | undefined;
  /** The formatting this export sets, by the choice's `setting`, for those the format declares; the rest as the project has them. */
  readonly formatting: Readonly<Record<string, number>>;
  /** The draft's name, when the writer asked for it after the file's name: `Draft 1.1`. */
  readonly nameSuffix: string | undefined;
  /** The draft's name, when the writer asked for it in the title page's notes. */
  readonly titlePageNote: string | undefined;
}

export interface ExportDialogOptions {
  /** The first is chosen to begin with. */
  readonly formats: readonly ExportFormat[];
  /**
   * The numbered pages the script prints as it stands now: the draft chosen
   * (none: the paper's), with the formatting chosen here.
   */
  readonly pageCount: (draft?: string, formatting?: Readonly<Record<string, number>>) => number;
  /**
   * Ask where and write. `false`: the writer cancelled the save dialog.
   * `emphasis` is this export's bold, for a format set in type; absent otherwise.
   */
  readonly write: (format: ExportFormat, range: PageRange | undefined, emphasis: PdfEmphasis | undefined, more: ExportMore) => Promise<boolean>;
  /**
   * The drafts to choose among, `initial` (the one on the paper) chosen to
   * begin with, and how to read another before its pages are counted:
   * words for the writer when it would not read. Absent: no Draft row, and
   * no draft's name to add.
   */
  readonly drafts?: {
    readonly choices: readonly ExportDraft[];
    readonly initial: string;
    readonly read: (draft: string) => Promise<string | undefined>;
  };
  /** The surface's formatting choices an export may set (2026-12-03). Absent: none. */
  readonly formatting?: readonly ExportFormattingChoice[];
  /** For a failure that arrives once the dialog has gone. */
  readonly report: (words: string) => void;
  readonly closed: () => void;
  /** What is wrong with a page range, in the writer's words: the surface's (ADR-0046). Default: the first surface's. */
  readonly rangeProblem?: HostedSurface["exports"]["rangeProblem"];
}

export function openExportDialog(into: HTMLElement, options: ExportDialogOptions): HTMLDialogElement {
  const problem = element("div", { className: "new-project__problem" });
  const pageBox = (id: string): HTMLInputElement =>
    element("input", {
      id,
      className: "new-project-dialog__input",
      type: "number",
      min: "1",
      step: "1",
      autocomplete: "off",
      // Off until a range is asked for: `redraw` decides.
      disabled: true,
    });

  const format = dialogSelect({
    id: "export-format",
    label: "File Type",
    choices: options.formats.map(({ id, label }) => ({ value: id, label })),
    onChange: () => redraw(),
  });
  const pageChoice = dialogSelect({
    id: "export-pages",
    label: "Pages",
    choices: [
      { value: "all", label: "All Pages" },
      { value: "range", label: "Page Range" },
    ],
    // The focus stays here, so the writer can change this again; Tab goes to From.
    onChange: () => redraw(),
  });
  const from = pageBox("export-from");
  const to = pageBox("export-to");
  // The project's drafts, the one on the paper chosen; another is read before its pages are counted.
  const drafts = options.drafts;
  const draft =
    drafts === undefined || drafts.choices.length === 0
      ? undefined
      : dialogSelect({
          id: "export-draft",
          label: "Draft",
          // The one on the paper first: a drop-down starts on its first choice.
          choices: [...drafts.choices]
            .sort((one, other) => Number(other.value === drafts.initial) - Number(one.value === drafts.initial))
            .map(({ value, label }) => ({ value, label })),
          onChange: (value) => void readDraft(value),
        });
  /** The draft chosen, its name among them. */
  const chosenDraft = (): ExportDraft | undefined => (draft === undefined ? undefined : drafts?.choices.find(({ value }) => value === draft.value()));
  // While another draft is read, Export is dimmed: its pages are not counted yet.
  let readingDraft = false;
  const readDraft = async (value: string): Promise<void> => {
    problem.replaceChildren();
    readingDraft = true;
    confirm.disabled = true;
    let wrong: string | undefined;
    try {
      wrong = await (drafts?.read(value) ?? Promise.resolve(undefined));
    } catch (error) {
      wrong = message(error);
    } finally {
      readingDraft = false;
    }
    redraw();
    if (wrong !== undefined) problem.replaceChildren(trouble(wrong));
  };

  // The surface's formatting an export may set, each starting at the project's own.
  const formattingSelects = (options.formatting ?? []).map(({ choice, initial }) => {
    const select = dialogSelect({
      id: `export-${choice.id}`,
      label: choice.label,
      choices: [...choice.values].sort((one, other) => Number(other === initial) - Number(one === initial)).map((value) => ({ value: String(value), label: String(value) })),
      onChange: () => redraw(),
    });
    return { choice, select };
  });
  /** The formatting chosen here, by setting: only what the format may set. */
  const formattingChosen = (exported?: ExportFormat): Record<string, number> =>
    Object.fromEntries(
      formattingSelects
        .filter(({ choice }) => exported === undefined || exported.formatting.includes(choice.id))
        .map(({ choice, select }) => [choice.setting, Number(select.value())]),
    );

  // Off whenever the dialog opens: bold is asked for one export at a time.
  const boldHeadings = dialogToggle({ id: "export-bold-headings", onChange: () => {} });
  const boldTransitions = dialogToggle({ id: "export-bold-transitions", onChange: () => {} });
  // Off too: the file's name and the title page are as they always were until asked.
  const draftInName = dialogToggle({ id: "export-draft-in-name", onChange: () => {} });
  const draftOnTitlePage = dialogToggle({ id: "export-draft-on-title-page", onChange: () => {} });
  const switchRow = (words: string, toggle: DialogToggle): HTMLElement =>
    element("div", { className: "settings__switch" }, [
      element("label", { htmlFor: toggle.control.id, className: "new-project-dialog__label", textContent: words }),
      toggle.control,
    ]);

  const label = (words: string, box: HTMLInputElement): HTMLLabelElement =>
    element("label", { htmlFor: box.id, className: "new-project-dialog__label", textContent: words });
  const boxed = (box: HTMLInputElement): HTMLElement => element("div", { className: "new-project-dialog__box" }, [box]);
  // Always there, so the dialog keeps its shape; dimmed when it is not the writer's to change.
  const range = element("div", { className: "export-as__range" }, [
    label("From", from),
    boxed(from),
    rowArrow(),
    label("To", to),
    boxed(to),
  ]);


  const cancel = dialogAction("Cancel", "Esc", "button");
  const confirm = dialogAction("Export", "Enter", "submit");
  // `noValidate`: the boxes' limits are said in `problem`, not in the webview's own bubble.
  const form = element("form", { className: "new-project-dialog__form", noValidate: true }, [
    field("File Type", format.control, [chevron(), format.tray]),
    ...(draft === undefined ? [] : [field("Draft", draft.control, [chevron(), draft.tray])]),
    // The right-click menu's separator, inset as it is there.
    element("div", { className: "drop-menu__divider", role: "separator" }),
    field("Pages", pageChoice.control, [chevron(), pageChoice.tray]),
    range,
    element("div", { className: "drop-menu__divider", role: "separator" }),
    ...formattingSelects.map(({ choice, select }) => field(choice.label, select.control, [chevron(), select.tray])),
    switchRow("Bold scene headings", boldHeadings),
    switchRow("Bold transitions", boldTransitions),
    element("div", { className: "drop-menu__divider", role: "separator" }),
    switchRow("Add the draft to the file name", draftInName),
    switchRow("Add the draft to the title page notes", draftOnTitlePage),
    // Empty, it is not drawn, so nothing opens up under the range.
    problem,
    // The same separator again, closing the range off from the buttons.
    element("div", { className: "drop-menu__divider", role: "separator" }),
    element("div", { className: "new-project-dialog__actions" }, [cancel, confirm]),
  ]);
  // No heading, as New Project has none; the dialog is still named for a screen reader.
  const modal = element("dialog", { className: "new-project-dialog export-as", ariaLabel: "Export As" }, [form]);
  dialogKeys(modal, [
    [format.control],
    ...(draft === undefined ? [] : [[draft.control]]),
    [pageChoice.control],
    [from, to],
    ...formattingSelects.map(({ select }) => [select.control]),
    [boldHeadings.control],
    [boldTransitions.control],
    [draftInName.control],
    [draftOnTitlePage.control],
    [cancel, confirm],
  ]);

  const chosen = (): ExportFormat => options.formats.find(({ id }) => id === format.value())!;
  const wantsRange = (): boolean => chosen().pageRange && pageChoice.value() === "range";
  const typed = (box: HTMLInputElement): number => (box.value.trim() === "" ? NaN : Number(box.value));

  // What the writer typed in the boxes, kept while they show the whole script instead.
  let kept: { readonly from: string; readonly to: string } | undefined;

  function redraw(): void {
    problem.replaceChildren();
    const exported = chosen();
    // A format without pages leaves Pages on All Pages, dimmed.
    if (!exported.pageRange) pageChoice.set("all");
    pageChoice.control.disabled = !exported.pageRange;
    boldHeadings.control.disabled = boldTransitions.control.disabled = !exported.emphasis;
    for (const { choice, select } of formattingSelects) select.control.disabled = !exported.formatting.includes(choice.id);
    // A draft's name to add needs a draft, and a writable format; the title page, a format that has one.
    draftInName.control.disabled = chosenDraft() === undefined || !exported.writable;
    draftOnTitlePage.control.disabled = chosenDraft() === undefined || !exported.titlePageNote;
    confirm.disabled = !exported.writable || readingDraft;
    const pages = (): number => options.pageCount(chosenDraft()?.value, formattingChosen(exported));
    const ranged = wantsRange();
    if (ranged && from.disabled) {
      from.value = kept?.from ?? "1";
      to.value = kept?.to ?? String(pages());
    } else if (!ranged) {
      if (!from.disabled) kept = { from: from.value, to: to.value };
      // The whole script, for reference.
      from.value = "1";
      to.value = String(pages());
    }
    from.disabled = to.disabled = !ranged;
  }
  for (const box of [from, to]) box.addEventListener("input", () => problem.replaceChildren());

  // While the save dialog is up or the file is being written, the answer is on its way.
  let exporting = false;
  const exportNow = async (): Promise<void> => {
    if (exporting) return;
    const exported = chosen();
    // Export is dimmed for a format nothing writes yet, and Enter is no way round it.
    if (!exported.writable) return;
    // Not while another draft is being read: its pages are what a range is checked against.
    if (readingDraft) return;
    let pageRange: PageRange | undefined;
    if (wantsRange()) {
      pageRange = { from: typed(from), to: typed(to) };
      const wrong = (options.rangeProblem ?? FIRST_SURFACE.exports.rangeProblem)(pageRange, options.pageCount(chosenDraft()?.value, formattingChosen(exported)));
      if (wrong !== undefined) {
        problem.replaceChildren(trouble(wrong));
        return;
      }
    }
    problem.replaceChildren();
    exporting = true;
    try {
      // Cancelling the save dialog comes back here, with the choices as they were.
      const emphasis: PdfEmphasis | undefined = exported.emphasis
        ? { boldSceneHeadings: boldHeadings.on(), boldTransitions: boldTransitions.on() }
        : undefined;
      const named = chosenDraft()?.name;
      const more: ExportMore = {
        draft: chosenDraft()?.value,
        formatting: formattingChosen(exported),
        nameSuffix: draftInName.on() && !draftInName.control.disabled ? named : undefined,
        titlePageNote: draftOnTitlePage.on() && !draftOnTitlePage.control.disabled ? named : undefined,
      };
      if ((await options.write(exported, pageRange, emphasis, more)) && modal.open) modal.close();
    } catch (error) {
      const words = `${exported.failure} Your screenplay is unchanged. ${message(error)}`;
      if (modal.open) problem.replaceChildren(trouble(words));
      else options.report(words);
    } finally {
      exporting = false;
    }
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void exportNow();
  });
  enterSubmits(modal, form);
  cancel.addEventListener("click", () => {
    if (!exporting) modal.close();
  });
  modal.addEventListener("cancel", (event) => {
    if (exporting) event.preventDefault();
  });
  modal.addEventListener("close", () => {
    modal.remove();
    options.closed();
  });

  redraw();
  into.append(modal);
  modal.showModal();
  format.control.focus();
  return modal;
}
