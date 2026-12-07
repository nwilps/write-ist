/**
 * The manuscript session: a project's manuscript, open for writing, with no
 * window.
 *
 * Everything that sits between a keystroke and the paper, and between the
 * paper and the disk, lives here so that one test can reach all of it:
 *
 * - **The model-to-paper pipeline.** A transaction, or a version loaded from
 *   outside, goes in; the editing state, the layout, the seams between sheets,
 *   the name lists and the counts line come out — by one path, whether the
 *   change was one keystroke or the whole manuscript (ADR-0024, ADR-0033).
 * - **Saving.** Autosave and the explicit save are one routine
 *   (`editingSession`), and the three moments ADR-0028 names reach it from here.
 * - **Leaving.** The project closes only once the last words are on disk, and
 *   the writer's day goes in the ledger on the way out (ADR-0017, ADR-0028).
 * - **The name lists by hand.** What the writer added to and removed from the
 *   lists is held in the lists and nowhere else, and written to the names file
 *   whole or not at all (ADR-0022, ADR-0025).
 *
 * What is *not* here is the window, nor any surface's format. The Editor
 * workspace gives this the ports it needs — the surface the project runs on
 * (ADR-0046), somewhere to say things, how to draw a seam, the spelling
 * engine — and draws what comes back. Everything about the format — the
 * editing state, the layout and its seams, the counts, the name lists'
 * reader — is asked of the surface; this file imports none. `test/editor/keystroke-budget.test.ts` drives the
 * same interface, so the budget is measured on the code that runs.
 *
 * ## Why the state is held here and the view is told about it
 *
 * The usual ProseMirror shape makes the view the holder of the document. It is
 * held here instead so that **the thing the save routine reads is not the
 * view**: ADR-0024 requires the manuscript to be produced by the serialiser from
 * the model, never from ProseMirror's own format and never from the DOM.
 */
import type { DecorationSet, EditorView } from "prosemirror-view";
import type { Node as EditorNode } from "prosemirror-model";
import type { Command, EditorState, Transaction } from "prosemirror-state";
import { readGoals, writeGoals } from "../goals/file.ts";
import { NO_GOALS, type Goals } from "../goals/history.ts";
import { GoalsTracker, type GoalPill, type GoalsView } from "../goals/tracker.ts";
import type { Weekday } from "../goals/day.ts";
import type { Instant } from "../instant.ts";
import { DEFAULT_PREFERENCES } from "../preferences.ts";
import { message } from "../message.ts";
import { OffPaperHistory } from "../editing/off-paper-undo.ts";
import { autosave, type Clock } from "./autosave.ts";
import type { Project } from "./bundle.ts";
import type { Filesystem } from "./filesystem.ts";
import type { Ledger } from "./ledger.ts";
import {
  readNamesFile,
  withWholeHeadings,
  writeNamesFile,
  type ListedByHand,
  type ListsByHand,
} from "./names-file.ts";
import { openProject, type ManuscriptFormat, type OpenedProject } from "./open.ts";
import type { ExportWrite } from "./export-formats.ts";
import type { formattingOf } from "./details.ts";
import type { NamedThings } from "../names/named-things.ts";
import type { OfferDrawer, OfferDrawing, PaperLayout, Seam, SpellEngine, SpellIssue, Surface, SurfaceSpellcheck } from "../surface.ts";
import { autosaved } from "./safe-save.ts";
import { SELECTION_LABEL, type StatusAside } from "../status-aside.ts";
import { editingSession } from "./save.ts";

/**
 * What a surface the session hosts passes between its parts (`SurfaceTypes`):
 * a manuscript the project layer reads and writes (`openProject`, the save
 * routine, the ledger), and formatting and lists by hand as `details.md` and
 * the names file keep them.
 */
export interface HostedTypes {
  /**
   * The manuscript, as the surface reads and writes it. The project layer
   * no longer names its type (opening, saving and the ledger ask the surface,
   * the toolbox survey, 1i); what still does is the export formats the surface
   * supplies (`ExportWrite`), so the session's surfaces share their model.
   */
  readonly manuscript: ExportWrite["document"];
  readonly formatting: ReturnType<typeof formattingOf>;
  readonly layout: PaperLayout;
  readonly names: NamedThings<string>;
  /** The kinds the names file keeps. */
  readonly kind: Exclude<keyof ListsByHand, "removed">;
  readonly spellcheck: SurfaceSpellcheck;
}

