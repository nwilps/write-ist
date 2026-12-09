/**
 * The Editor workspace: the manuscript, on the paper, and written into (#39,
 * #41).
 *
 * `GLOSSARY.md`: *the workspace the in-progress draft is written in, running the
 * project's surface. A workspace like any other, not a frame around the
 * others.* So this is the only file in the application that knows the project
 * runs on the screenplay surface — the shell hosting it does not, which is
 * ADR-0005's seam and what `test/app/shell-knows-nothing.test.ts` holds.
 *
 * **The paper is the spike's** (`nwilps/write-ist-ng`, `spike/src/style.css`): a
 * single sheet, centred on the dark ground, at the page width and margins it
 * sets. The furniture around it is the shell's.
 *
 * ## What this file does and does not do
 *
 * It is the window's adapter over a **manuscript session**
 * (`src/project/manuscript-session.ts`). The session holds the model and
 * decides everything — the layout and seams, the name lists, saving, leaving,
 * the ledger — and is reached by tests with no window at
 * all. This file mounts the ProseMirror view, hands each transaction to the
 * session, draws what the session says to draw, and owns the dialogs and the
 * keys. What is left is the window, which is seam 4, checked by the writer
 * writing in it.
 *
 * ## Why the view is told and is not the holder
 *
 * The session holds the state, so **the thing the save routine reads is not the
 * view**: ADR-0024 and #37 both require the manuscript to be produced by the
 * serialiser from the model, *never* from ProseMirror's own format and never
 * from the DOM.
 *
 * ## Drafts
 *
 * The paper shows one draft at a time (ADR-0002, amended 2026-11-26): an open
 * one, written in, or a locked one, read and never changed. Moving between
 * them closes the paper — the open draft saved first, as on leaving — and
 * opens it again on the other file. A locked draft is said by a small pill
 * beside the workspace bar (amended 2026-11-29), never a bar across the top,
 * and nothing typed reaches it. Which draft is on the paper, every move to
 * another and what is put back when one fails are the draft desk's
 * (`src/project/draft-desk.ts`), which this is the paper of; what is on disk is
 * `src/project/drafts.ts`'s.
 *
 * ## It will not come down over a save it could not finish
 *
 * `unmount` answers whether the workspace came down, and answers `false` when
 * the last save failed. The words are still on screen and nowhere else, so
 * destroying the view would destroy them — the silent destruction ADR-0008 was
 * written from, arrived at by a different road. The session says what happened
 * beside the paper, which is still up, and the writer can try again.
 */
