/**
 * **The screenplay surface**, as the surface contract has it (`src/surface.ts`,
 * ADR-0046): every part the Editor asks of a surface, filled from the
 * functions the screenplay already had. Nothing here is new behaviour; each
 * line names a function that was already called, so the Editor and the
 * manuscript session reach the screenplay through this one object and
 * nothing else.
 *
 * What is wholly the screenplay's stays the screenplay's, behind the parts:
 * Fountain, `INT.`/`EXT.` and the times of day, `(MORE)` and `(CONT'D)`, dual
 * dialogue, forced page breaks, the boneyard and the title page.
 *
 * Windowless, as all of `src/screenplay/` is. The title page's dialog, which
 * is window code, is the one extra hook added on the application's side
 * (`app/src/surfaces/screenplay/`).
 */
import { toggleMark } from "prosemirror-commands";
import { SCREENPLAY_COMMENTS } from "../comments.ts";
import { MANUSCRIPT_FILE } from "../project/bundle.ts";
import { EXPORT_FORMATS } from "../project/export-formats.ts";
import { FORMATS } from "../project/marker.ts";
import { NOTHING_BY_HAND, SCREENPLAY_NAME_KINDS, WHOLE_HEADING_KIND, withWholeHeadings } from "../project/names-file.ts";
import { SURFACE_VERSION, type Surface, type SurfaceCommand, type SurfaceNameKind } from "../surface.ts";
import { caretPlaceFrom, caretPlaceOf, selectionAtPlace } from "./caret-place.ts";
import { pasteInto } from "./clipboard.ts";
import {
  activateComment,
  activeComment,
  clearComments,
  commentRange,
  DRAFT_ID,
  finishDraft,
  resolveComment,
  setRemark,
  shownComments,
  startComment,
} from "./comment-editing.ts";
import { countsText, wordsBetween, wordsIn } from "./counts.ts";
import type { ElementType, ScreenplayDocument } from "./document.ts";
import {
  canMakeDualDialogue,
  canMakeNormalDialogue,
  canSwapSpeakers,
  makeDualDialogue,
  makeNormalDialogue,
  swapSpeakers,
} from "./dual-dialogue.ts";
import { editorStateFor, manuscriptOf } from "./editing.ts";
import { NUMBERED_TYPES, removePageBreak, setElementType, TAB_CYCLE } from "./element-keys.ts";
import { DEFAULT_FORMATTING, type Formatting } from "./formatting.ts";
import { exportScreenplay, importScreenplay } from "./import.ts";
import { layout, type Layout } from "./layout.ts";
import { nameOf, type NameKind, type NameLists } from "./names.ts";
import { namesOf, syncNames } from "./names-sync.ts";
import { manuscriptElementAt } from "./numbering.ts";
import { canRemovePageBreak, placeOnBreak } from "./page-break-editing.ts";
import { pageAtElement } from "./paginate.ts";
import { screenplayProject } from "./project-files.ts";
import { pageRangeProblem, printedPageCount } from "./pdf-pages.ts";
import { elementUnder } from "./place.ts";
import { screenplaySchema } from "./schema.ts";
import { findInManuscript, SCREENPLAY_SEARCH_COMMANDS } from "./search.ts";
import { paperDecorations } from "./sheets.ts";
import { Spellcheck } from "./spellcheck.ts";
import { hiddenTitlePage } from "./title-page-editing.ts";

/** What the screenplay's parts pass between each other. */
export interface ScreenplayTypes {
  readonly manuscript: ScreenplayDocument;
  readonly formatting: Formatting;
  readonly layout: Layout;
  readonly names: NameLists;
  readonly kind: NameKind;
  readonly spellcheck: Spellcheck;
}

/** The numbered element types' names, as the side panel and the Hotkeys lists draw them. */
const ELEMENT_LABELS: Readonly<Partial<Record<ElementType, string>>> = {
  "scene-heading": "Scene Heading",
  action: "Action",
  character: "Character",
  dialogue: "Dialogue",
  parenthetical: "Parenthetical",
  transition: "Transition",
  centered: "Centered Text",
};
const labelOf = (type: ElementType): string => ELEMENT_LABELS[type] ?? type;

/** A command that acts at a place in the script, and says where it would do anything. */
const atPlace = (
  id: string,
  label: string,
  group: string,
  available: SurfaceCommand["available"],
  run: SurfaceCommand["run"],
): SurfaceCommand => ({ id, label, context: { group, contextual: true }, available, run });

/**
 * **The screenplay's own commands**, with their keys: Ctrl+1…7, which make the
 * caret's element a type, and the right-click menu's dual dialogue (ADR-0037)
 * and Remove Page Break. Their ids are the ones they always had, so a key a
 * writer rebound is still theirs.
 */
const COMMANDS: readonly SurfaceCommand[] = [
  ...NUMBERED_TYPES.map(
    (type, at): SurfaceCommand => ({
      id: `element-${type}`,
      label: labelOf(type),
      chord: { key: String(at + 1), mod: true },
      run: () => setElementType(type),
    }),
  ),
  atPlace("make-dual-dialogue", "Make Dual Dialogue", "dual-dialogue", canMakeDualDialogue, makeDualDialogue),
  atPlace("make-normal-dialogue", "Make Normal Dialogue", "dual-dialogue", canMakeNormalDialogue, makeNormalDialogue),
  atPlace("swap-speakers", "Swap Speakers", "dual-dialogue", canSwapSpeakers, swapSpeakers),
  // A forced page break, offered where the caret or the click is on its `===`.
  atPlace("remove-page-break", "Remove Page Break", "page-break", canRemovePageBreak, removePageBreak),
];