/** A surface the Editor and its session host (ADR-0046). */
export type HostedSurface = Surface<HostedTypes>;

/** Where the work stands against the disk, for the save pill. */
export type SavedState = "saved" | "unsaved" | "saving";

/**
 * The names file, as the toolbox opens it for the screenplay's kinds
 * (`toolbox.names`, ADR-0046). Without one, the session reads and writes
 * `names.txt` through its filesystem, as before — the same file, the same way.
 */
export interface SessionNamesFile {
  readonly read: () => Promise<ListsByHand>;
  /** Whole or not at all, at the project as it is now. */
  readonly write: (byHand: ListsByHand, project: Project) => Promise<void>;
}

/** What a session needs of the world. The Editor hands it what its toolbox gives: `files.disk`, the pills, `report`, the ledger. */
export interface SessionPorts<T extends HostedTypes = HostedTypes> {
  /** The surface the project runs on (ADR-0046): its format's every detail. */
  readonly surface: Surface<T>;
  readonly filesystem: Filesystem;
  /** The project as it was opened; `moveProject` is how it changes after that. */
  readonly project: Project;
  /** Trouble the writer must see, in words about their file. */
  readonly report: (trouble: string) => void;
  readonly setSaved: (state: SavedState) => void;
  /**
   * The counts line: the page the caret is on, the pages, the words — the
   * selection's, in the total's place, with `aside` saying so (2026-12-03).
   */
  readonly setStatus: (text: string, aside?: StatusAside) => void;
  /**
   * Whether a selection made on the paper is still shown: the keys in the
   * paper (2026-12-03). The editor keeps its selection when they leave — a
   * click on the desk, on chrome, into a dialog, to another workspace — but
   * the highlight goes, and so does the selection's count: the total comes
   * back. Asked only when there is a selection, so never while typing. Left
   * out, a selection is always shown.
   */
  readonly selectionShown?: () => boolean;
  /** The Goal pill: what it says, or `undefined` to hide it. */
  readonly setGoal: (pill: GoalPill | undefined) => void;
  /** The clock the day's words are dated by; a test drives it. */
  readonly instant?: Instant;
  /** The ledger, if launch managed to open it. Asked at close, not before. */
  readonly ledger: () => Ledger | undefined;
  /** ADR-0028's first moment. Answers how to stop listening. */
  readonly whenSwitchedAway: (act: () => void) => () => void;
  /** And its second: coming back, when something else may have changed the file. */
  readonly whenSwitchedBack: (act: () => void) => () => void;
  /** Our own dictionary (ADR-0032). */
  readonly spellEngine: SpellEngine;
  /** The DOM of one seam between sheets; the session has none. */
  readonly drawSeam: (seam: Seam) => HTMLElement;
  /** The DOM of an autocomplete offer. */
  readonly drawOffer: (drawing: OfferDrawing) => HTMLElement;
  /** Lines a drawn offer up on the paper (`OfferDrawer.place`); a test may leave it out. */
  readonly placeOffer?: OfferDrawer["place"];
  /** The project's own formatting (`details.md`), which the sheets are laid out with. Default: as until now. */
  readonly formatting?: T["formatting"];
  /**
   * Another application changed the manuscript and nothing was typed here, so
   * `state` is a fresh one. The view must be given it; `spellingWasOn` says
   * whether a pass was running and so needs turning on again.
   */
  readonly reloaded: (spellingWasOn: boolean) => void;
  /** Autosave's clock; a test drives it. */
  readonly autosaveClock?: Clock;
  /**
   * A locked draft, open to be read (ADR-0002): nothing the writer does
   * changes it, nothing is saved, and leaving writes nothing — not the
   * manuscript, the goals, the names or the ledger. Selections, spellcheck
   * and comments being lit still work.
   */
  readonly readOnly?: boolean;
  /** The names file through the toolbox; without it, through `filesystem`. */
  readonly namesFile?: SessionNamesFile;
  /**
   * **Lay the paper out once a frame, not once a keystroke, while a key is
   * held** (2026-12-02). `now` says whether to wait; `soon` asks for `settle`
   * to be run before the next frame is drawn — the Editor runs it, and draws
   * the paper again if it laid anything out. Meanwhile the text, the save,
   * the lists and the words are kept up at every keystroke, and the seams
   * already drawn move with the text. Without it, the paper is laid out at
   * every edit, as before.
   */
  readonly settleLater?: { readonly now: () => boolean; readonly soon: (settle: () => boolean) => void };
}