import { PenLine } from "lucide";
import { Selection, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { KeyRepeatPacer } from "../../../../src/editing/key-repeat.ts";
import { drawAttributesInPlace } from "../../../../src/editing/document-attributes.ts";
import { keyLogCost, keyLogEdit, keyLogNote, keyLogOn } from "../../../../src/editing/key-timing.ts";
import { exportScript } from "../../../../src/project/export-formats.ts";
import { openProject } from "../../../../src/project/open.ts";
import { GOALS_FILE, MANUSCRIPT_FILE } from "../../../../src/project/bundle.ts";
import { chosenPlaceDisk } from "../../../../src/project/workspace-files.ts";
import { DRAFTS_FOLDER, DRAFTS_INDEX, lockNames, openDraftFile, readDrafts } from "../../../../src/project/drafts.ts";
import { draftDesk, fileOnPaper, type OnPaper } from "../../../../src/project/draft-desk.ts";
import { openLockDialog } from "./lock-dialog.ts";
import { openDraftTree } from "./draft-tree-dialog.ts";
import { lockedDraftPill } from "./locked-pill.ts";
import { draftPillFor, exportDrafts } from "./draft-pill.ts";
import type { CourierPrimeFaces } from "../../../../src/pdf/render.ts";
import {
  manuscriptSession,
  readManuscript,
  type ManuscriptSession,
} from "../../../../src/project/manuscript-session.ts";
import { commandById, commandForKey, EDITOR_KEY_TABLE, keyTakenAway, runCommand, tableFor, type CommandHost } from "./commands.ts";
import { contextMenuItems } from "./context-menu-items.ts";
import { editorMenus } from "./menus.ts";
import { sidePanels } from "./panels.ts";
import { searchCommandsFor } from "./search-commands.ts";
import { HIDDEN_COMMENTS_KEY, HIDDEN_PANELS_KEY, hiddenPanelsOf, keptHiddenPanels, toggledAll, toggledOne, type PanelId } from "./panel-toggles.ts";
import { sceneHeadings } from "./scene-jump.ts";
import { commentCards, type CommentCards } from "./comment-cards.ts";
import { drawOffer, placeOffer } from "./autocomplete-draw.ts";
import { formattingOf } from "../../../../src/project/details.ts";
import type { ProjectDetails } from "../../../../src/project/details.ts";
import { formattingAttributes } from "./paper-formatting.ts";
import { openNameListDialog } from "./name-list-dialog.ts";
import { drawSheetBreak } from "./sheet-break.ts";
import { drawPaperSheets } from "./paper-sheets.ts";
import { caretFromMargins } from "./margin-click.ts";
import { centrePaper, holdCaretWhile, keepCaretRoom, measureCaretRoom, scrollCaretIntoView, scrollerOf, stopGlide } from "./caret-margin.ts";
import { centreCaretLine } from "./caret-centre.ts";
import {
  deskRoom,
  drawDeskRoom,
  measurePanelInset,
  drawPaperZoom,
  measureZoomRoom,
  paperZoomLevel,
  setPaperZoomLevel,
  zoomedIn,
  zoomedOut,
  zoomScales,
  ZOOM_DEFAULT,
} from "./paper-zoom.ts";
import { openExportDialog } from "./export-dialog.ts";
import { openGoalsDialog } from "./goals-dialog.ts";
import { tabOrderGlance } from "./keyboard-shortcuts-dialog.ts";
import { openSearch, type SearchDialog } from "./search-dialog.ts";
import {
  asksForRightClickMenu,
  chordName,
  element,
  message,
  type ContextMenu,
  type MountedWorkspace,
  type Toolbox,
  type WorkspaceManifest,
  type WorkspacePlace,
} from "../../toolbox/index.ts";
import { hotkeysOf, SURFACES, surfaceFor, type HostedSurface } from "../../surfaces/index.ts";
import type { SurfaceCaretPlace } from "../../../../src/surface.ts";

/** The project's formatting choices, as the surface defines them. */
type Formatting = HostedSurface["paper"]["defaultFormatting"];
/** How often the Goal pill looks at the clock, to notice the day has turned over. */
const GOAL_REFRESH_MS = 60_000;

export const editorWorkspace: WorkspaceManifest = {
  id: "editor",
  name: "Editor",
  // The Editor is the workspace bar's first tab, as it is in the prototype.
  key: "1",
  icon: PenLine,
  // The manuscript is written here, so a project always has it.
  alwaysOn: true,
  // What it writes (ADR-0046): the manuscript and each open draft beside it
  // (`manuscript 2a.fountain`), the locked drafts, their index, and the goals.
  // The names file is the toolbox's (`toolbox.names`).
  files: [MANUSCRIPT_FILE, openDraftFile("*"), `${DRAFTS_FOLDER}/`, DRAFTS_INDEX, GOALS_FILE],
  // The command table: listed in Settings ▸ Hotkeys and rebindable there, answered by the Editor.
  hotkeys: EDITOR_KEY_TABLE,
  // The keys of the surfaces it hosts, each at the surface's own level of the
  // registry, listed under its name (ADR-0046, amended 2026-12-01). View ▸
  // Hotkeys draws the surface's Tab order after its keys (the toolbox survey, 1f).
  surfaceHotkeys: SURFACES.map((surface) => ({ ...hotkeysOf(surface), glance: tabOrderGlance(surface) })),
  mount,
};

function mount(into: HTMLElement, toolbox: Toolbox): MountedWorkspace {
  // The surface this project runs on, from its format (ADR-0046): the Editor
  // reads its format's details from it, and from nowhere else.
  const surface = surfaceFor(toolbox.project.marker.format);
  // The command table for it: the Editor's own, and the surface's commands.
  const commands = tableFor(surface);
  // Everything the Editor uses is a grouped call on its toolbox (ADR-0045, ADR-0046).
  // The disk, scoped to the files the manifest declares: the manuscript
  // session, the drafts and the goals are handed this, so the save routine
  // itself is unchanged. It follows a rename the session has made.
  const disk = toolbox.files.disk(() => session?.project);
  const page = element("div", { className: "page" });
  const reading = element("p", {
    className: "page__reading",
    // Named by the surface: "screenplay" today (the toolbox survey, 1i).
    textContent: `Reading your ${surface.name.toLowerCase()}…`,
  });
  page.append(reading);
  // Each sheet drawn on its own behind the manuscript, so the gaps between them are holes (`paper-sheets.ts`).
  const sheets = drawPaperSheets(page);
  // Until the manuscript has been read there is nothing to do with it, and
  // each of these asked for then is rightly nothing. The menus are built
  // before the manuscript is read, so they reach it through the session.
  let session: ManuscriptSession | undefined;
  let view: EditorView | undefined;
  // The project's own formatting, read with the manuscript; as until now until then.
  let formatting: Formatting = surface.paper.defaultFormatting;
  let gone = false;
  let searching: SearchDialog | undefined;
  let stopListeningForSearch: (() => void) | undefined;
  let fitCaretRoom: (() => void) | undefined;
  // The comments' cards (`comment-cards.ts`), made with the panels they sit under.
  let cards: CommentCards | undefined;
  // Out of sight behind another workspace (`hide`): still mounted, answering no
  // window keys, and its zoom measured again when it comes back.
  let hidden = false;
  let zoomStale = false;
  // Which draft is on the paper, and every move to another, are the draft
  // desk's (`src/project/draft-desk.ts`); this is its paper.
  /**
   * The draft desk, over this paper. Another draft goes on the paper with the
   * caret where the writer left it in that draft, or at the start of its first
   * line when they never had it there.
   *
   * **The keys land on the paper** after a move, whatever had them: the Draft
   * Tree's node, the pill's button, or the File row a closing dialog hands them
   * back to. Put there by the app, not by Tab, so no ring is drawn anywhere —
   * the caret says where they are (amended 2026-11-29).
   */
  const desk = draftDesk(
    {
      filesystem: disk,
      project: () => toolbox.project,
      report: toolbox.report,
      gone: () => gone,
    },
    {
      // The paper's own steps are further down.
      read: (target) => readPaper(target),
      close: () => closePaper(),
      // Its latest words, a card's included, before it is copied aside.
      save: async () => {
        const writing = session;
        if (writing === undefined) return false;
        cards?.flush();
        await writing.save();
        return !writing.unsaved();
      },
      bytes: () => surface.write(session!.manuscript()),
      clearComments: () => {
        const writing = session;
        const editing = view;
        if (writing === undefined || editing === undefined) return;
        const cleared = surface.comments.clear(editing.state);
        if (cleared !== null) {
          editing.dispatch(cleared);
          void writing.save();
        }
      },
      settle: () => {
        if (!gone && !hidden && into.querySelector("dialog[open]") === null) view?.focus();
      },
    },
  );

  const readOnly = (): boolean => desk.readOnly();

  /** Draw the paper again from its session: the layout caught up with the text. */
  const redrawPaper = (writing: ManuscriptSession): void => {
    if (view === undefined || session !== writing) return;
    view.updateState(writing.state);
    shown(writing);
  };
  /**
   * **A held key** (pre-MVP trust fixes, 2026-12-02): whether one is held now,
   * the repeats it is behind on dropped (`KeyRepeatPacer`), and, while it is,
   * the caret kept on screen once a frame and the rest — the paper laid out,
   * the panels and the comment cards drawn — caught up a few times a second
   * rather than at every keystroke. Let go, everything catches up at once.
   */
  const keys = (() => {
    const pacer = new KeyRepeatPacer();
    let frameAsked = false;
    let caretAsked: EditorView | undefined;
    /** The panels and cards have not been drawn for the latest state. */
    let owed = false;
    let catchUpTimer: ReturnType<typeof setTimeout> | undefined;
    let caughtUpAt = Number.NEGATIVE_INFINITY;
    const askFrame = (): void => {
      if (frameAsked) return;
      frameAsked = true;
      nextFrame(() => {
        frameAsked = false;
        pacer.frame(performance.now());
      });
    };
    /** Everything a held key put off, now: the paper laid out, and the panels and cards drawn. */
    const catchUp = (writing: ManuscriptSession): void => {
      clearTimeout(catchUpTimer);
      catchUpTimer = undefined;
      caughtUpAt = performance.now();
      const from = keyLogOn() ? caughtUpAt : 0;
      if (writing.settle()) redrawPaper(writing);
      else if (owed && session === writing) shown(writing);
      owed = false;
      if (from !== 0) keyLogCost("settle", performance.now() - from);
    };
    const held = {
      holding: (): boolean => pacer.holding,
      down: (event: KeyboardEvent): boolean => {
        const now = performance.now();
        const dropped = pacer.drop(event, now);
        if (keyLogOn()) keyLogNote(event, pacer.last);
        if (dropped) {
          event.preventDefault();
          return true;
        }
        if (pacer.holding) askFrame();
        return false;
      },
      /** The webview's own typing of a press that was dropped is dropped with it. */
      input: (event: InputEvent): boolean => {
        if (!pacer.input(event, performance.now())) return false;
        if (keyLogOn()) keyLogNote(event, { dropped: "pace" });
        event.preventDefault();
        return true;
      },
      up: (event: KeyboardEvent, writing: ManuscriptSession): boolean => {
        // A repeat's own release (Wayland), dated with the press: the key is still down.
        if (!pacer.release(event.code, event.timeStamp, performance.now())) {
          if (keyLogOn()) keyLogNote(event, { repeat: true });
          return false;
        }
        if (!pacer.holding) catchUp(writing);
        return false;
      },
      away: (writing: ManuscriptSession): boolean => {
        pacer.reset();
        catchUp(writing);
        return false;
      },
      /** An edit while a key is held: the panels and cards wait for the catch-up. */
      owe: (): void => {
        owed = true;
      },
      /** Catch up soon: no sooner than `HELD_CATCH_UP_MS` after the last, and in a frame. */
      later: (writing: ManuscriptSession): void => {
        if (catchUpTimer !== undefined) return;
        const wait = Math.max(0, caughtUpAt + HELD_CATCH_UP_MS - performance.now());
        catchUpTimer = setTimeout(() => nextFrame(() => session === writing && catchUpTimer !== undefined && catchUp(writing)), wait);
      },
      caretSoon: (editor: EditorView): boolean => {
        if (caretAsked === undefined) {
          nextFrame(() => {
            const asked = caretAsked;
            caretAsked = undefined;
            const from = keyLogOn() ? performance.now() : 0;
            if (asked !== undefined && asked === view) scrollCaretIntoView(asked);
            if (from !== 0) keyLogCost("caret", performance.now() - from);
          });
        }
        caretAsked = editor;
        return true;
      },
    };
    return held;
  })();
  /** Whether the next draft put on the paper is the one the project opens on. */
  let firstPaper = true;

  // View ▸ Zoom: the paper drawn at the level this run of the app last left it
  // (`paper-zoom.ts`), its size measured from the window as it is now, and
  // again whenever the window changes size. The caret's line stays where it
  // was in the window, the paper is centred across it (never following the
  // caret sideways), and the room kept around the caret is measured again at
  // the new size.
  const root = into.ownerDocument.documentElement;
  let scale = 1;
  const drawZoom = (): void => {
    const room = measureZoomRoom(root, scrollerOf(page));
    scale = zoomScales(room)[paperZoomLevel()] ?? 1;
    drawPaperZoom(root, scale);
    // How much of the desk the window shows; the writer's setting decides what folds (`panels.css`).
    drawDeskRoom(root, deskRoom(room, scale, measurePanelInset(root)));
    fitCaretRoom?.();
    // The words have moved on the window, and the cards go with them.
    cards?.redraw();
  };
  const redrawZoom = (): void => {
    // A hidden paper has no size to measure against.
    if (hidden) {
      zoomStale = true;
      return;
    }
    if (view === undefined) drawZoom();
    else holdCaretWhile(view, drawZoom);
    const scroller = scrollerOf(page);
    if (scroller !== undefined) centrePaper(page, scroller);
  };
  const zoomTo = (level: number): void => {
    setPaperZoomLevel(level);
    redrawZoom();
  };

  const startSearch = (): void => {
    if (searching !== undefined || session === undefined || view === undefined) return;
    // The window hears Alt+Enter first, and the screen behind a dialog hears nothing.
    if (into.querySelector("dialog[open]") !== null) return;
    const writing = session;
    // Alt+Enter asks to search (the desk design, §2.5), wherever focus is.
    searching = openSearch(into, {
      doc: () => writing.state.doc,
      find: surface.find,
      // `pg:` and `cm:`, then the surface's own (2026-12-05); `by:`'s names are the toolbox's lists, autocomplete's.
      commands: searchCommandsFor(
        surface,
        { state: () => writing.state, pageOfElement: () => writing.layout.pagination.pageOfElement },
        (kind) => toolbox.names.lists()?.list(kind) ?? [],
      ),
      pageOf: (index) => writing.layout.pagination.pageOfElement[index],
      // A result is a jump: its line in the middle of the window (`caret-centre.ts`).
      jump: ({ from, to }) => {
        if (view === undefined) return;
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
        centreCaretLine(view);
      },
      closed: () => {
        searching = undefined;
        view?.focus();
      },
    });
  };

  // ADR-0034: the right-click menu is Write-ist's own. Cut, Copy and Select All
  // ask the webview to do what the key does (so the same clipboard code runs),
  // and Paste reads the clipboard and goes through the same `pasteInto` as Ctrl+V.
  const viaWebview = (command: "cut" | "copy" | "selectAll"): void => {
    if (view === undefined) return;
    view.focus();
    document.execCommand(command);
  };
  // Edit ▸ Undo and Redo run what Ctrl+Z and Ctrl+Y run, Add to Dictionary's steps included.
  const undoOrRedo = (which: "undo" | "redo"): void => {
    const writing = session;
    const editing = view;
    if (writing === undefined || editing === undefined) return;
    writing[which](editing.state, editing.dispatch, editing);
    editing.focus();
  };
  const pasteFromClipboard = (): void => {
    const target = view;
    if (target === undefined) return;
    void (async () => {
      try {
        const incoming = await readClipboard();
        target.focus();
        surface.paste(target, incoming);
      } catch {
        // The webview may refuse a read that no key press asked for.
        toolbox.report(`Write-ist could not read the clipboard from the menu. Press ${chordName({ key: "v", mod: true })} to paste.`);
      }
    })();
  };

  let contextMenu: ContextMenu | undefined;
  let contextAsks = 0;
  /** Open the right-click menu at a point of the window, for a position of the manuscript. */
  const openContext = async (x: number, y: number, at: number, fromKeyboard: boolean): Promise<void> => {
    const ask = ++contextAsks;
    contextMenu?.close(false);
    const items = await contextMenuItems(host, at);
    // A newer right-click, or leaving, came while the dictionary was answering.
    if (ask !== contextAsks || gone || view === undefined) return;
    const editing = view;
    contextMenu = toolbox.menus.open({
      label: "Edit",
      items,
      x,
      y,
      fromKeyboard,
      restoreFocus: () => editing.focus(),
    });
  };
  /**
   * The right-click menu as if the writer had right-clicked at the caret, or at
   * the end of a selection, which stays for Cut and Copy: the Menu key's,
   * Shift+F10's and Ctrl+Alt+Enter's, with the first item lit.
   */
  const openContextAtCaret = (): void => {
    if (view === undefined || session === undefined) return;
    const { empty, head, to } = view.state.selection;
    const at = empty ? head : to;
    const where = view.coordsAtPos(at);
    void openContext(where.left, where.bottom, at, true);
  };
  const onContextMenu = (event: MouseEvent): void => {
    // Suppressed whatever happens: the webview's own menu is never wanted here.
    event.preventDefault();
    if (view === undefined || session === undefined) return;
    const found = view.posAtCoords({ left: event.clientX, top: event.clientY });
    const at = found === null ? view.state.selection.head : surface.paper.pointedAt(view.state.doc, found);
    // As in any editor, a right-click outside the selection moves the caret
    // there first, so the menu acts on what was pointed at; inside it, the
    // selection stays for Cut and Copy.
    const { from, to, empty } = view.state.selection;
    if (found !== null && (empty || at < from || at > to)) {
      view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(at))));
    }
    void openContext(event.clientX, event.clientY, at, false);
  };
  page.addEventListener("contextmenu", onContextMenu);
  // A click in the paper's left or right margin: the caret to that line's start or end.
  const stopMarginClicks = caretFromMargins(page, () => view);

  const toggleSpelling = (): void => {
    if (session === undefined || view === undefined) return;
    session.spellcheck.toggle(view);
    view.focus();
  };

  const saveNow = (): void => {
    // Ctrl+S from a card: its words are in the manuscript before it is saved.
    cards?.flush();
    void session?.save();
    view?.focus();
  };

  // Every export, in one dialog. Each is a finished-product file outside the
  // bundle, read from the model as it is *now* and nowhere near the save
  // routine, so an unsaved edit is in the file and nothing is saved as a side
  // effect. Cancelling writes nothing; success is silent (ADR-0031).
  /**
   * File ▸ Export As…: every format, and (pre-MVP polish, 2026-12-03) which
   * draft — the one on the paper to begin with, its live words, unsaved typing
   * included; any other read from its file, **only read**, a locked one never
   * written — the surface's formatting an export may set, and the draft's name
   * in the file's name or the title page's notes. Nothing in the project is
   * written: the file goes only where the writer chooses.
   */
  const exportAs = (): void => {
    if (session === undefined || view === undefined || into.querySelector("dialog[open]") !== null) return;
    const writing = session;
    const showing = desk.showing();
    const paperFile = showing === undefined ? undefined : fileOnPaper(showing);
    // Every draft's name, as the draft pill says it; none when the drafts would not read.
    void readDrafts(disk, toolbox.project)
      .then((drafts) => exportDrafts(drafts), () => undefined)
      .then((offered) => {
        if (gone || session !== writing || into.querySelector("dialog[open]") !== null) return;
        const read = new Map<string, ReturnType<typeof writing.manuscript>>();
        const documentOf = (file: string | undefined): ReturnType<typeof writing.manuscript> => {
          if (file === undefined || file === paperFile) return writing.manuscript();
          const found = read.get(file);
          if (found === undefined) throw new Error("That draft could not be read.");
          return found;
        };
        const formattingWith = (chosen: Readonly<Record<string, number>> = {}): Formatting => ({ ...formatting, ...chosen }) as Formatting;
        const offeredFormatting = surface.project.formattingChoices
          .filter((choice) => choice.kind === "choice")
          .filter((choice) => surface.exports.formats.some((format) => format.formatting.includes(choice.id)))
          .map((choice) => ({ choice, initial: Number((formatting as unknown as Record<string, unknown>)[choice.setting]) }));
        openExportDialog(into, {
          formats: surface.exports.formats,
          rangeProblem: surface.exports.rangeProblem,
          pageCount: (file, chosen) => {
            try {
              return surface.counts.printedPages(documentOf(file), formattingWith(chosen));
            } catch {
              return 0;
            }
          },
          ...(offered === undefined || paperFile === undefined
            ? {}
            : {
                drafts: {
                  choices: offered,
                  initial: paperFile,
                  read: async (file) => {
                    if (file === paperFile || read.has(file)) return undefined;
                    try {
                      // Read, never opened for writing: nothing is saved over it.
                      read.set(file, (await openProject(disk, toolbox.project, surface, file)).document);
                      return undefined;
                    } catch (error) {
                      return `Write-ist could not read that draft, so it cannot be exported. Nothing has been changed. ${message(error)}`;
                    }
                  },
                },
              }),
          formatting: offeredFormatting,
          write: (format, range, emphasis, more) =>
            exportScript(format, {
              // Outside the project: only to the place the writer has just chosen.
              filesystem: chosenPlaceDisk(toolbox.writeChosen, (a, b) => disk.sameFile(a, b)),
              project: toolbox.project,
              places: toolbox,
              document: () => documentOf(more.draft),
              faces: courierPrimeFaces,
              range,
              formatting: formattingWith(more.formatting),
              ...(emphasis === undefined ? {} : { emphasis }),
              ...(more.nameSuffix === undefined ? {} : { nameSuffix: more.nameSuffix }),
              ...(more.titlePageNote === undefined ? {} : { titlePageNote: more.titlePageNote }),
            }),
          report: toolbox.report,
          closed: () => view?.focus(),
        });
      });
  };

  // The title page is the surface's extra hook (ADR-0046): its own dialog,
  // never on the paper, opened here over the paper and never over another
  // dialog. What it saves is one transaction, dispatched here, so autosave
  // sees it as any edit and Undo takes it back in one step.
  const openTitlePage = (opensOn: "edit" | "view"): void => {
    const hook = surface.hooks.titlePage;
    if (hook === undefined || session === undefined || view === undefined || into.querySelector("dialog[open]") !== null) return;
    const writing = session;
    hook.open(into, {
      state: () => writing.state,
      save: (transaction) => view?.dispatch(transaction),
      closed: () => view?.focus(),
      // A locked draft's title page is read, as the rest of it is.
      opensOn: readOnly() ? "view" : opensOn,
    });
  };
  // ADR-0040: the Goals dialog, from the Edit menu, the counts pill or the Goal
  // pill. It changes the goals as the writer chooses, so there is nothing to save.
  const editGoals = (): void => {
    if (session === undefined || view === undefined || into.querySelector("dialog[open]") !== null) return;
    const writing = session;
    openGoalsDialog(into, {
      view: writing.goalsView,
      setDaily: writing.setDailyGoal,
      startSprint: writing.startSprint,
      endSprint: writing.endSprint,
      closed: () => view?.focus(),
    });
  };
  const stopListeningForGoals = toolbox.pills.whenGoalsAsked(editGoals);
  // The name lists are the toolbox's named things (ADR-0046): the Editor
  // declares the surface's kinds, the session feeds them each
  // element's names, and any workspace may read them as they are.
  const namesFile = toolbox.names.open(surface.names.kinds);
  const stopSharingNames = toolbox.names.share(() => session?.names);
  // *Jump to* is the toolbox's list (ADR-0046): the Editor fills it from the
  // scene headings, read when asked, and the Scenes panel and Previous/Next
  // Scene read it from there.
  const stopFillingJumpTo = toolbox.jumpTo.fill(() =>
    session === undefined ? [] : sceneHeadings(session.state.doc, surface.jumpTo.startsRange),
  );
  // Edit ▸ Character List and Location List: the names autocomplete offers.
  // Adding and removing say nothing; the list redrawn is the answer.
  const editNameList = (kind: string): void => {
    const named = surface.names.kinds.find((each) => each.id === kind);
    if (named === undefined || session === undefined || view === undefined || into.querySelector("dialog[open]") !== null) return;
    const writing = session;
    openNameListDialog(into, {
      title: named.title,
      noun: named.noun,
      names: () => toolbox.names.lists()?.list(kind) ?? [],
      // The paper is drawn again at once, so an offer showing is the list's as it is now.
      add: (name) => redrawn(writing.addName(kind, name)),
      remove: (name) => redrawn(writing.removeName(kind, name)),
      closed: () => view?.focus(),
    });
  };
  /** Draw the paper again from the state as it is — a list it reads changed, not the script. */
  const redrawn = <T>(answer: T): T => {
    view?.dispatch(view.state.tr.setMeta("addToHistory", false));
    return answer;
  };
  // View ▸ Hotkeys: the application's glance, for whichever workspace is on
  // screen, the same as Ctrl+K opens and closes wherever focus is (the toolbox survey, 1f).
  const keyboardShortcuts = (): void => {
    if (searching === undefined) toolbox.keys.showHotkeys();
  };
  // File ▸ Edit Project Details… and a click on the name pill. The session fits a
  // rename's move between its writes; the paper, the caret and the undo history
  // stay as they are.
  const editProjectDetails = (): void => {
    if (session === undefined || view === undefined || into.querySelector("dialog[open]") !== null) return;
    toolbox.details.edit({ into, carryOut: session.moveProject, closed: () => view?.focus() });
  };
  const stopListeningForDetails = toolbox.details.whenAsked(editProjectDetails);
  // File ▸ Settings…: the application's, over the paper, never over another dialog.
  const openSettings = (): void => {
    if (searching !== undefined || into.querySelector("dialog[open]") !== null) return;
    toolbox.settings.open({ into, closed: () => view?.focus() });
  };
  // The day turns over without a keystroke: the pill is refreshed each minute.
  const goalClock = setInterval(() => session?.showGoal(), GOAL_REFRESH_MS);
  // Where the caret is, kept in app data so reopening the project, or going
  // back to a draft, puts the writer back there: the toolbox's place memory
  // (ADR-0045, amended 2026-11-30), one item for each draft's file — the open
  // drafts' and the locked ones the writer has read (amended 2026-11-29). The
  // toolbox waits for the writer to rest and writes only a place that moved,
  // so a draft only glanced at is given no place of its own. What a place in a
  // screenplay is, is the surface's (`Surface.caretPlace`).
  /**
   * How far the window is scrolled down the paper, at the paper's own size
   * (unzoomed), so the draft opens again on the same lines at any zoom: read
   * while the paper is laid out, and kept from the last scroll while it is
   * not — WebKit reads a hidden scroll as 0 (2026-12-02). `undefined` with no
   * window to scroll.
   */
  let paperScroll: number | undefined;
  const scrollNow = (): number | undefined => {
    const scroller = scrollerOf(page);
    if (scroller !== undefined && !hidden && page.closest("[hidden]") === null && view !== undefined) {
      paperScroll = Math.max(0, Math.round(scroller.scrollTop / scale));
    }
    return paperScroll;
  };
  /** Where the caret is in the draft on the paper now, and the paper's scroll, as the toolbox keeps them. */
  const placeOnPaper = (): WorkspacePlace | undefined => {
    if (session === undefined) return undefined;
    const place = surface.caretPlace.of(session.state.doc, session.state.selection.head);
    if (place === undefined) return undefined;
    const scroll = scrollNow();
    return scroll === undefined ? { ...place } : { ...place, scroll };
  };
  /** The file of the draft on the paper: its place's item. */
  const itemOnPaper = (): string | undefined => {
    const showing = desk.showing();
    return showing === undefined ? undefined : fileOnPaper(showing);
  };
  const keepPlace = async (): Promise<void> => {
    const item = itemOnPaper();
    if (item !== undefined) await toolbox.memory.keep(placeOnPaper(), item);
  };
  const restPlace = (): void => {
    const item = itemOnPaper();
    if (item !== undefined) toolbox.memory.moved(placeOnPaper, item);
  };

  // Which side panels the writer hid (View; 2026-12-05), kept with the
  // project's place beside the draft on the paper (`panel-toggles.ts`).
  let hiddenPanels: ReadonlySet<PanelId> = new Set();
  // And whether the comments are hidden: their cards and lines, never their tints or the comments (2026-12-05).
  let commentsHidden = false;
  /** The Editor's own place in the toolbox's memory: the draft on the paper, and how the desk is laid. */
  const deskPlace = (file: string): WorkspacePlace => {
    const hiddenKept = keptHiddenPanels(hiddenPanels);
    return {
      paper: file,
      ...(hiddenKept === undefined ? {} : { [HIDDEN_PANELS_KEY]: hiddenKept }),
      ...(commentsHidden ? { [HIDDEN_COMMENTS_KEY]: "yes" } : {}),
    };
  };
  const keepDesk = (): void => {
    const file = itemOnPaper();
    if (file !== undefined) void toolbox.memory.keep(deskPlace(file));
  };
  const hidePanels = (hidden: ReadonlySet<PanelId>, keep = true): void => {
    hiddenPanels = hidden;
    panels.hide(hidden);
    // A card no longer under a panel is no longer faded under it.
    cards?.slide();
    if (keep) keepDesk();
  };
  /**
   * View ▸ Comments: every card and line hidden or shown at once. Only what is
   * drawn: the tints stay on the paper to say where the comments are, and the
   * script, what is saved and what is counted never change.
   */
  const hideComments = (hidden: boolean, keep = true): void => {
    commentsHidden = hidden;
    deskElement.classList.toggle("desk--comments-hidden", hidden);
    commentLayer.hide(hidden);
    if (keep) keepDesk();
  };

  // What the command table (`commands.ts`) runs against: the menus, the keys
  // and the panels all go through it.
  const host: CommandHost = {
    save: saveNow,
    exportAs,
    lockDraft: () => openLock(),
    draftTree: () => openTree(),
    readOnly,
    toProjects: toolbox.leave.toProjects,
    editProjectDetails,
    openSettings,
    toHome: toolbox.leave.toHome,
    editTitlePage: () => openTitlePage("edit"),
    viewTitlePage: () => openTitlePage("view"),
    editGoals,
    editNameList,
    toggleSpellcheck: toggleSpelling,
    spellcheckOn: () => view !== undefined && session?.spellcheck.isOn(view.state) === true,
    zoomIn: () => zoomTo(zoomedIn(paperZoomLevel())),
    zoomOut: () => zoomTo(zoomedOut(paperZoomLevel())),
    resetZoom: () => zoomTo(ZOOM_DEFAULT),
    zoomLevel: paperZoomLevel,
    keyboardShortcuts,
    search: startSearch,
    cut: () => viaWebview("cut"),
    copy: () => viaWebview("copy"),
    paste: pasteFromClipboard,
    selectAll: () => viaWebview("selectAll"),
    undo: () => undoOrRedo("undo"),
    redo: () => undoOrRedo("redo"),
    openContextMenu: openContextAtCaret,
    addComment: () => {
      // Its key is heard wherever focus is, and does nothing under a dialog —
      // nor while the comments are hidden, where its card could not be seen.
      if (!readOnly() && !commentsHidden && document.querySelector("dialog[open]") === null) void cards?.add();
    },
    misspellingAt: (at) => {
      const writing = session;
      const editing = view;
      const issue = writing !== undefined && editing !== undefined ? writing.spellcheck.issueAt(editing.state, at) : undefined;
      if (writing === undefined || editing === undefined || issue === undefined) return undefined;
      return {
        suggestions: async () => (await writing.spellcheck.suggestionsAt(editing.state, at)).map((offered) => offered.text),
        replace: (text) => {
          writing.spellcheck.replaceWord(editing, issue, text);
          editing.focus();
        },
        addToDictionary: () => {
          // On a cue's name or a heading's location, the name joins its list too.
          void writing.addToDictionary(editing, issue).then(
            () => editing.focus(),
            (error: unknown) =>
              toolbox.report(`Write-ist could not add that word to your dictionary. ${message(error)}`),
          );
        },
      };
    },
    panelShown: (id) => !hiddenPanels.has(id),
    togglePanel: (id) => hidePanels(toggledOne(hiddenPanels, id)),
    allPanelsShown: () => hiddenPanels.size === 0,
    toggleAllPanels: () => hidePanels(toggledAll(hiddenPanels)),
    commentsShown: () => !commentsHidden,
    toggleComments: () => hideComments(!commentsHidden),
    view: () => view,
    jumpTo: toolbox.jumpTo.list,
    surface,
  };

  // The paper with a column of panels either side (the desk design, §2.2),
  // and the comments' cards in those columns, under the panels.
  const panels = sidePanels(startSearch, editorMenus(host), host.addComment, toolbox.menus.drop, toolbox.jumpTo.list, surface);
  const commentLayer = commentCards({ page, columns: { left: panels.left, right: panels.right }, surface });
  cards = commentLayer;
  // After every change of state: the panels, and the spellcheck pill, which
  // shows only while the pass is on — however it was turned on or off.
  const shown = (writing: ManuscriptSession): void => {
    panels.update(writing.state);
    commentLayer.update(writing.state);
    toolbox.pills.setSpellcheck(writing.spellcheck.isOn(writing.state));
  };
  const deskElement = element("div", { className: "desk" }, [panels.left, page, commentLayer.layer, panels.right]);
  into.replaceChildren(deskElement);
  drawZoom();
  window.addEventListener("resize", redrawZoom);
  // The paper never scrolls sideways (`centrePaper`): whatever moved the window
  // across, it goes straight back. A scroll does not bubble, so it is heard on
  // the way down, from whichever window the paper is in.
  const holdCentred = (event: Event): void => {
    const scroller = scrollerOf(page);
    if (scroller === undefined || event.target !== scroller) return;
    centrePaper(page, scroller);
    // The cards scroll with the script: which are under the panels now.
    cards?.slide();
    // Scrolling is moving too: where the writer is reading is kept, as a caret's move is.
    if (!hidden && session !== undefined) {
      scrollNow();
      restPlace();
    }
  };
  document.addEventListener("scroll", holdCentred, true);

  // The window's keys: search, zoom, Add Comment, wherever focus is, heard on
  // the way down, so the editor's own Enter handling never sees them. Heard through the registry (`toolbox.keys.answer`, the toolbox survey,
  // 1h): only while the Editor is on screen, never under a dialog, never a key
  // Settings is recording — the registry's checks, made once for every workspace.
  stopListeningForSearch = toolbox.keys.answer((event) => {
    const asked = commandForKey(event, "window", commands);
    if (asked === undefined) {
      // A key the writer took away does nothing, not what the webview would do with it.
      if (keyTakenAway(event, "window", commands)) event.preventDefault();
      return false;
    }
    // Not a held key: a dialog this opens must not flicker while it is
    // down. A zoom steps on while its key is held.
    if (!event.repeat || asked.repeats === true) runCommand(asked, host);
    return true;
  });

  // A locked draft on the paper is said by a pill just right of the workspace
  // bar (amended 2026-11-29), never by a bar across the window: its name, and
  // the two ways on from it. The day it was locked and its note are on a card
  // under the name, on hover or when the keys are on it, as in the Draft Tree.
  const lockedPill = lockedDraftPill({ back: () => void desk.returnToLive(), branch: () => void desk.branch(), openTree: () => openTree() });
  const drawLockedPill = (): void => {
    const showing = desk.showing();
    if (showing?.kind !== "locked") {
      toolbox.pills.setBesideBar(undefined);
      return;
    }
    lockedPill.show(showing.draft);
    toolbox.pills.setBesideBar(lockedPill.element);
  };

  /**
   * The draft pill at the foot (`draft-pill.ts`): the draft on the paper, and
   * for an open one the name its lock will take, read from the drafts on
   * disk — only read, never written — whenever a draft goes on the paper or
   * one is locked. Until that read lands the pill keeps what it said; a read
   * that fails hides it rather than guess.
   */
  const drawDraftPill = (): void => {
    const showing = desk.showing();
    if (showing === undefined) {
      toolbox.pills.setDraft(undefined);
      return;
    }
    void readDrafts(disk, toolbox.project).then(
      (drafts) => {
        if (!gone && desk.showing() === showing) toolbox.pills.setDraft(draftPillFor(showing, drafts));
      },
      () => {
        if (!gone && desk.showing() === showing) toolbox.pills.setDraft(undefined);
      },
    );
  };
  const stopListeningForDraft = toolbox.pills.whenDraftAsked(() => openTree());
  /** Lock, and the pill then says the name the next lock will take. */
  const lockAndSay: typeof desk.lock = async (choice) => {
    const wrong = await desk.lock(choice);
    if (wrong === undefined) drawDraftPill();
    return wrong;
  };

  /**
   * Read a draft for the paper: an open one to write in, or a locked one to
   * read. Answers how to put it there, which the desk does at once; or
   * `undefined` when it would not read — the writer has been told, and nothing
   * was written.
   */
  const readPaper = async (target: OnPaper): Promise<(() => void) | undefined> => {
    page.prepend(reading);
    const file = fileOnPaper(target);
    let read: Awaited<ReturnType<typeof readManuscript>>;
    let details: ProjectDetails;
    let kept: WorkspacePlace | undefined;
    try {
      [read, details, kept] = await Promise.all([
        readManuscript(disk, toolbox.project, surface, toolbox.report, file, namesFile),
        // The project's own formatting (`details.md`); never throws.
        toolbox.details.read(),
        // Where the caret was left in this draft, and the scroll; nothing when it never was. Never throws.
        toolbox.memory.recall(file),
      ]);
    } catch (error) {
      reading.remove();
      if (gone) return undefined;
      // Words about their file, never a stack trace. Nothing was written,
      // because the failure was a read (ADR-0008 rule 3).
      toolbox.report(
        target.kind === "open"
          ? `Write-ist could not read this project's screenplay, so nothing has been changed. ${message(error)}`
          : `Write-ist could not read Draft ${target.draft.name}, so it is not shown. Nothing has been changed. ${message(error)}`,
      );
      return undefined;
    }
    // Closed while the file was being read. A view mounted now would be a
    // view nobody takes down.
    if (gone) return undefined;
    const scroll = kept?.["scroll"];
    return () => mountPaper(target, read, details, surface.caretPlace.from(kept), typeof scroll === "number" ? scroll : undefined);
  };

  /** Put a draft that has been read on the paper. The desk already says it is the one showing. */
  const mountPaper = (
    target: OnPaper,
    read: Awaited<ReturnType<typeof readManuscript>>,
    details: ProjectDetails,
    place: SurfaceCaretPlace | undefined,
    scroll: number | undefined,
  ): void => {
    const file = fileOnPaper(target);
    formatting = formattingOf(details);
    const locked = target.kind === "locked";

    const writing = manuscriptSession(
      {
        surface,
        filesystem: disk,
        project: toolbox.project,
        report: toolbox.report,
        setSaved: toolbox.pills.setSaved,
        setStatus: toolbox.pills.setStatus,
        // The keys in the paper: a click on the desk, on chrome, into a
        // dialog or to another workspace takes the highlight off a selection,
        // and its count with it. Not the window's focus: behind another
        // window, the keys and the highlight are still on the paper.
        selectionShown: () => view?.hasFocus() === true,
        setGoal: toolbox.pills.setGoal,
        ledger: toolbox.ledger,
        whenSwitchedAway: toolbox.window.whenSwitchedAway,
        whenSwitchedBack: toolbox.window.whenSwitchedBack,
        // The application's dictionary, the one every workspace checks with.
        spellEngine: toolbox.spelling,
        drawSeam: drawSheetBreak,
        drawOffer,
        placeOffer,
        formatting,
        readOnly: locked,
        namesFile,
        // While a key is held the paper is laid out a few times a second, not
        // once a press (`keys`, 2026-12-02); then drawn again.
        settleLater: {
          now: () => keys.holding(),
          soon: () => keys.later(writing),
        },
        reloaded: (spellingWasOn) => {
          view?.updateState(writing.state);
          if (spellingWasOn && view !== undefined) writing.spellcheck.setOn(view, true);
          shown(writing);
        },
      },
      read,
    );
    session = writing;
    reading.remove();

    // Back where the writer left the caret in this draft, if that place is
    // still in this script; otherwise the very start of its first line.
    const resumed = place === undefined ? undefined : surface.caretPlace.select(writing.state.doc, place);
    const start = surface.caretPlace.select(writing.state.doc, { element: 0, offset: 0, elements: 0 });
    const opensAt = resumed ?? start;
    if (opensAt !== undefined) writing.apply(writing.state.tr.setSelection(opensAt));
    // The scroll goes back with the caret only: a caret that is not where it was opens centred.
    const opensScrolled = resumed !== undefined ? scroll : undefined;
    paperScroll = opensScrolled;
    // Which draft is on the paper, so the project opens on it again, open or
    // locked (2026-12-02): kept when the writer moves to it, never on opening.
    if (firstPaper) toolbox.memory.openedAt(deskPlace(file));
    else void toolbox.memory.keep(deskPlace(file));
    firstPaper = false;

    // #48 / #49 — page count from the model, never the DOM. Open and reload
    // take a full paginate; each edit re-packs from the affected page onward.
    view = new EditorView(page, {
      state: writing.state,
      // A locked draft takes no typing at all (ADR-0002, amended 2026-11-29),
      // but it has a caret, to read with and to come back to: the paper stays
      // a place the keys can be, and every way of writing into it is refused
      // here. The session refuses any change that reaches it some other way,
      // and ProseMirror draws the paper again over anything the webview put
      // in it.
      ...(locked ? REFUSE_INPUT : {}),
      handleDOMEvents: {
        ...(locked ? REFUSE_INPUT.handleDOMEvents : {}),
        // A held key: a repeat the paper is behind on is dropped, never a
        // press (`src/editing/key-repeat.ts`); let go, the paper is laid out.
        keydown: (_editor, event) => keys.down(event),
        keyup: (_editor, event) => keys.up(event, writing),
        // A selection's words show only while the keys are in the paper,
        // where its highlight is (2026-12-03): said again as they come and go.
        focus: () => {
          writing.showCounts();
          return false;
        },
        blur: () => {
          keys.away(writing);
          writing.showCounts();
          return false;
        },
        ...(locked ? {} : { beforeinput: (_editor: EditorView, event: Event) => event instanceof InputEvent && keys.input(event) }),
      },
      dispatchTransaction: (transaction) => {
        const from = keyLogOn() ? performance.now() : 0;
        writing.apply(transaction);
        view?.updateState(writing.state);
        // While a key is held the panels and cards are drawn a few times a second (`keys`).
        if (keys.holding() && transaction.docChanged) {
          keys.owe();
          keys.later(writing);
        } else shown(writing);
        if (from !== 0) keyLogEdit(performance.now() - from);
        if (transaction.docChanged || transaction.selectionSet) restPlace();
      },
      // The explicit save ADR-0028 pairs with autosave, and the other keys
      // the Editor answers while the paper has focus — all from the command
      // table. They are held here rather than in the surface's keymap because
      // *when to save* belongs to the workspace that owns the project, not to
      // the screenplay surface.
      handleKeyDown: (_editor, event) => {
        // The Menu key and Shift+F10 open the right-click menu at the caret,
        // as a native one would (ADR-0034's accessibility cost). Ctrl+Alt+Enter,
        // or the writer's own key for it, is the table's `context-menu`.
        if (asksForRightClickMenu(event)) {
          event.preventDefault();
          openContextAtCaret();
          return true;
        }
        const found = commandForKey(event, "editor", commands);
        // A key the writer took away does nothing, not what the surface did with it.
        if (found === undefined) return keyTakenAway(event, "editor", commands);
        // Undo's key with Shift redoes, as the surface's own keymap had it.
        const asked = found.id === "undo" && event.shiftKey ? (commandById("redo", commands) ?? found) : found;
        runCommand(asked, host);
        return true;
      },
      decorations: () => writing.seams,
      // While a key is held, once a frame: each measure of the caret is a layout of the paper.
      handleScrollToSelection: (editor) => (keys.holding() ? keys.caretSoon(editor) : scrollCaretIntoView(editor)),
      // The title page is in the document and not on the paper. A forced
      // page break's `===` is, faintly, and the seam to a new sheet after it.
      nodeViews: surface.paper.nodeViews,
      // Courier Prime and the page's geometry come from the stylesheet
      // (ADR-0030); this is only the hook it selects on.
      // The webview's own spellcheck is off: spelling is Write-ist's, on
      // demand, from the dictionaries inside the application (ADR-0032).
      // The project's own formatting is the stylesheet's to draw, by these.
      attributes: {
        class: `manuscript${locked ? " manuscript--locked" : ""}`,
        spellcheck: "false",
        ...(locked ? { "aria-readonly": "true" } : {}),
        ...formattingAttributes(formatting, surface),
      },
    });
    // Moving a comment's ends draws only what moved, not the whole paper again (`document-attributes.ts`).
    drawAttributesInPlace(view);
    // Typing and the arrows keep the caret clear of the fades, and the
    // manuscript's last line a runway of blank paper (`caret-margin.ts`): the
    // paper's foot as long as that, in its own pixels, inside its zoom.
    const editing = view;
    // Measured again when the zoom is redrawn, which a resize does too.
    fitCaretRoom = (): void => {
      const runway = keepCaretRoom(editing, measureCaretRoom(editing.dom, scale));
      page.style.setProperty("--paper-runway", String(runway / scale));
    };
    fitCaretRoom();
    // The writer can start typing at once, unless a menu opened while the
    // script was being read has the keys. Another draft put on the paper takes
    // the keys back from wherever they were (`switchTo`).
    const active = document.activeElement;
    if (active === null || active === document.body) editing.focus();
    // And the caret it opened at is on screen: where the writer left it, in
    // the middle of the window, at once rather than gliding down from the top
    // (`caret-centre.ts`); at the top of the script, with the usual room.
    // Asked for directly: ProseMirror's `scrollIntoView` does nothing for a
    // view without focus.
    // Where the writer left the window, when that was kept: the same lines,
    // at the zoom it is now (2026-12-02). Otherwise the caret's line centred.
    const scroller = scrollerOf(page);
    if (opensScrolled !== undefined && scroller !== undefined) {
      stopGlide(scroller);
      scroller.scrollTop = opensScrolled * scale;
    } else if (resumed !== undefined) centreCaretLine(editing, { smooth: false });
    else scrollCaretIntoView(editing);
    // Where it opened, caret and scroll, so a draft only looked at is given no place of its own.
    toolbox.memory.openedAt(placeOnPaper(), file);
    panels.attach(view);
    commentLayer.attach(view, locked);
    drawLockedPill();
    drawDraftPill();
    shown(writing);
    writing.showCounts();
    writing.showGoal();
  };

  /**
   * Take the paper down, to put another draft on it: an open draft's last
   * words saved first, as on leaving (ADR-0028). Answers `false` — the paper
   * still up, and the writer told — when that save failed.
   */
  const closePaper = async (): Promise<boolean> => {
    const writing = session;
    if (writing === undefined) return true;
    commentLayer.flush();
    // The day is recorded on the way, as on closing; trouble with the ledger is closing's to say.
    if (!(await writing.leave({ quiet: true }))) return false;
    await keepPlace();
    contextMenu?.close(false);
    searching?.close();
    session = undefined;
    fitCaretRoom = undefined;
    view?.destroy();
    view = undefined;
    return true;
  };

  // File ▸ Lock this Draft…: for the open draft, never over a locked one or another dialog.
  const openLock = (): void => {
    const showing = desk.showing();
    if (session === undefined || view === undefined || desk.busy() || showing?.kind !== "open") return;
    if (into.querySelector("dialog[open]") !== null) return;
    const open = showing.open;
    void readDrafts(disk, toolbox.project).then(
      (drafts) => {
        const now = desk.showing();
        if (gone || now?.kind !== "open" || now.open !== open || into.querySelector("dialog[open]") !== null) return;
        openLockDialog(into, { names: lockNames(drafts, open), lock: lockAndSay, closed: () => view?.focus() });
      },
      (error: unknown) => toolbox.report(`Write-ist could not read this project's drafts. ${message(error)}`),
    );
  };

  // File ▸ Draft Tree…: every draft, to read a locked one or write in another open one.
  const openTree = (): void => {
    if (session === undefined || desk.busy() || into.querySelector("dialog[open]") !== null) return;
    void readDrafts(disk, toolbox.project).then(
      (drafts) => {
        if (gone || into.querySelector("dialog[open]") !== null) return;
        const showing = desk.showing();
        openDraftTree(into, {
          drafts,
          live: desk.live(),
          reading: showing?.kind === "locked" ? showing.draft.name : undefined,
          read: desk.read,
          moveTo: desk.moveTo,
          lock: showing?.kind === "open" ? openLock : undefined,
          closed: () => view?.focus(),
        });
      },
      (error: unknown) => toolbox.report(`Write-ist could not read this project's drafts. ${message(error)}`),
    );
  };

  // The draft the writer left on the paper, open or locked, as the place
  // memory keeps it; else the open draft they were last in (`drafts.md`); the
  // trunk's when there is no saying — a project made before drafts has only
  // that one (2026-12-02).
  void toolbox.memory.recall().then((kept) => {
    // The panels as the writer left them in this project (2026-12-05).
    hidePanels(hiddenPanelsOf(kept?.[HIDDEN_PANELS_KEY]), false);
    hideComments(kept?.[HIDDEN_COMMENTS_KEY] === "yes", false);
    const left = kept?.["paper"];
    return desk.start(typeof left === "string" ? left : undefined);
  });

  return {
    focus: () => view?.focus(),
    // Ctrl+A with the keys off the paper (2026-12-03): the manuscript's words,
    // a locked draft's too (a selection writes nothing), and the keys on the
    // paper, as Ctrl+A on the paper would leave them. Text positions only, so
    // the surface keeps whatever it keeps out of a selection (the title page).
    selectAll: () => {
      const editing = view;
      if (editing === undefined || hidden) return;
      const { doc } = editing.state;
      editing.dispatch(editing.state.tr.setSelection(TextSelection.between(doc.resolve(0), doc.resolve(doc.content.size))));
      editing.focus();
    },
    // Another workspace's tab: the manuscript saved now, as on switching away
    // (ADR-0028), the caret's place kept, and the paper's menus put away.
    hide: () => {
      hidden = true;
      contextMenu?.close(false);
      searching?.close();
      // Words typed in a card are in the manuscript before it is saved.
      commentLayer.flush();
      void session?.save();
      void keepPlace();
      // The window's selection let go of the hidden paper. Left in it, the next
      // workspace taking focus made the browser lay the whole hidden script out
      // again to move it — switching to Notes, 95 -> 120 ms at 4x throttle
      // once a hidden workspace kept its layout (2026-12-02). The caret is the
      // session's, not the window's: `focus` on the way back puts it back.
      const selection = page.ownerDocument.getSelection();
      if (selection !== null && view !== undefined && selection.anchorNode !== null && view.dom.contains(selection.anchorNode)) {
        selection.removeAllRanges();
      }
    },
    show: () => {
      hidden = false;
      if (zoomStale) {
        zoomStale = false;
        redrawZoom();
      }
      view?.focus();
    },
    // A rename asked for in another workspace waits its turn with the saves.
    relocate: (move) => (session === undefined ? move() : session.moveProject(move)),
    unmount: async () => {
      // Still reading, so there is nothing to save and nothing but a line of
      // text to take down. The read's own continuation sees this and stops.
      if (session === undefined) {
        gone = true;
        toolbox.memory.stop();
        clearInterval(goalClock);
        stopListeningForGoals();
        stopListeningForDraft();
        stopListeningForDetails();
        stopSharingNames();
        stopFillingJumpTo();
        stopListeningForSearch?.();
        page.removeEventListener("contextmenu", onContextMenu);
        sheets.stop();
        stopMarginClicks();
        contextMenu?.close(false);
        panels.dispose();
        commentLayer.dispose();
        window.removeEventListener("resize", redrawZoom);
        document.removeEventListener("scroll", holdCentred, true);
        drawPaperZoom(root, 1);
        drawDeskRoom(root, "fits");
        return true;
      }
      // The final save first, and it decides: the paper comes down only once
      // the writer's last sentence is on disk, a card's words included. A
      // locked draft on the paper has nothing to save: the open draft was
      // saved when it went.
      commentLayer.flush();
      if (!(await session.leave())) return false;
      await keepPlace();

      gone = true;
      toolbox.memory.stop();
      window.removeEventListener("resize", redrawZoom);
      document.removeEventListener("scroll", holdCentred, true);
      clearInterval(goalClock);
      stopListeningForGoals();
      stopListeningForDraft();
      stopListeningForDetails();
      stopSharingNames();
      stopFillingJumpTo();
      session = undefined;
      page.removeEventListener("contextmenu", onContextMenu);
      sheets.stop();
      stopMarginClicks();
      contextMenu?.close(false);
      stopListeningForSearch?.();
      panels.dispose();
      commentLayer.dispose();
      searching?.close();
      view?.destroy();
      view = undefined;
      drawPaperZoom(root, 1);
      drawDeskRoom(root, "fits");
      return true;
    },
  };
}

