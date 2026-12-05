/**
 * **The surface contract** (ADR-0046): what a surface tells the Editor.
 *
 * There is one Editor, and it hosts a surface — today the screenplay; one day
 * prose, or one built by hand (ADR-0005, amended 2026-12-01). The Editor owns
 * the jobs every surface shares: the paper and its sheets, typing, the caret,
 * undo, find, zoom, saving, the writer's place, drafts, comments' cards,
 * goals, *Jump to*'s panel. The surface supplies its format's details, through
 * this list and nothing else: the Editor's folder and the manuscript session
 * import no surface's code (`test/app/surface-contract.test.ts`).
 *
 * **Each part is something the Editor already asked of the screenplay** before
 * the contract was written; the contract only names it. Nothing is here "for
 * prose" (ADR-0046, *Risks*): when prose fills this in, whatever it cannot
 * fill is a gap in the contract, and is mended then.
 *
 * **The contract carries its own version**, `SURFACE_VERSION`, kept by the
 * toolbox's rule (ADR-0045, *The versioning rule*): adding a part, or an
 * optional field to one, is free; removing or renaming a part, or changing
 * what one promises, raises the number and is a dated amendment to ADR-0046.
 * A surface says which version it was written against (`version`).
 *
 * The parts are grouped in the order the Editor was moved onto them
 * (ADR-0046, PR 3, step 3). Each group's comment says what the Editor does
 * with it, so a surface built by hand knows what it is promising.
 */
import type { Node as EditorNode } from "prosemirror-model";
import type { Command, EditorState, Plugin, Selection, Transaction } from "prosemirror-state";
import type { DecorationSet, EditorView, NodeViewConstructor } from "prosemirror-view";
import type { CommentSyntax } from "./comments.ts";
import type { ByHand, NamedKind, NamedThings } from "./names/named-things.ts";
import type { ExportFormat } from "./project/export-formats.ts";

/** The surface contract's version. 1 since 2026-12-01 (ADR-0046, PR 3). */
export const SURFACE_VERSION = 1;

/**
 * The types a surface's parts hand back and are handed again: its manuscript
 * model, its formatting choices, its layout, its name lists and its spelling
 * pass. The Editor and the session never look inside them beyond what each
 * says here; they are the surface's own, carried between its calls.
 */
export interface SurfaceTypes {
  /** The manuscript as a model (ADR-0019): the screenplay's `ScreenplayDocument`. */
  readonly manuscript: unknown;
  /** The project's formatting choices for this surface (`details.md`). */
  readonly formatting: unknown;
  readonly layout: PaperLayout;
  readonly names: NamedThings<string>;
  /** The ids of the kinds of named thing it tracks: `character`, `location`. */
  readonly kind: string;
  readonly spellcheck: SurfaceSpellcheck;
}

/** What the Editor reads of a layout: how many pages, and which page each element is on. */
export interface PaperLayout {
  readonly totalPages: number;
  readonly pagination: {
    /** By manuscript element (blank lines not counted): the 1-based page it starts on. */
    readonly pageOfElement: readonly (number | undefined)[];
  };
}

/**
 * A key, as the application writes one (`Chord`, `app/src/screens/shortcuts.ts`):
 * the key as `KeyboardEvent.key` names it, and its modifiers.
 */
export interface SurfaceChord {
  readonly key: string;
  readonly alsoKeys?: readonly string[];
  readonly mod?: true;
  readonly alt?: true;
}

/**
 * **A command of the surface's own** (an extra hook, ADR-0046): Ctrl+1…7, Make
 * Dual Dialogue, Remove Page Break. It *adds* to the Editor's general jobs and
 * never replaces one: the Editor answers its key, offers it on the paper's
 * right-click menu, greys it out where it would do nothing, and runs it.
 *
 * **Its key is the surface's** (ADR-0046, amended 2026-12-01): declared to the
 * application's one registry of keys at a level of its own, the surface's —
 * listed in Settings ▸ Hotkeys under the surface's name, and every one the
 * writer's to rebind there, as every declared key is (ADR-0045, amended
 * 2026-12-01). Answered only while the Editor is on screen, so it clashes only
 * with the Editor's keys and the application's own.
 */