/** What the Edit menu and the dialog call each kind. */
const KIND_WORDS: Readonly<Record<NameKind, { readonly title: string; readonly noun: string }>> = {
  character: { title: "Character List", noun: "character" },
  location: { title: "Location List", noun: "location" },
  "whole-heading": { title: "Scene Heading List", noun: "scene heading" },
};

/**
 * The named things it tracks: character and location, as `names.txt` has
 * always kept them, and whole scene headings (`LATER:`, ADR-0046, amended
 * 2026-12-02), which autocomplete offers whole and which have no list of their
 * own in the Edit menu.
 */
const NAME_KINDS: readonly SurfaceNameKind<NameKind>[] = [
  ...SCREENPLAY_NAME_KINDS.map((kind) => ({ ...kind, ...KIND_WORDS[kind.id] })),
  { ...WHOLE_HEADING_KIND, ...KIND_WORDS["whole-heading"], listed: false },
];

export const screenplaySurface: Surface<ScreenplayTypes> = {
  version: SURFACE_VERSION,
  id: "screenplay",
  name: "Screenplay",
  formats: FORMATS,
  file: MANUSCRIPT_FILE,

  read: (bytes) => importScreenplay(bytes).document,
  write: exportScreenplay,
  // Opening, bringing a file in, New Project, the ledger, Import and Save a Copy (the toolbox survey, 1i).
  project: screenplayProject,

  editing: {
    stateFor: (manuscript, options) => editorStateFor(manuscript, options),
    manuscriptOf,
  },
  elements: {
    numbered: NUMBERED_TYPES.map((type) => ({ id: type, label: labelOf(type) })),
    tabOrder: TAB_CYCLE,
    typeAt: (state) => {
      const parent = state.selection.$head.parent;
      return parent.type.name === "element" ? (parent.attrs["type"] as string) : undefined;
    },
    setType: (type) => setElementType(type as ElementType),
    toggleMark: (mark) => toggleMark(screenplaySchema.marks[mark]!),
  },
  commands: COMMANDS,

  paper: {
    defaultFormatting: DEFAULT_FORMATTING,
    // Only what differs from the paper's own look is said — headings bold,
    // transitions regular, two blank lines before a heading — so a project that
    // never chose carries none of them. The bold choices are the paper's only;
    // the PDF's are made in Export As.
    attributes: (formatting) => ({
      ...(formatting.boldSceneHeadings ? {} : { "data-regular-scene-headings": "" }),
      ...(formatting.boldTransitions ? { "data-bold-transitions": "" } : {}),
      ...(formatting.blankLinesBeforeSceneHeadings === 1 ? { "data-scene-heading-gap": "1" } : {}),
    }),
    nodeViews: hiddenTitlePage,
    layout: (manuscript, previous, at, formatting) => layout(manuscript, previous, at, formatting),
    seams: paperDecorations,
    elementAt: manuscriptElementAt,
    pointedAt: placeOnBreak,
  },

  counts: {
    words: wordsIn,
    text: countsText,
    selectedWords: wordsBetween,
    pageAt: (laid, element) => pageAtElement(laid.pagination, element),
    printedPages: printedPageCount,
  },

  names: {
    kinds: NAME_KINDS,
    nothingByHand: withWholeHeadings(NOTHING_BY_HAND),
    listsOf: (doc, byHand) =>
      namesOf(doc, { added: byHand, ...(byHand.removed === undefined ? {} : { removed: byHand.removed }) }),
    byHandOf: (lists) => ({
      character: lists.added("character"),
      location: lists.added("location"),
      "whole-heading": lists.added("whole-heading"),
      removed: { character: lists.removed("character"), location: lists.removed("location"), "whole-heading": lists.removed("whole-heading") },
    }),
    sync: (lists, before, after) => void syncNames(lists, before, after),
    lineAt: (doc, position) => {
      const under = elementUnder(doc, position);
      return under === undefined ? undefined : { start: position - under.offset - 1, named: nameOf(under) };
    },
  },

  jumpTo: {
    title: "Scenes",
    startsRange: (type) => type === "scene-heading",
  },

  comments: {
    syntax: SCREENPLAY_COMMENTS,
    range: commentRange,
    clear: clearComments,
    shown: shownComments,
    active: activeComment,
    activate: activateComment,
    start: startComment,
    finishDraft: (state, typed) => finishDraft(state, typed),
    setRemark,
    resolve: resolveComment,
    draftId: DRAFT_ID,
  },

  exports: {
    formats: EXPORT_FORMATS,
    rangeProblem: pageRangeProblem,
  },

  spellcheck: (options) => new Spellcheck(options),
  find: findInManuscript,
  // `ac:`, `di:`, `sc:` and `by:` (2026-12-05); `pg:` and `cm:` are the Editor's own.
  search: { commands: SCREENPLAY_SEARCH_COMMANDS },
  caretPlace: {
    of: (doc, head) => {
      const place = caretPlaceOf(doc, head);
      return place === undefined ? undefined : { ...place };
    },
    from: (kept) => {
      const place = caretPlaceFrom(kept);
      return place === undefined ? undefined : { ...place };
    },
    select: (doc, place) => {
      const read = caretPlaceFrom(place);
      return read === undefined ? undefined : selectionAtPlace(doc, read);
    },
  },
  paste: pasteInto,

  hooks: {},
};