/** A line the caret is in: where it begins, and the name it gave when the caret arrived. */
interface Visit {
  readonly at: number;
  readonly was: { readonly kind: string; readonly name: string } | undefined;
}

/** What opening a project's manuscript found. */
export interface ManuscriptRead {
  readonly opened: OpenedProject<HostedTypes["manuscript"]>;
  /**
   * What the writer added to and removed from the name lists by hand, or
   * `undefined` when the names file could not be read — then the lists are
   * not changed by hand this session, and the file is not written.
   */
  /** What the names file holds; a file of only the two listed kinds is read as having no whole scene headings by hand. */
  readonly namesByHand: ListedByHand | ListsByHand | undefined;
  /** The project's goals, or `undefined` when the file could not be read — then it is not written. */
  readonly goals: Goals | undefined;
}

/**
 * Read the manuscript and the names file. A manuscript that cannot be read
 * rejects, and nothing has been written. A names file that cannot be read is
 * said and **not overwritten**: adding and removing names is refused for this
 * session.
 */
export async function readManuscript(
  filesystem: Filesystem,
  project: Project,
  format: ManuscriptFormat<HostedTypes["manuscript"]>,
  report: (trouble: string) => void,
  file?: string,
  namesFile?: Pick<SessionNamesFile, "read">,
): Promise<ManuscriptRead> {
  const opened = await openProject(filesystem, project, format, file);
  let namesByHand: ListsByHand | undefined;
  try {
    // The names file keeps the two listed kinds; whole scene headings have nothing by hand.
    namesByHand = await (namesFile === undefined
      ? readNamesFile(filesystem, project).then(withWholeHeadings)
      : namesFile.read());
  } catch (error) {
    report(
      `Write-ist could not read this project's character and location lists, so it will not change them. ` +
        `Your screenplay is not affected. ${message(error)}`,
    );
  }
  // The same rule for the goals file (ADR-0008 rule 3): said, and not overwritten.
  let goals: Goals | undefined;
  try {
    goals = await readGoals(filesystem, project);
  } catch (error) {
    report(
      `Write-ist could not read this project's goals, so it will not change them. ` +
        `Your screenplay is not affected. ${message(error)}`,
    );
  }
  return { opened, namesByHand, goals };
}