export interface SurfaceCommand {
  /** Stable: the writer's own keys for it are kept under this id in their settings. */
  readonly id: string;
  readonly label: string;
  /** Its own key, before the writer changes any. A command without one is offered on the right-click menu only. */
  readonly chord?: SurfaceChord;
  /** The paper's right-click menu that offers it; a `contextual` group is drawn only where one of its commands is available. */
  readonly context?: { readonly group: string; readonly contextual?: true };
  /** Whether running it at `at` would do anything; absent means always. Never asked of a locked draft. */
  readonly available?: (state: EditorState, at: number) => boolean;
  /** Do it at `at` (the caret, unless a menu says where). */
  readonly run: (at: number) => Command;
}

/** An element type, as the Editor lists and steps through them. */
export interface SurfaceElementType {
  /** As the model and the stylesheet name it: `scene-heading`. */
  readonly id: string;
  /** What the side panel and the Hotkeys lists call it: `Scene Heading`. */
  readonly label: string;
}

/** What a seam between two sheets shows (ADR-0033): the Editor draws it, the surface says what is in it. */
export interface Seam {
  /** The 1-based page that begins after the seam; 0 for a sheet with no number. */
  readonly page: number;
  /** The manuscript element the seam falls in, or before (blank lines not counted). */
  readonly elementIndex: number;
  /** Offset into that element's text where the next sheet's text begins; 0 between elements. */
  readonly offset: number;
  /** Rows of the sheet below its last line, which the seam fills to reach the sheet's foot. */
  readonly rowsLeft: number;
  /** A speech is closed at the foot (`(MORE)`). */
  readonly more: boolean;
  /** The speech reopened at the head of the next sheet (`CHARACTER (CONT'D)`). */
  readonly contd?: string;
}

/** An offer to finish what is being typed, as the Editor draws it. */
export interface OfferDrawing {
  /** The rest of the choice the writer is on, to ghost after the caret. */
  readonly ghost: string;
  readonly choices: readonly string[];
  readonly selected: number;
  /**
   * Take the choice at this place in the list, as Tab takes the lit one: what
   * a click on it does. An addition (2026-12-02): `SURFACE_VERSION` stays 1.
   */
  readonly choose?: (at: number) => void;
}

