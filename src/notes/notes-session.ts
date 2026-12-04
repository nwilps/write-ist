/**
 * One note open for writing, with no window: the editing state, its undo
 * history, the word count, the spelling pass, and its file (`notes/Ideas.md`;
 * the folder is `notes-folder.ts`'s). Each open tab in Notes is one of these,
 * so each note keeps its own undo history and saves on its own.
 *
 * The Notes workspace (`app/src/workspaces/notes/`) mounts a view over this and
 * hands it each transaction, the way the Editor does over its manuscript
 * session; everything that decides anything is here, where a test can reach
 * it without a window.
 *
 * Saving is the shared workspace-file session's (`workspace-file.ts`): after a
 * pause, on switching away, on leaving Notes for another workspace and on
 * closing — never over a file that could not be read, and quietly when the
 * file changed elsewhere (ADR-0028, ADR-0031).
 */
import { history, redo as redoCommand, undo as undoCommand } from "prosemirror-history";
import { EditorState, TextSelection, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import type { Project } from "../project/bundle.ts";
import type { FileSaveState, WorkspaceFileRead } from "../project/workspace-file.ts";
import type { WorkspaceFiles } from "../project/workspace-files.ts";
import { message } from "../message.ts";
import { plainSpelling, type PlainSpellEngine } from "../spelling/plain.ts";
import { SELECTION_LABEL, type StatusAside } from "../status-aside.ts";
import { docOf, offsetOf, positionOf, textOf, wordsOf } from "./text.ts";

export interface NotesSessionPorts {
  /**
   * Notes' files (`toolbox.files`, ADR-0045): the note is opened through
   * them, so its saving — safe, automatic, quiet about outside changes — is
   * the toolbox's.
   */
  readonly files: Pick<WorkspaceFiles, "open">;
  /** The note's path in the project's folder (`notePath`). Plain text, exactly as typed. */
  readonly file: string;
  readonly report: (trouble: string) => void;
  /** This note's save state; Notes puts every open note's together for the save pill. */
  readonly setSaved: (state: FileSaveState) => void;
  /** The counts pill: Notes' words, or a selection's in their place, `aside` saying so (2026-12-03). */
  readonly setStatus: (text: string, aside?: StatusAside) => void;
  /**
   * Whether a selection in the note is still shown: the keys in the note
   * (2026-12-03). When they leave, the highlight goes and the total comes
   * back, though the selection is kept. Asked only when there is a
   * selection. Left out, a selection is always shown.
   */
  readonly selectionShown?: () => boolean;
  /** The spellcheck pill, shown while the pass is on. */
  readonly setSpellcheck: (on: boolean) => void;
  /** The dictionary (`toolbox.spelling`). Without one, spellcheck cannot be turned on. */
  readonly spellEngine?: PlainSpellEngine | undefined;
  /**
   * The state was replaced from outside the view — the file changed elsewhere
   * and was loaded — or the spelling pass has new lines to draw.
   */
  readonly redraw: () => void;
}

/** A misspelt word in the document, by position. */
export interface NotesMisspelling {
  readonly word: string;
  readonly from: number;
  readonly to: number;
}

export interface NotesSession {
  readonly state: EditorState;
  /** Hand the session a transaction; the view is then told the new state. */
  readonly apply: (transaction: Transaction) => void;
  /** The text as the file will hold it. */
  readonly text: () => string;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  /** Say the count again: the keys came to the note or left it (2026-12-03). */
  readonly showWords: () => void;
  /** The selection as character offsets in the text, for keeping the writer's place. */
  readonly caret: () => { readonly anchor: number; readonly head: number };
  /** Put the selection at character offsets in the text, clamped to it. */
  readonly select: (anchor: number, head: number) => void;
  /** The wavy lines under misspelt words, while the pass is on. */
  readonly decorations: () => DecorationSet;
  readonly spelling: {
    readonly available: () => boolean;
    readonly isOn: () => boolean;
    readonly toggle: () => Promise<void>;
    /** The misspelt word at a document position, if the pass is on and has marked one there. */
    readonly at: (position: number) => NotesMisspelling | undefined;
    readonly suggestions: (word: string) => Promise<readonly string[]>;
    readonly replace: (misspelling: NotesMisspelling, text: string) => void;
    readonly addToDictionary: (word: string) => Promise<void>;
  };
  readonly unsaved: () => boolean;
  readonly save: () => Promise<void>;
  readonly leave: () => Promise<boolean>;
  /** Resolves when the save under way, if any, has landed or failed (`WorkspaceFileSession.settled`). */
  readonly settled: () => Promise<void>;
  readonly relocate: (move: () => Promise<Project>) => Promise<Project>;
  /** Move the note's file to `to` between saves, never over another, and go on saving there (`OpenFile.moveTo`). */
  readonly moveTo: (to: string) => Promise<string>;
  readonly file: () => string;
  /** Stop saving this note, for good: it is being deleted (`WorkspaceFileSession.discard`). */
  readonly discard: () => void;
  readonly project: () => Project;
}

const stateFor = (text: string): EditorState => EditorState.create({ doc: docOf(text), plugins: [history()] });

/** Open a session over notes that have been read (`readWorkspaceFile`). */
export function notesSession(ports: NotesSessionPorts, read: WorkspaceFileRead): NotesSession {
  let state = stateFor(read.text);
  let text = read.text;

  // The note's words, counted when the text changes; and with words
  // selected, theirs in the total's place (2026-12-03), counted only when the
  // selection changes and is not empty, never on a keystroke.
  const withCommas = new Intl.NumberFormat("en-US");
  let words = wordsOf(text);
  const showWords = (): void => {
    const { from, to, empty } = state.selection;
    const total = `w. ${withCommas.format(words)}`;
    if (empty || ports.selectionShown?.() === false) ports.setStatus(total);
    else ports.setStatus(`w. ${withCommas.format(wordsOf(state.doc.textBetween(from, to, "\n")))}`, { label: SELECTION_LABEL, holds: total });
  };
  const countWords = (): void => {
    words = wordsOf(text);
    showWords();
  };

  // Drawn again only when the document or a verdict changes, not on every caret move.
  let drawn: { doc: EditorState["doc"]; verdicts: number; set: DecorationSet } | undefined;
  let verdicts = 0;
  const spelling = ports.spellEngine === undefined
    ? undefined
    : plainSpelling(ports.spellEngine, () => {
        verdicts += 1;
        ports.setSpellcheck(spelling?.isOn() === true);
        ports.redraw();
      });

  const misspellings = (): NotesMisspelling[] => {
    if (spelling === undefined || !spelling.isOn()) return [];
    const found: NotesMisspelling[] = [];
    let start = 1;
    state.doc.forEach((line) => {
      for (const word of spelling.misspelt(line.textContent)) {
        found.push({ word: word.word, from: start + word.start, to: start + word.end });
      }
      start += line.content.size + 2;
    });
    return found;
  };

  const file = ports.files.open(
    ports.file,
    {
      noun: "your notes",
      text: () => text,
      reload: (found) => {
        // The caret stays where it was in the text, as near as the new text allows.
        const { anchor, head } = caret();
        state = stateFor(found);
        text = found;
        select(anchor, head);
        countWords();
        void spelling?.edited(text);
        ports.redraw();
      },
      setSaved: ports.setSaved,
    },
    read,
  );

  const apply = (transaction: Transaction): void => {
    const had = state.selection;
    state = state.apply(transaction);
    if (!transaction.docChanged) {
      // A selection made, changed or let go.
      if (!state.selection.eq(had)) showWords();
      return;
    }
    text = textOf(state.doc);
    file.changed();
    countWords();
    void spelling?.edited(text);
  };
  const run = (command: typeof undoCommand): boolean => command(state, apply);
  const caret = (): { anchor: number; head: number } => ({
    anchor: offsetOf(state.doc, state.selection.anchor),
    head: offsetOf(state.doc, state.selection.head),
  });
  const select = (anchor: number, head: number): void => {
    const doc = state.doc;
    state = state.apply(state.tr.setSelection(TextSelection.create(doc, positionOf(doc, anchor), positionOf(doc, head))));
    showWords();
  };

  showWords();

  return {
    get state() {
      return state;
    },
    apply,
    showWords,
    text: () => text,
    undo: () => run(undoCommand),
    redo: () => run(redoCommand),
    caret,
    select,
    decorations: () => {
      if (drawn !== undefined && drawn.doc === state.doc && drawn.verdicts === verdicts) return drawn.set;
      const set = DecorationSet.create(
        state.doc,
        misspellings().map((found) => Decoration.inline(found.from, found.to, { class: "spell-error" })),
      );
      drawn = { doc: state.doc, verdicts, set };
      return set;
    },
    spelling: {
      available: () => spelling !== undefined,
      isOn: () => spelling?.isOn() === true,
      toggle: async () => {
        if (spelling === undefined) return;
        const wanted = !spelling.isOn();
        ports.setSpellcheck(wanted);
        try {
          await spelling.setOn(wanted, text);
        } catch (error) {
          ports.report(`Write-ist could not check your spelling just now. Your notes are unchanged. ${message(error)}`);
        }
      },
      at: (position) => misspellings().find((found) => found.from <= position && position <= found.to),
      suggestions: (word) => spelling?.suggestions(word) ?? Promise.resolve([]),
      replace: (misspelling, replacement) => {
        // Only if the word is still there: the menu may have opened before an edit.
        if (state.doc.textBetween(misspelling.from, misspelling.to) !== misspelling.word) return;
        apply(state.tr.insertText(replacement, misspelling.from, misspelling.to));
      },
      addToDictionary: async (word) => {
        await spelling?.addToDictionary(word);
      },
    },
    unsaved: file.unsaved,
    save: file.save,
    leave: async () => {
      const left = await file.leave();
      // Closed: it stops listening to the dictionary.
      if (left) spelling?.dispose();
      return left;
    },
    settled: file.settled,
    relocate: file.relocate,
    moveTo: file.moveTo,
    file: file.file,
    discard: file.discard,
    project: () => file.project,
  };
}