export interface ManuscriptSession<T extends HostedTypes = HostedTypes> {
  /** The editing state. Replaced on every transaction; the view is told, never the holder. */
  readonly state: EditorState;
  /** Where each sheet ends, and the pairs of dual dialogue (never in the document). */
  readonly seams: DecorationSet;
  readonly layout: T["layout"];
  /** The surface's name lists (character and location), with what the writer added and removed by hand. */
  readonly names: T["names"];
  /** Underlining misspelt words. The session builds it; the view is turned on by the Editor. */
  readonly spellcheck: T["spellcheck"];
  /** The manuscript as the writer has it now, from the model. */
  readonly manuscript: () => T["manuscript"];
  /**
   * Apply what the writer did. Everything that follows from it happens before
   * this returns — but for laying the paper out, which waits for the frame
   * while a key is held (`SessionPorts.settleLater`).
   */
  readonly apply: (transaction: Transaction) => void;
  /** Lay the paper out now, if an edit is waiting for it. Answers whether one was. */
  readonly settle: () => boolean;
  readonly unsaved: () => boolean;
  /** Save now (a Ctrl+S). Never rejects: trouble is reported. */
  readonly save: () => Promise<void>;
  /** Say the counts line again. */
  readonly showCounts: () => void;
  /** Say the Goal pill again (the day may have turned over). */
  readonly showGoal: () => void;
  /** The goals as the dialog draws them. */
  readonly goalsView: () => GoalsView;
  /** Turn the daily goal on (a number of words) or off, and choose the counted weekdays. */
  readonly setDailyGoal: (goal: number | undefined, weekdays: readonly Weekday[]) => boolean;
  /** Start a sprint; `false` for a target that is not allowed. */
  readonly startSprint: (target: number) => boolean;
  readonly endSprint: () => void;
  /**
   * Finish and let go: the last save, then the ledger. Answers `false` — and
   * says why — when the save failed, in which case nothing has been let go of.
   *
   * `quiet` is for moving to another draft rather than closing the project:
   * the day is still recorded, but a ledger that is not there or will not
   * take it is left for closing to say, rather than said at every move.
   */
  readonly leave: (options?: { readonly quiet?: boolean }) => Promise<boolean>;
  /**
   * Rename the project under the open manuscript: run `move`, which moves its
   * folder, once nothing is being written into that folder, and write there
   * from then on. Answers the project as it now is. The manuscript, the caret
   * and the undo history are not touched, and unsaved typing stays unsaved
   * until the next save puts it in the new place.
   */
  readonly moveProject: (move: () => Promise<Project>) => Promise<Project>;
  /** The project as this session writes it now: where a rename moved it, from the moment it did. */
  readonly project: Project;
  /**
   * Resolves when every change to the name lists so far has been written, every
   * change to the dictionary made, and any goals write under way landed (or has
   * failed, and been said).
   */
  readonly settled: () => Promise<void>;
  /**
   * The names on a list now (Edit ▸ Character List, Location List), by name:
   * every one the script uses or the writer added, without any they removed.
   * What autocomplete offers.
   */
  readonly nameList: (kind: string) => readonly string[];
  /**
   * The writer adds a name to a list: on it, and offered by autocomplete, at
   * once, and written to the names file. Answers whether it was added — never
   * when the names file could not be read.
   */
  readonly addName: (kind: string, name: string) => boolean;
  /**
   * The writer removes a name from a list: deleted from it, so autocomplete
   * stops offering it, and written to the names file. It comes back as soon as
   * it is typed as a new cue or heading and the caret leaves the line
   * (`NameLists.typed`) — never from the uses already in the script. The
   * manuscript is not touched, and nothing is said.
   */
  readonly removeName: (kind: string, name: string) => boolean;
  /**
   * Add to Dictionary on a flagged word: the writer's dictionary and nothing
   * else. The character and location lists are not touched — a cue's name
   * added here is a dictionary word, not a name on a list (Noah, 2026-11-22).
   * Spellcheck is redrawn after.
   *
   * One undo step, in order with the typing around it, that changes no text:
   * Undo takes the word back out if it was new to the dictionary, and Redo
   * puts it back. Resolves once the dictionary has answered.
   */
  readonly addToDictionary: (view: EditorView, issue: SpellIssue) => Promise<void>;
  /** Undo: the last text step or Add to Dictionary, whichever came last. What Ctrl+Z runs. */
  readonly undo: Command;
  /** Redo: the reverse of `undo`. What Ctrl+Shift+Z and Ctrl+Y run. */
  readonly redo: Command;
}