/**
 * While a key is held, how often the paper is laid out and the panels and
 * cards drawn: a few times a second, so that the keys are not queued behind
 * them (`keys`). Let go, at once.
 */
const HELD_CATCH_UP_MS = 150;

/** Run `act` before the next frame is drawn; soon, in a window that draws none (a test's). */
function nextFrame(act: () => void): void {
  if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(act);
  else setTimeout(act, 0);
}

/** Every way of writing into the paper the webview has, refused, for a locked draft. */
const REFUSE_INPUT = {
  handleDOMEvents: {
    // Typing, deleting, Enter, pasting, dropping, dictation: each is asked for
    // here first, and asked for nothing.
    beforeinput: (_view: EditorView, event: Event) => {
      event.preventDefault();
      return true;
    },
  },
  handleTextInput: () => true,
  handlePaste: () => true,
  handleDrop: () => true,
} as const;

/**
 * The clipboard as the paste rules (#47) take it: the model's own HTML when it
 * came from Write-ist, and the plain text either way.
 */
async function readClipboard(): Promise<{ text: string; html: string }> {
  let text = "";
  let html = "";
  for (const item of await navigator.clipboard.read()) {
    if (item.types.includes("text/html")) html = await (await item.getType("text/html")).text();
    if (item.types.includes("text/plain")) text = await (await item.getType("text/plain")).text();
  }
  return { text, html };
}

/** The four bundled Courier Prime faces, as the PDF embeds them. */
async function courierPrimeFaces(): Promise<CourierPrimeFaces> {
  const read = async (name: string): Promise<Uint8Array> => {
    const response = await fetch(`/fonts/CourierPrime-${name}.ttf`);
    if (!response.ok) throw new Error(`The bundled font ${name} could not be read.`);
    return new Uint8Array(await response.arrayBuffer());
  };
  const [regular, bold, italic, boldItalic] = await Promise.all(
    ["Regular", "Bold", "Italic", "BoldItalic"].map(read),
  );
  return { regular: regular!, bold: bold!, italic: italic!, boldItalic: boldItalic! };
}
