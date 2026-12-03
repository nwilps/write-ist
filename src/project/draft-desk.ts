/**
 * **The draft desk**: which draft is on the paper, and every move from one to
 * another — reading a locked draft, writing in another open one, branching,
 * locking — with what happens when a move fails (ADR-0002, ADR-0025, amended
 * 2026-11-26).
 *
 * It has no window. The Editor hands it the paper (`Paper`) — how to put a
 * draft on it and take one off — and asks it to move; the desk decides the
 * order of the steps and what is put back when one fails, so one test can
 * reach all of it with a paper made of nothing. What is on disk is
 * `drafts.ts`'s.
 *
 * ## When a move fails
 *
 * **One rule: the writer ends where they were, and the project opens there
 * too.** The paper is changed over by closing it — the open draft saved first,
 * as on leaving (ADR-0028) — and opening the other draft. If the paper will not
 * close, nothing has moved. If the other draft will not read, the one before
 * comes back. And a move that had already said, in `drafts.md`, which open
 * draft the project opens in — moving to another open draft, or branching —
 * says the one before again. A branch made and not reached is kept: it is in
 * the Draft Tree, written in when the writer chooses it (nothing the writer
 * has is ever deleted).
 */
import { message } from "../message.ts";
import type { Project } from "./bundle.ts";
import {
  branchFrom,
  CannotChangeDrafts,
  chooseOpenDraft,
  localDay,
  lockDraft,
  lockedDraftFile,
  readDrafts,
  TRUNK,
  type Drafts,
  type LockedDraft,
  type OpenDraft,
} from "./drafts.ts";
import type { Filesystem } from "./filesystem.ts";

/** What the paper shows: an open draft, written in, or a locked one, read with the open one waiting. */
export type OnPaper =
  | { readonly kind: "open"; readonly open: OpenDraft }
  | { readonly kind: "locked"; readonly draft: LockedDraft; readonly live: OpenDraft };

/**
 * The draft whose file is `file`, as it would go on the paper — an open one,
 * or a locked one read with the open draft written in waiting — or
 * `undefined` when no draft of the project has that file.
 */
function paperOf(drafts: Drafts, file: string): OnPaper | undefined {
  const open = drafts.open.find((draft) => draft.file === file);
  if (open !== undefined) return { kind: "open", open };
  const locked = drafts.locked.find((draft) => lockedDraftFile(draft.name) === file);
  return locked === undefined ? undefined : { kind: "locked", draft: locked, live: drafts.active };
}

/** The file in the project's folder a draft on the paper is read from. */
export function fileOnPaper(target: OnPaper): string {
  return target.kind === "open" ? target.open.file : lockedDraftFile(target.draft.name);
}

/** The paper, as the desk moves drafts on and off it: the Editor's, or a test's. */
export interface Paper {
  /**
   * Read a draft, ready to go on the paper. Answers how to put it there —
   * synchronous, and called at once — or `undefined` when it would not read
   * (the writer has been told; nothing was written) or the workspace went.
   */
  readonly read: (target: OnPaper) => Promise<(() => void) | undefined>;
  /**
   * Take the draft on the paper down: an open draft's last words saved first.
   * `false` — the paper still up, and the writer told — when that save failed.
   */
  readonly close: () => Promise<boolean>;
  /** Save the open draft now, a comment card's words included. Answers whether it is all on disk. */
  readonly save: () => Promise<boolean>;
  /** The open draft's bytes as they are now, comments and all. */
  readonly bytes: () => Uint8Array;
  /** Take the comments out of the open draft on the paper, as an edit, and save it. */
  readonly clearComments: () => void;
  /** A move has finished, landed or not: the keys go back to the paper. */
  readonly settle: () => void;
}

export interface DraftDeskPorts {
  readonly filesystem: Filesystem;
  /** The project as it is now: a rename moves its folder while the desk stays up. */
  readonly project: () => Project;
  /** Trouble the writer must see, in words about their drafts. */
  readonly report: (trouble: string) => void;
  /** Whether the workspace has gone: then nothing more is put on the paper. */
  readonly gone: () => boolean;
  /** The day a lock is dated (`localDay`); today unless a test says. */
  readonly today?: () => string;
}

/** What the writer chose in the Lock dialog. */
export interface LockChoice {
  readonly name: string;
  readonly note: string;
  /** *Carry comments forward*: whether the open draft keeps its comments (ADR-0018). */
  readonly carry: boolean;
}

export interface DraftDesk {
  /** Which draft is on the paper; `undefined` until the first is. */
  readonly showing: () => OnPaper | undefined;
  /** The open draft being written in, or waiting while a locked one is read. */
  readonly live: () => OpenDraft;
  /** Whether a locked draft is on the paper. */
  readonly readOnly: () => boolean;
  /** Whether the paper is being changed over, which nothing else may start meanwhile. */
  readonly busy: () => boolean;
  /**
   * The first draft on the paper: **the one the writer left on it**, by its
   * file (`left`, kept in app data), open or locked, while it is still in the
   * project; else the open draft written in (`drafts.md`); else the trunk's.
   * One that will not read gives way to the next. A locked draft opens read,
   * with the open draft written in waiting. Nothing is written (2026-12-02).
   */
  readonly start: (left?: string) => Promise<void>;
  /** Read a locked draft on the paper; the open draft waits, saved. Answers trouble for the Draft Tree to say. */
  readonly read: (draft: LockedDraft) => Promise<string | undefined>;
  /** Write in another open draft, the one the project opens in from now on. Answers trouble for the Draft Tree to say. */
  readonly moveTo: (open: OpenDraft) => Promise<string | undefined>;
  /** From a locked draft back to the open one that waited. */
  readonly returnToLive: () => Promise<void>;
  /** From a locked draft, a new open draft on a branch of its own (2a), written in at once. */
  readonly branch: () => Promise<void>;
  /**
   * Lock the open draft on the paper: its latest words saved, then copied aside
   * with its comments, and its comments taken out of the open draft only if the
   * writer said so (ADR-0018). The writer goes on where they were. Answers
   * trouble for the Lock dialog to say; nothing was locked then.
   */
  readonly lock: (choice: LockChoice) => Promise<string | undefined>;
}