export function manuscriptSession<T extends HostedTypes>(ports: SessionPorts<T>, read: ManuscriptRead): ManuscriptSession<T> {
  const { opened } = read;
  const { surface } = ports;
  // The same surface, read as one whose kinds are the names file's: what the
  // writer did by hand is written to `names.txt` and read back from it. `T`
  // extends `HostedTypes`, so this is the one surface; TypeScript cannot see
  // that through a type parameter, hence the cast.
  const hosted = surface as unknown as HostedSurface;
  const { editing, paper, counts } = surface;
  let state: EditorState;
  let laid: T["layout"];
  let seams: DecorationSet;
  let names: T["names"];

  const spellcheck = surface.spellcheck({ engine: ports.spellEngine, pause: DEFAULT_PREFERENCES.spellcheckPauseMs });
  // The name lists are replaced when a manuscript is reloaded, hence a getter.
  const autocomplete = { names: () => names, draw: ports.drawOffer, place: ports.placeOffer };
  // Add to Dictionary's undo steps, which sit among the text's (`off-paper-undo.ts`).
  const offPaper = new OffPaperHistory();
  const undo = { undo: offPaper.undo, redo: offPaper.redo };

  /** What the writer did by hand, as the lists hold it: the only copy there is. */
  const byHandOf = (lists: T["names"]): ListsByHand => hosted.names.byHandOf(lists);

  /** Where the line holding `position` begins, and the name it gives now, if any: the surface's reader. */
  const lineAt = (position: number): Visit | undefined => {
    const line = surface.names.lineAt(state.doc, position);
    return line === undefined ? undefined : { at: line.start, was: line.named };
  };

  // The line the caret is in, and the name it gave when the caret arrived.
  let visit: Visit | undefined;

  /**
   * The caret is leaving the line it was in, which now begins at `at`. If the
   * writer typed it to give a removed name — a new cue or heading, or one
   * changed to that name — the name is back on its list, and the names file
   * says so, quietly. A line that gave the same name when the caret arrived
   * was already in the script, so editing it brings nothing back; nor does
   * `ED` on the way to `EDWARD`, because only the line as it is left counts.
   */
  const leftLine = (from: Visit, at: number): void => {
    if (at + 1 > state.doc.content.size) return;
    const now = lineAt(at + 1)?.was;
    if (now === undefined || (from.was?.kind === now.kind && from.was.name === now.name)) return;
    if (names.typed(now.kind, now.name) && read.namesByHand !== undefined) writeNames();
  };

  /** The caret may have moved to another line: leave the one it was in, and arrive. */
  const caretMoved = (mappings: readonly Transaction["mapping"][]): void => {
    const here = lineAt(state.selection.head);
    if (visit !== undefined) {
      let mapped = { pos: visit.at, deleted: false };
      for (const mapping of mappings) {
        const next = mapping.mapResult(mapped.pos, 1);
        mapped = { pos: next.pos, deleted: mapped.deleted || next.deleted };
      }
      if (!mapped.deleted && mapped.pos === here?.at) {
        visit = { at: here.at, was: visit.was };
        return;
      }
      if (!mapped.deleted) leftLine(visit, mapped.pos);
    }
    visit = here;
  };

  /** Leave the line the caret is in without moving it (a reload, or closing), so what was typed there counts. */
  const leaveInPlace = (): void => {
    if (visit === undefined) return;
    leftLine(visit, visit.at);
    visit = lineAt(state.selection.head);
  };

  /**
   * **The one pipeline from the model to the paper.** Whatever changed the
   * state, what is drawn from it is worked out here: the lists, the layout, the
   * seams. A whole new state is read afresh; an edit is brought up to date from
   * the document it replaced, by the elements it changed — the same answer, at
   * the cost of the edit (#49, step 8).
   */
  const settle = (basis: { readonly replaced: ListsByHand } | { readonly editedFrom: EditorNode }): void => {
    const document = editing.manuscriptOf(state.doc);
    if ("replaced" in basis) {
      waiting = undefined;
      names = surface.names.listsOf(state.doc, basis.replaced);
      laid = paper.layout(document, undefined, undefined, ports.formatting);
    } else {
      laid = paper.layout(document, laid, editedFrom(basis.editedFrom), ports.formatting);
    }
    // Decorations, so they are never part of the document and never reach the file.
    // After an edit, the seams already drawn — moved with it at every
    // keystroke — are kept if nothing moved them.
    seams = paper.seams(state.doc, laid, ports.drawSeam, "replaced" in basis ? undefined : seams);
  };

  /**
   * The document the paper was last laid out from, while an edit since waits
   * to be laid out (`settleLater`); `undefined` when the paper is up to date.
   */
  let waiting: EditorNode | undefined;
  let askedToSettle = false;
  /** Lay out what is waiting. Answers whether anything was. */
  const settleWaiting = (): boolean => {
    askedToSettle = false;
    const from = waiting;
    if (from === undefined) return false;
    waiting = undefined;
    settle({ editedFrom: from });
    showCounts();
    return true;
  };

  /**
   * The element an edit begins in, which the layout is re-packed from: the
   * first place the document differs from the one it replaced, or the caret if
   * that comes first. **Not the caret alone** (2026-12-02): an Undo or Redo
   * changes the script wherever the step was, which need not be where the
   * caret is, and re-packing from the caret's sheet left every sheet above it
   * as it was — a page break taken out by Redo still drawn on the paper, or one
   * put back by Undo missing from it. `undefined`, a pack from the top, when
   * the change is not in an element (the title page).
   */
  const editedFrom = (before: EditorNode): number | undefined => {
    const head = state.selection.head;
    const differs = before.content.findDiffStart(state.doc.content);
    let at = differs === null ? head : Math.min(differs, head);
    // Between two lines: the one that begins there, or the last at the very end.
    if (state.doc.resolve(at).depth === 0) at = at < state.doc.content.size ? at + 1 : Math.max(at - 1, 0);
    return paper.elementAt(state.doc, at);
  };

  // The words in the manuscript now, held so a keystroke counts them once. The
  // change in this number across an edit is what the goals are told (ADR-0040);
  // a manuscript that is loaded sets it and tells them nothing.
  let words = 0;

  const showCounts = (): void => {
    const current = counts.pageAt(laid, paper.elementAt(state.doc, state.selection.head));
    const line = counts.text(current, laid.totalPages, words);
    // With words selected, their count in the total's place, said to be the
    // selection's, the pill held to the total's width (2026-12-03). Counted
    // only for a selection that is not empty, so typing, whose selection is a
    // caret, never counts anything here. A selection no longer shown — the
    // keys gone from the paper — is the total again.
    const { from, to, empty } = state.selection;
    if (empty || counts.selectedWords === undefined || ports.selectionShown?.() === false) {
      ports.setStatus(line);
      return;
    }
    ports.setStatus(counts.text(current, laid.totalPages, counts.selectedWords(state.doc, from, to)), { label: SELECTION_LABEL, holds: line });
  };

  state = editing.stateFor(opened.document, { autocomplete, spellcheck, undo });
  words = counts.words(state.doc);
  settle({ replaced: read.namesByHand === undefined ? hosted.names.nothingByHand : withWholeHeadings(read.namesByHand) });
  visit = lineAt(state.selection.head);

  const tracker = new GoalsTracker(read.goals ?? NO_GOALS, ports.instant === undefined ? {} : { instant: ports.instant });
  const showGoal = (): void => ports.setGoal(tracker.view(words).pill);

  const session = editingSession(ports.filesystem, opened, () => editing.manuscriptOf(state.doc), {
    // Changed elsewhere, and nothing typed here: the other version is the
    // screenplay now. A fresh state, so undo cannot walk back into the
    // version that was replaced.
    reload: (imported) => {
      const spellingWasOn = spellcheck.isOn(state);
      // A removed name typed in the line the caret is in is back first; the
      // rest stay removed, whatever the other version uses.
      leaveInPlace();
      state = editing.stateFor(imported.document, { autocomplete, spellcheck, undo });
      offPaper.clear();
      // Someone else's words are not the writer's: counting starts from them.
      words = counts.words(state.doc);
      settle({ replaced: byHandOf(names) });
      visit = lineAt(state.selection.head);
      showCounts();
      showGoal();
      ports.reloaded(spellingWasOn);
    },
    // The dated copy is already beside the manuscript. Nothing is said:
    // ADR-0031. A copy that could not be written is not here — that stops
    // the save, and is said in the words below.
    keptBoth: () => {},
  });

  // Autosave, the save pill and the last save on leaving are the safe save's
  // (`safe-save.ts`), as they are for a workspace's file; these are the words,
  // naming the manuscript by its surface ("screenplay").
  const what = surface.name.toLowerCase();
  const saving = autosaved(session, {
    report: ports.report,
    setSaved: ports.setSaved,
    words: {
      failed: (error) =>
        `Write-ist could not save your ${what}, so your last few words are only on screen. ${message(error)}`,
      unchecked: (error) =>
        `Write-ist could not check whether your ${what} was changed outside it. ` +
        `Nothing has been changed. ${message(error)}`,
      staysOpen: `This project stays open until it saves, so nothing you have written is lost.`,
    },
    ...(ports.autosaveClock === undefined ? {} : { clock: ports.autosaveClock }),
  });

  // The goals and names files sit beside the manuscript, so they take turns
  // with a rename too: neither is written while the folder is on the move.
  let besideManuscript: Promise<unknown> = Promise.resolve();
  const inFolderTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const done = besideManuscript.then(act);
    besideManuscript = done.catch(() => {});
    return done;
  };

  // The goals file (ADR-0040): written a pause after a change, like the
  // manuscript, and once more on the way out. Never over a file that could not
  // be read (`read.goals` is then undefined).
  let goalsTrouble = false;
  const writeGoalsNow = (): Promise<void> =>
    inFolderTurn(async () => {
      if (read.goals === undefined || !tracker.dirty) return;
      // Cleared before the write, so a change during it is still to be written.
      tracker.clean();
      try {
        await writeGoals(ports.filesystem, session.project, tracker.data());
        goalsTrouble = false;
      } catch (error) {
        tracker.unclean();
        throw error;
      }
    });
  const savingGoals = autosave({
    save: writeGoalsNow,
    trouble: (error) => {
      // Said once, not on every retry: it costs a chart, never a word.
      if (goalsTrouble) return;
      goalsTrouble = true;
      ports.report(
        `Write-ist could not save your writing goals. Your screenplay is not affected. ${message(error)}`,
      );
    },
    ...(ports.autosaveClock === undefined ? {} : { clock: ports.autosaveClock }),
  });

  // Switching to another application (ADR-0028), and back — which is when
  // something else is most likely to have changed the manuscript. The save
  // compares before it writes anything (#42).
  // A locked draft is never saved, so switching away has nothing to do.
  const readOnly = ports.readOnly === true;
  const stopSwitchingAway = readOnly ? () => {} : ports.whenSwitchedAway(() => void saving.save());
  const stopSwitchingBack = readOnly ? () => {} : ports.whenSwitchedBack(() => void saving.save());

  const leave = async ({ quiet = false }: { readonly quiet?: boolean } = {}): Promise<boolean> => {
    // Read, never written: there is nothing to save and no day to record.
    if (readOnly) return true;
    // Closing the project (ADR-0028), through the same routine as every
    // other save. A failure is said there, and the paper does not go.
    if (!(await saving.leave())) return false;
    // The ledger (ADR-0017): Tuesday's words and pages cannot be worked out
    // later, so they are written now, before the paper goes. A failure here
    // costs a chart, never the manuscript — so the project still leaves.
    const ledger = ports.ledger();
    if (ledger === undefined) {
      if (!quiet) {
        ports.report(
          `Write-ist could not record today's writing in the ledger. ` +
            `Your screenplay is saved. The record of your writing days did not start.`,
        );
      }
    } else {
      try {
        await ledger.recordDay(
          { id: session.project.marker.projectId, name: session.project.marker.name },
          // Counted by the surface, as the ledger always counted them (`SurfaceProject.ledgerCounts`).
          hosted.project.ledgerCounts(editing.manuscriptOf(state.doc)),
        );
      } catch (error) {
        if (!quiet) {
          ports.report(
            `Write-ist could not record today's writing in the ledger. ` +
              `Your screenplay is saved. ${message(error)}`,
          );
        }
      }
    }
    // The day's words, with the goal beside them. A failure is said and the
    // project still leaves, as with the ledger.
    await savingGoals.now();
    // A removed name typed with the caret still in its line is back too.
    leaveInPlace();
    await writingNames;
    stopSwitchingAway();
    stopSwitchingBack();
    return true;
  };

  // Adding and removing names by hand, written to the names file, whole or not
  // at all; the manuscript is not touched. A failed write is said, and the
  // change holds until the project closes.
  let writingNames: Promise<void> = Promise.resolve();
  /** The lists as they are, to the names file: whole, after any write before it. */
  const writeNames = (): void => {
    const toWrite = byHandOf(names);
    writingNames = writingNames.then(() =>
      inFolderTurn(async () => {
        try {
          if (ports.namesFile === undefined) await writeNamesFile(ports.filesystem, session.project, toWrite);
          else await ports.namesFile.write(toWrite, session.project);
        } catch (error) {
          ports.report(
            `Write-ist could not save the change to the list. It holds while this project is open. ` +
              `Your screenplay is unchanged. ${message(error)}`,
          );
        }
      }),
    );
  };
  const addName = (kind: string, name: string): boolean => {
    if (read.namesByHand === undefined || !names.add(kind, name)) return false;
    writeNames();
    return true;
  };
  const removeName = (kind: string, name: string): boolean => {
    if (read.namesByHand === undefined || !names.remove(kind, name)) return false;
    writeNames();
    return true;
  };

  // The dictionary's answers, in the order they were asked for: an undo pressed
  // before the add it undoes has been answered waits for it.
  let spelling: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const done = spelling.then(act);
    spelling = done.catch(() => {});
    return done;
  };
  const dictionaryTrouble = (error: unknown): void =>
    ports.report(`Write-ist could not change your dictionary. Your screenplay is unchanged. ${message(error)}`);

  return {
    get state() {
      return state;
    },
    get seams() {
      return seams;
    },
    get layout() {
      // Whoever reads the layout reads it up to date.
      settleWaiting();
      return laid;
    },
    get project() {
      return session.project;
    },
    get names() {
      return names;
    },
    spellcheck,
    manuscript: () => editing.manuscriptOf(state.doc),
    apply: (transaction) => {
      const was = state;
      const before = state.doc;
      // What changed is the whole apply's, not only the transaction's: a
      // plugin may append its own, as the (CONT'D) a click lets be written is.
      const applied = state.applyTransaction(transaction);
      const changes = applied.transactions.filter((each) => each.docChanged);
      const docChanged = changes.length > 0;
      // A locked draft is read, never changed: whatever asked to change it —
      // a key, a paste, a command, a card — changes nothing.
      if (readOnly && docChanged) return;
      state = applied.state;
      offPaper.applied(applied.transactions, was, state);
      if (docChanged) {
        saving.changed();
        surface.names.sync(names, before, state.doc);
        // The seams drawn move with the text at once; the layout follows,
        // now or, while a key is held, once a frame.
        for (const each of changes) seams = seams.map(each.mapping, each.doc);
        waiting ??= before;
        if (ports.settleLater?.now() === true) {
          if (!askedToSettle) {
            askedToSettle = true;
            ports.settleLater.soon(settleWaiting);
          }
        } else settleWaiting();
        const wordsBefore = words;
        words = counts.words(state.doc);
        if (words !== wordsBefore) {
          tracker.wordsChanged(words - wordsBefore);
          savingGoals.typed();
          showGoal();
        }
      }
      // Selection moves still refresh the current page; the total only
      // moves when the manuscript does. Either may take the caret out of a
      // line typed to give a removed name.
      if (docChanged || applied.transactions.some((each) => each.selectionSet)) {
        // The page the caret is on is the layout's: said when it is laid out.
        if (waiting === undefined) showCounts();
        caretMoved(changes.map((each) => each.mapping));
      }
    },
    settle: settleWaiting,
    unsaved: session.unsaved,
    save: () => (readOnly ? Promise.resolve() : saving.save()),
    showCounts,
    showGoal,
    goalsView: () => tracker.view(words),
    setDailyGoal: (goal, weekdays) => {
      const set = tracker.setDaily(goal, weekdays);
      if (set) {
        savingGoals.typed();
        showGoal();
      }
      return set;
    },
    startSprint: (target) => {
      const started = tracker.startSprint(target);
      showGoal();
      return started;
    },
    endSprint: () => {
      tracker.endSprint();
      showGoal();
    },
    leave,
    moveProject: (move) => inFolderTurn(() => session.relocate(move)),
    settled: () => Promise.all([writingNames, spelling, savingGoals.settled()]).then(() => {}),
    nameList: (kind) => names.list(kind),
    addName: (kind, name) => !readOnly && addName(kind, name),
    removeName: (kind, name) => !readOnly && removeName(kind, name),
    addToDictionary: async (view, issue) => {
      // Typing before and after stays two undo steps, with this one between.
      const step = offPaper.begin(view.state);
      view.dispatch(step.close);
      let added = false;
      try {
        added = await inTurn(() => spellcheck.addToDictionary(view, issue.word));
      } finally {
        // A word already in the dictionary is not this step's to take out.
        if (added) {
          step.record({
            undo: () => void inTurn(() => spellcheck.removeFromDictionary(view, issue.word)).catch(dictionaryTrouble),
            redo: () => void inTurn(() => spellcheck.addToDictionary(view, issue.word)).catch(dictionaryTrouble),
          });
        }
      }
    },
    undo: offPaper.undo,
    redo: offPaper.redo,
  };
}