/** A place on the window, as `EditorView.coordsAtPos` gives it. */
export interface WindowCoords {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

/** How the Editor draws an offer, and lines it up on the paper. */
export interface OfferDrawer {
  readonly draw: (drawing: OfferDrawing) => HTMLElement;
  readonly place?: ((drawn: HTMLElement, start: () => WindowCoords | undefined) => void) | undefined;
}

/** One place Find found the query. */
export interface FoundText {
  /** Document positions of the first character matched, and just past the last. */
  readonly from: number;
  readonly to: number;
  /** The element's whole text, and where in it the match starts and how long it is. */
  readonly text: string;
  readonly offset: number;
  readonly length: number;
  /** Which manuscript element, blank lines not counted: its page is the Editor's to say. */
  readonly manuscriptElement: number;
}

export interface Findings {
  readonly total: number;
  /** The first of them, as many as are shown. */
  readonly matches: readonly FoundText[];
}

/**
 * **A search command the surface offers** (ADR-0046, amended 2026-12-05): a
 * short prefix and a colon at the start of Search's box, and the rest of the
 * box found the command's way. The Editor offers its own general ones beside
 * these (`pg:` to a page, `cm:` in comments), reads the combined list, and
 * draws the hint; a surface only says what its own find. One entry a command.
 */
export interface SurfaceSearchCommand {
  /** What is typed before the colon: `ac`. Lower case letters, and not one of the Editor's own (`pg`, `cm`). */
  readonly prefix: string;
  /** What Search says while it is typed: `Action lines`. */
  readonly label: string;
  /**
   * A kind of named thing (`Surface.names.kinds`, by id) whose names the
   * command's first words name: `by:` names a `character`. The Editor reads
   * the name off the front by the longest one on that list, and offers the
   * list's names as they are typed.
   */
  readonly names?: string;
  /** Every place the query is, the command's way, in reading order; `named` is the name read, for a command with `names`. */
  find(doc: EditorNode, query: string, named?: string): Findings;
}

/** The dictionary, as the application sees it (ADR-0032): `toolbox.spelling`. */
export interface SpellEngine {
  misspelled(words: readonly string[]): Promise<readonly string[]>;
  suggest(word: string): Promise<readonly string[]>;
  addWord(word: string): Promise<boolean>;
  removeWord(word: string): Promise<boolean>;
}

/** One underlined word. */
export interface SpellIssue {
  readonly word: string;
  readonly from: number;
  readonly to: number;
}

/**
 * **The spelling pass on the paper** (ADR-0032), as the surface builds it:
 * the dictionary is the toolbox's; which text is checked is the surface's.
 * What the Editor and the session ask of it.
 */
export interface SurfaceSpellcheck {
  readonly plugin: Plugin;
  isOn(state: EditorState): boolean;
  toggle(view: EditorView): boolean;
  setOn(view: EditorView, on: boolean): void;
  refresh(view: EditorView): void;
  flush(view: EditorView): Promise<void>;
  issueAt(state: EditorState, position: number): SpellIssue | undefined;
  issues(state: EditorState): SpellIssue[];
  suggestionsAt(state: EditorState, position: number): Promise<readonly { readonly text: string }[]>;
  replaceWord(view: EditorView, issue: SpellIssue, text: string): void;
  addToDictionary(view: EditorView, word: string): Promise<boolean>;
  removeFromDictionary(view: EditorView, word: string): Promise<void>;
}

/** A comment as its card draws it (ADR-0018). */
export interface CardComment {
  readonly id: string;
  readonly remark: string;
  /** Where the words it is about are in the document now. */
  readonly start: number;
  readonly end: number;
  /** Lit: its card at full strength, its words more strongly tinted. */
  readonly active: boolean;
  /** Not in the document yet: an empty card the writer has just opened. */
  readonly draft: boolean;
}

/** A named thing's kind, as the surface declares it: what the toolbox keeps, and what the Editor's menu item and dialog call it. */
export interface SurfaceNameKind<K extends string = string> extends NamedKind<K> {
  /** The menu item and the dialog's title: `Character List`. */
  readonly title: string;
  /** One of them, in the dialog's words: `character`. */
  readonly noun: string;
  /**
   * Whether the Edit menu has a list of this kind, to add to and remove from.
   * Absent is yes. The screenplay's whole scene headings say no (ADR-0046,
   * amended 2026-12-02). An addition: `SURFACE_VERSION` stays 1.
   */
  readonly listed?: boolean;
}

/** A caret place, as the toolbox's place memory keeps it: a few named whole numbers. */
export type SurfaceCaretPlace = Readonly<Record<string, number>>;

/** The title page, as its extra hook opens it: a dialog of the surface's own, in the Editor's frame. */
export interface TitlePageHook {
  /**
   * Open Edit Title Page or View Title Page over the paper. Saving is one
   * transaction the Editor dispatches, so autosave and Undo see it as any edit.
   */
  readonly open: (
    into: HTMLElement,
    options: {
      /** The editing state now: the title page is read from it, and saved against it. */
      readonly state: () => EditorState;
      readonly save: (transaction: Transaction) => void;
      readonly closed: () => void;
      readonly opensOn: "edit" | "view";
    },
  ) => void;
}

/** What was put right as a file was brought in (ADR-0020): each normalisation and how often, never a zero. */
export interface BroughtInReport {
  readonly applied: readonly { readonly kind: string; readonly count: number }[];
}

/**
 * **The project's files, as the surface reads and writes them** (the toolbox
 * survey, 1i): the parts the project layer asks for. Added 2026-12-02; the
 * contract's version stays 1, as an addition.
 */
export interface SurfaceProject<Manuscript> {
  /**
   * A manuscript Write-ist wrote, read **exactly as it is** — nothing put
   * right — as a project is opened (`openProject`). Rejects nothing: a file
   * that will not read was refused before this, by the disk.
   */
  open(bytes: Uint8Array): Manuscript;
  /**
   * Bytes from outside — a file imported, or the manuscript changed by
   * another program and loaded in place of the one on screen — with the
   * surface's normalisations applied, and what they were (ADR-0020).
   */
  bringIn(bytes: Uint8Array): { readonly manuscript: Manuscript; readonly report: BroughtInReport };
  /** A new project's manuscript, titled as the writer typed it (one line), as bytes to write. */
  blank(title: string): Uint8Array;
  /** The title a manuscript gives itself, to name an imported project by, if it has one. */
  titleOf(manuscript: Manuscript): string | undefined;
  /** What the ledger records of a day (ADR-0017): the manuscript's words and pages, as they were always counted. */
  ledgerCounts(manuscript: Manuscript): { readonly words: number; readonly pages: number };
  /** The files Import takes, as its file chooser lists them. */
  readonly importFiles: { readonly name: string; readonly extensions: readonly string[] };
  /** Save a Copy's file, as its save dialog offers it: its title, the kind of file, and its extension. */
  readonly copyFiles: { readonly title: string; readonly name: string; readonly extension: string };
  /**
   * The formatting a project of this surface keeps (`details.md`), as
   * Settings ▸ New Project Defaults offers it under the surface's name — as a
   * workspace declares its settings. In the order drawn.
   */
  readonly formattingChoices: readonly FormattingChoice[];
}

/**
 * **One formatting choice a surface offers** (the toolbox survey, 1i): a
 * switch, or a choice of whole numbers. `setting` is the name it is kept
 * under in Settings' New Project Defaults; `id` names its control.
 */
export type FormattingChoice =
  | { readonly kind: "switch"; readonly id: string; readonly setting: string; readonly label: string }
  | { readonly kind: "choice"; readonly id: string; readonly setting: string; readonly label: string; readonly values: readonly number[] };

/**
 * **A surface**: a plain object the Editor is handed, holding every part
 * below. `Types` names what its parts pass between each other.
 */
export interface Surface<Types extends SurfaceTypes = SurfaceTypes> {
  /** Which `SURFACE_VERSION` it was written against. */
  readonly version: number;
  /** Who it is: `screenplay`. */
  readonly id: string;
  /** Its name, as the writer reads it: `Screenplay` — Settings ▸ Hotkeys lists its keys under it. */
  readonly name: string;
  /** The project formats it runs (`project.md`'s `Format`): the Editor picks a surface by them. */
  readonly formats: readonly string[];
  /** Its manuscript's file in the bundle: `manuscript.fountain`. */
  readonly file: string;

