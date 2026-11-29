# Drafts are locked, never restored

Version history for a project is a sequence of **drafts**. The writer works on exactly one
draft at a time and **locks** it when finished, which freezes its manuscript and sidecar
together, permanently. At the moment of locking the writer says whether what follows is a
*revision* of the same draft (1 becomes 1.1) or a new *draft* (1.1 becomes 2). *(Amended
2026-11-26, below: the writer says what the lock itself is, revision or new draft, and the
dialog shows its exact name.)* Locking is
the only thing that mints a number, and numbers are never reused or rewritten.

> **Narrowed by [ADR-0014](0014-anchoring-decides-what-freezes.md).** "Manuscript and sidecar
> together" was too broad. What freezes is the manuscript plus the sidecar content *anchored
> into it*; sidecar content that anchors to nothing — Plan, the Log, notes, project metadata —
> is project-level and never freezes. Everything else in this ADR stands as written.

A locked draft is **read, never restored**. Work always continues forward into a new draft;
nothing ever overwrites live work with older content.

## Considered options

**Automatic snapshots with restore** was the obvious design and is rejected. Restoring pulls
old manuscript text into the present, where it meets sidecar data written against newer
text — anchors that no longer resolve, notes pointing at scenes that have moved. That is the
v1 highlights failure (see ADR-0001's sibling context in `docs/PLANNING.md`) reintroduced
deliberately, as a feature. Locking moves only forward, so the situation cannot arise.

Snapshots also ask the writer to manage a history they did not author. Locking is an act the
writer already performs mentally — "that draft is done" — so the record is a byproduct of
how they already work.

## Branching

The in-progress draft may continue from **any** locked draft, not only the most recent one.
This is not speculative: notes came back on a real screenplay saying an earlier draft was
the one to send, and work continued from there.

Constraints that keep this from becoming a tree to maintain:

- **Exactly one draft is in progress at any moment.** Resuming from an earlier draft is a
  deliberate move, not a parallel state. *(Amended 2026-11-26, below: the tip of the trunk and of
  each branch stays open until it is locked, so several open drafts may exist; the writer
  writes in one at a time.)*
- **A draft's name records its lineage.** Plain numbers run along the trunk — 1, 2, 3 — and
  a letter marks a departure from a locked draft, so resuming from draft 2 when 3 and 4
  already exist locks as 2a, and a second departure from draft 2 locks as 2b. Drafts 3 and 4
  keep their names: a plain number means trunk, a letter means departure, so the asymmetry
  carries meaning rather than being an artifact of ordering. A draft tree shows where each
  chain sits, which is what keeps 2a from reading as older than 4.
- **Nothing is renamed or restamped when the chain moves.** Whether a draft is on the current
  **chain** or **set aside** is computed from where work is happening now, so resuming from a
  set-aside draft simply redraws the chain. Locked drafts are immutable on disk, which is what
  makes locking trustworthy.

## Consequences

- Every lock retains a full copy of the manuscript and sidecar. Disk growth is bounded by
  how often the writer locks, which they control. Retention policy is deferred, not denied.
- Undo/redo remains a separate, session-level mechanism, and autosave a third. Drafts are
  durable and deliberate; undo is neither. Conflating any two of the three is the standard
  mistake this decision exists to avoid.
- Sidecar data anchors into a specific draft. The same anchor in two drafts refers to two
  different places.

## Amended 2026-11-26: open drafts on the trunk and on branches, and naming at the lock (Noah)

Built as Noah approved it. Where this conflicts with the text above, this wins.

- **Several drafts may be open.** The tip of the trunk and the tip of every branch is an *open
  draft*: written in, never locked until the writer locks it. Branching from an earlier locked
  draft (2, while 3 is open on the trunk) makes a new open draft and **does not lock, close or
  touch** the open draft on the trunk. The writer writes in one open draft at a time and moves
  between them from the Draft Tree; the one left is saved first, and stays open. "Exactly one
  draft is in progress" now means only that: one is on the paper.
- **Locking never closes an open draft.** It copies the open draft backward (ADR-0014) and the
  writer goes on in the same open draft, which continues from the lock just made. So every line
  of drafts always has its open draft at its foot.
- **The choice is made at the lock, after the writing — never at the start of a draft.** The
  lock dialog shows the exact name the lock will take, in its sentence and on its button
  ("Lock as Draft 1.1"), for whichever choice is selected.
- **Naming, exactly.** A name is read from the right:
  - `.R` is a revision: 1.1, 1.2, 2a.1, 2a-2.3.
  - A plain number is a trunk draft: 1, 2, 3.
  - Anything else ends in a **branch**: the locked draft it departs from and **one letter**, a to
    z — 2a, 2b (a second departure from 2), 1.1a (from revision 1.1), 2aa (from 2a; since
    2026-11-29 a branch from 2a is 2b, below) — optionally
    followed by **`-K`**, the branch's K-th new draft, K ≥ 2: 2a-2, 2a-3.
- **What a lock is called.** On a line (the trunk, or one branch) with no lock yet, the name is
  fixed and nothing is asked: **1** on the trunk, the branch's own name (**2a**) on a branch.
  After that, with L the latest lock on the line:
  - **Revision** → L's draft with the next revision number: 1 → 1.1, 1.1 → 1.2, 2a → 2a.1,
    2a-2.1 → 2a-2.2.
  - **New Draft** → the line's next draft: on the trunk the next plain number (1.1 → 2); on
    branch 2a, **2a-2**, then 2a-3. The hyphen is what keeps 2a's second new draft apart from a
    second departure from 2, which is **2b**: `2a-2` can never be read as a branch, and `2b`
    never as a draft on branch 2a.
- **Branch letters** are the first letter no branch from that draft has, locked or open. Twenty-six
  departures from one draft are the most there can be; a twenty-seventh is refused in words.
  *(Superseded 2026-11-29, below: the letter is the next free one on the draft's base, so a branch
  from 2a is 2b, not 2aa.)*
- **Branch from here** is on a locked draft read on the paper. It makes the branch's open draft,
  starting as a copy of that locked draft, and the writer is writing in it at once. Nothing types
  a branch into being: a locked draft on the paper takes no keystrokes at all.
- **Undo and the lock.** The open draft never stops at a lock, so its undo history carries on
  through one: Ctrl+Z after a lock changes the open draft, never the locked copy — and straight
  after an unticked *Carry comments forward* it brings the comments back. Moving to another draft
  starts that draft's own history, as opening a project does.

## Amended 2026-11-29: the Draft Tree is a map (Noah)

The Draft Tree draws the lineage as **a map of nodes**, not a list. The naming and lineage rules
above do not change. (Later the same day the naming, the marks, the focus and the cards changed:
see the next amendment.)

- **The trunk runs left to right**: 1, its revisions stepping on from it (1.1, 1.2), then 2, 3,
  ending in the trunk's open draft. A line is in the order it was locked, so a revision sits
  between its draft and the next, drawn a step smaller.
- **A branch forks below the draft it leaves**, one column on, and runs left to right to its own
  open draft. Branches from later drafts sit nearer the line they leave, and a branch's own
  branches come straight under it, so no connecting line crosses another.
- **A node shows only its name and its mark**: `1`, `1.1`, `2a` with the Lock for a locked draft;
  the dot for an open one, filled and gold for the one being written in. An open draft is called
  by its first lock's name before it has one (`1`, `2b`); after that it is the dot at the end of
  its line.
- **Everything else is on a small card of Write-ist's own**, on hover or keyboard focus, never
  a system tooltip: for a locked draft, its note, the day it was locked, and whether its comments
  were carried forward (left out for a lock recorded before that was kept, ADR-0025 amended
  2026-11-29); for an open draft, what it follows and the name or names it will lock as.
- **Keys**: Left and Right walk a line, Left from a branch's first draft going back to the draft it
  left; Down goes to a draft's branches and on to the next branch from the same draft, Up comes
  back; Enter opens the node; Tab goes to Close and Lock this Draft…. A map bigger than the dialog
  scrolls without a bar and keeps the node the keys are on in view.

## Amended 2026-11-29, later: a branch takes the next letter on its base (Noah)

Testing the map, Noah decided that a branch from 2a is 2b, not 2aa. **The rule above that a
branch is its draft's name and a letter is replaced**, for every branch made from now on:

- **A branch takes the next free letter on the base its draft sits on.** The base of a draft on
  the trunk is its own name (2, 1.1); the base of a draft on a branch is the base that branch is on
  (2a, 2a.1, 2a-2 all sit on 2; 1.1a sits on 1.1). So from 2 the branches are 2a, 2b, 2c; from 2a
  or 2a.1 the next is 2b (or 2c when 2b is there); from 1.1, 1.1a; from 1.1a, 1.1b. Never 2aa.
- **Free** means no locked draft, open draft or draft file on that base already has the letter,
  so a branch's name never lands on a draft already there. After z, a branch on that base is
  refused in words, as before.
- **The name no longer says which draft a branch came from** — 2b may come from 2 or from 2a — so
  **`drafts.md` records it**, as `Branched from: 2a` under the branch's own heading (ADR-0025,
  amended the same day). The Draft Tree forks a branch from the draft recorded there.
- **Older projects are read as they were named.** A branch with nothing recorded is read from its
  name, as before: `2aa` departs from 2a, `2a` from 2. Nothing is renamed and nothing is written
  in on opening; an old 2aa stays 2aa, and the next branch from 2a is 2b.

The map changes with it, on the same day's notes:

- **Every open draft's ring is gold, and unfilled**; the only filled one is the open draft being
  written in, with *You are here* and a left-pointing chevron beside it. Locked drafts keep the
  Lock.
- **Nothing is focused when the Draft Tree opens**, so no card is up. The first arrow goes to the
  open draft being written in; Tab still reaches Close and Lock this Draft…; Esc closes.
- **The map sits on a darker ground than the dialog**, with more room between its edge and the
  tree.
- **A node's card says only its name, its note and the day it was locked**, in three steps of
  lightness — the name brightest, the note, then the day. A missing note or day is an empty line,
  never words in its place; an open draft's card is its name alone. What a draft follows, what it
  will lock as and whether its comments were carried forward are no longer on the card; the last
  is still kept in `drafts.md`.