export function draftDesk(ports: DraftDeskPorts, paper: Paper): DraftDesk {
  const { filesystem } = ports;
  let showing: OnPaper | undefined;
  /** Whether a draft is on the paper now: between a `close` and the next `read`, none is. */
  let up = false;
  /** Counts the papers put up, so a lock can tell the one it saved is still there. */
  let papers = 0;
  let switching = false;

  const live = (): OpenDraft => (showing === undefined ? TRUNK : showing.kind === "open" ? showing.open : showing.live);

  /** Read a draft and put it on the paper. Whether it is there. */
  const put = async (target: OnPaper): Promise<boolean> => {
    const mount = await paper.read(target);
    if (mount === undefined) return false;
    showing = target;
    up = true;
    papers++;
    mount();
    return true;
  };

  const close = async (): Promise<boolean> => {
    if (!up) return true;
    if (!(await paper.close())) return false;
    up = false;
    return true;
  };

  /** Change the paper over to `target`. If it will not read, the one before comes back. */
  const switchTo = async (target: OnPaper): Promise<boolean> => {
    if (switching || ports.gone()) return false;
    switching = true;
    try {
      const previous = showing;
      if (!(await close())) return false;
      if (await put(target)) return true;
      if (previous !== undefined && !ports.gone()) await put(previous);
      return false;
    } finally {
      switching = false;
      paper.settle();
    }
  };

  /** `drafts.md` says the project opens in `open` again: the move that changed it did not land. */
  const reopenIn = (open: OpenDraft): Promise<void> =>
    chooseOpenDraft(filesystem, ports.project(), open).catch(() => {});

  return {
    showing: () => showing,
    live,
    readOnly: () => showing?.kind === "locked",
    busy: () => switching,

    start: async (left) => {
      const tried: OnPaper[] = [];
      let active: OpenDraft = TRUNK;
      try {
        const drafts = await readDrafts(filesystem, ports.project());
        if (drafts.trouble !== undefined) ports.report(drafts.trouble);
        active = drafts.active;
        const leftOn = left === undefined ? undefined : paperOf(drafts, left);
        if (leftOn !== undefined) tried.push(leftOn);
      } catch {
        // The folder would not list; the manuscript's own read says so if it matters.
      }
      tried.push({ kind: "open", open: active }, { kind: "open", open: TRUNK });
      const files = new Set<string>();
      for (const target of tried) {
        const file = fileOnPaper(target);
        if (files.has(file)) continue;
        files.add(file);
        if (ports.gone()) return;
        if (await put(target)) return;
      }
    },

    read: async (draft) => {
      await switchTo({ kind: "locked", draft, live: live() });
      return undefined;
    },

    moveTo: async (open) => {
      if (showing?.kind === "open" && showing.open.file === open.file) return undefined;
      const before = live();
      try {
        await chooseOpenDraft(filesystem, ports.project(), open);
      } catch (error) {
        return error instanceof CannotChangeDrafts
          ? error.message
          : `Write-ist could not move to that draft, so you are where you were. ${message(error)}`;
      }
      // Still in the one before, so the project opens there too.
      if (!(await switchTo({ kind: "open", open }))) await reopenIn(before);
      return undefined;
    },

    returnToLive: async () => {
      if (showing?.kind !== "locked") return;
      await switchTo({ kind: "open", open: showing.live });
    },

    branch: async () => {
      if (showing?.kind !== "locked" || switching) return;
      const from = showing.draft.name;
      const before = live();
      let open: OpenDraft;
      try {
        open = await branchFrom(filesystem, ports.project(), from);
      } catch (error) {
        ports.report(
          error instanceof CannotChangeDrafts
            ? error.message
            : `Write-ist could not branch from Draft ${from}, so nothing has been changed. ${message(error)}`,
        );
        return;
      }
      // As moving: the writer is still where they were, so the project opens
      // there too. The branch stays, in the Draft Tree.
      if (!(await switchTo({ kind: "open", open }))) await reopenIn(before);
    },

    lock: async (choice) => {
      if (showing?.kind !== "open" || !up) return "Only an open draft can be locked.";
      const open = showing.open;
      const on = papers;
      if (!(await paper.save())) return "Write-ist could not save your latest words, so nothing was locked. Your draft is as it was.";
      try {
        await lockDraft(filesystem, ports.project(), {
          open,
          name: choice.name,
          bytes: paper.bytes(),
          note: choice.note,
          carried: choice.carry,
          today: ports.today?.() ?? localDay(new Date()),
        });
      } catch (error) {
        return error instanceof CannotChangeDrafts ? error.message : `Nothing was locked, and your draft is as it was. ${message(error)}`;
      }
      // Only on the paper that was locked: not one put up since, nor one taken down.
      if (!choice.carry && up && papers === on && !ports.gone()) paper.clearComments();
      return undefined;
    },
  };
}