  // --- Reading and writing --------------------------------------------------
  /** Bytes to a manuscript, as a file is read (the round trip, ADR-0019). */
  read(bytes: Uint8Array): Types["manuscript"];
  /** A manuscript to bytes, as the save routine writes it: the file's every byte. */
  write(manuscript: Types["manuscript"]): Uint8Array;

  // --- The project's files (added 2026-12-02, the toolbox survey, 1i) --------
  /**
   * What the project layer asks of the surface — opening, saving, the ledger,
   * New Project, Import and Save a Copy — so none of it reads a format
   * itself. **The safe save does not move**: writing whole or not at all,
   * the comparison with the disk and the copy kept beside a manuscript changed
   * elsewhere stay the application's (`safe-save.ts`, ADR-0008, ADR-0028,
   * ADR-0031). Only which bytes mean what is asked here.
   */
  readonly project: SurfaceProject<Types["manuscript"]>;

  // --- Elements and keys ----------------------------------------------------
  readonly editing: {
    /**
     * The editing state a writer types into: the surface's schema, its Tab and
     * Enter (what they step between is its own), its marks' keys and its
     * plugins, with the Editor's autocomplete drawing, spelling pass and undo.
     */
    stateFor(
      manuscript: Types["manuscript"],
      options: {
        readonly autocomplete: OfferDrawer & { readonly names: () => Types["names"] };
        readonly spellcheck: Types["spellcheck"];
        readonly undo: { readonly undo: Command; readonly redo: Command };
      },
    ): EditorState;
    /** The manuscript as the writer has it now, from the editing state's document. */
    manuscriptOf(doc: EditorNode): Types["manuscript"];
  };
  readonly elements: {
    /** Every element type, in the side panel's order: the ones Ctrl+1…7 set. */
    readonly numbered: readonly SurfaceElementType[];
    /** The types Tab steps through, in order (View ▸ Hotkeys draws the loop). */
    readonly tabOrder: readonly string[];
    /** The element type the caret is in, if it is in one. */
    typeAt(state: EditorState): string | undefined;
    /** Make the caret's element this type, as Tab or Ctrl+1…7 does. */
    setType(type: string): Command;
    /** The marks the side panel's Bold, Italic and Underline toggle, by name. */
    toggleMark(mark: "bold" | "italic" | "underline"): Command;
  };
  /** The surface's own commands and their keys: an extra hook (above). */
  readonly commands: readonly SurfaceCommand[];

  // --- Styling and pagination -----------------------------------------------
  readonly paper: {
    /** The project's formatting when it never chose. */
    readonly defaultFormatting: Types["formatting"];
    /** Attributes on the paper that the stylesheet draws the formatting by. */
    attributes(formatting: Types["formatting"]): Record<string, string>;
    /** Node views for what is in the document and not on the paper (the title page). */
    readonly nodeViews: Readonly<Record<string, NodeViewConstructor>>;
    /** Where pages break. `previous` and `at` let an edit re-pack from the page it changed. */
    layout(manuscript: Types["manuscript"], previous: Types["layout"] | undefined, at: number | undefined, formatting: Types["formatting"] | undefined): Types["layout"];
    /**
     * The seams, as decorations, drawn by the Editor's `drawSeam`: never in the
     * document. `previous`, the last set moved through the edit, is answered
     * back when nothing it draws has changed, so the view redraws nothing.
     */
    seams(doc: EditorNode, laid: Types["layout"], drawSeam: (seam: Seam) => HTMLElement, previous?: DecorationSet): DecorationSet;
    /** The manuscript element the position is in (blank lines not counted), for its page. */
    elementAt(doc: EditorNode, at: number): number | undefined;
    /** A point of the window found inside something the surface draws its own way (a page break), where the caret should go. */
    pointedAt(doc: EditorNode, found: { readonly pos: number; readonly inside: number }): number;
  };

  // --- Counts ---------------------------------------------------------------
  readonly counts: {
    /** The words in the manuscript, as the pills and the goals count them (ADR-0040). */
    words(doc: EditorNode): number;
    /**
     * The counts pill's words: the page the caret is on, the pages, the words.
     * With words selected, the Editor asks it again with the selection's
     * words in the total's place (2026-12-03).
     */
    text(page: number, pages: number, words: number): string;
    /**
     * The words between two positions, by the rule `words` counts by: what
     * the counts pill says, in the total's place, while words are selected.
     * Asked only when the selection changes and is not empty, never on the
     * typing path. Optional: a surface without it shows no selection's count.
     * Added 2026-12-03 (pre-MVP polish); an addition, so `SURFACE_VERSION`
     * stays 1.
     */
    selectedWords?(doc: EditorNode, from: number, to: number): number;
    /** The page the caret is on, from a layout and the element it is in. */
    pageAt(laid: Types["layout"], element: number | undefined): number;
    /** The pages the manuscript prints as, for Export As's page range. */
    printedPages(manuscript: Types["manuscript"], formatting: Types["formatting"]): number;
  };

  // --- Named things ---------------------------------------------------------
  readonly names: {
    /** Its kinds (ADR-0046): what the toolbox's lists keep, and what the Edit menu and the dialog call each. */
    readonly kinds: readonly SurfaceNameKind<Types["kind"]>[];
    /** What the writer did by hand when there is no names file to say: nothing. */
    readonly nothingByHand: ByHand<Types["kind"]>;
    /** The lists, read afresh from a document and what the writer did by hand. */
    listsOf(doc: EditorNode, byHand: ByHand<Types["kind"]>): Types["names"];
    /** What the writer did by hand, as the lists hold it — the only copy there is — for the names file. */
    byHandOf(lists: Types["names"]): ByHand<Types["kind"]>;
    /** Bring the lists up to date across an edit, by the elements it changed. */
    sync(lists: Types["names"], before: EditorNode, after: EditorNode): void;
    /**
     * **The reader**: the line holding `position` — where it begins — and
     * what it names, if anything. `undefined` when the position is in no line.
     */
    lineAt(doc: EditorNode, position: number): { readonly start: number; readonly named: { readonly kind: string; readonly name: string } | undefined } | undefined;
  };

  // --- Jump to --------------------------------------------------------------
  readonly jumpTo: {
    /** What the panel is called: `Scenes`. */
    readonly title: string;
    /** Whether an element of this type starts a range: a scene heading. */
    startsRange(type: string): boolean;
  };

  // --- Comments and marks ---------------------------------------------------
  readonly comments: {
    /** Its comment delimiters (`src/comments.ts`). */
    readonly syntax: CommentSyntax;
    /** The range a new comment at `at` would cover, if one may go there. */
    range(state: EditorState, at?: number): { readonly start: number; readonly end: number } | undefined;
    /** Take every comment out of the document: one transaction, or `null` when there are none. */
    clear(state: EditorState): Transaction | null;
    /** The comments as their cards draw them. */
    shown(state: EditorState): readonly CardComment[];
    /** The comment whose card is lit, if one is. */
    active(state: EditorState): string | undefined;
    /** Light a comment's card, or none. */
    activate(state: EditorState, id: string | undefined): Transaction;
    /** A new comment's draft over the selection, or the caret's line. */
    start(state: EditorState): Transaction | null;
    /** The draft given its remark, or taken away when the remark is empty. */
    finishDraft(state: EditorState, typed: string): Transaction | null;
    setRemark(state: EditorState, id: string, typed: string): Transaction | null;
    resolve(state: EditorState, id: string): Transaction | null;
    /** The id a comment being written has until it is finished. */
    readonly draftId: string;
  };

  // --- Export formats -------------------------------------------------------
  readonly exports: {
    /** The formats Export As offers, the first chosen to begin with. */
    readonly formats: readonly ExportFormat[];
    /** What is wrong with a page range, in the writer's words, or nothing. */
    rangeProblem(range: { readonly from: number; readonly to: number }, total: number): string | undefined;
  };

  // --- Spellcheck, find, caret place and paste -------------------------------
  /** The spelling pass, checking the text the surface says is checked. */
  spellcheck(options: { readonly engine: SpellEngine; readonly pause: number }): Types["spellcheck"];
  /** Every place the query is in the visible text, in reading order. */
  find(doc: EditorNode, query: string): Findings;
  /**
   * Its search commands (ADR-0046, amended 2026-12-05): filters on its own
   * element types, and anything else only it can read. Optional, and an
   * addition: `SURFACE_VERSION` stays 1. Without it, Search has the Editor's
   * general commands only.
   */
  readonly search?: { readonly commands: readonly SurfaceSearchCommand[] };
  readonly caretPlace: {
    /** Where the caret is, as the place memory keeps it. */
    of(doc: EditorNode, head: number): SurfaceCaretPlace | undefined;
    /** A kept place, read back; `undefined` when it is not one. */
    from(kept: Readonly<Record<string, number | string>> | undefined): SurfaceCaretPlace | undefined;
    /** The caret at a kept place, if it is still in this manuscript. */
    select(doc: EditorNode, place: SurfaceCaretPlace): Selection | undefined;
  };
  /** Pasted text into elements, at the selection. */
  paste(view: EditorView, incoming: { readonly text: string; readonly html?: string }): boolean;

  // --- Extra hooks, optional ------------------------------------------------
  readonly hooks: {
    /** A title page of its own, edited and viewed in a dialog, never on the paper. */
    readonly titlePage?: TitlePageHook;
  };
}
