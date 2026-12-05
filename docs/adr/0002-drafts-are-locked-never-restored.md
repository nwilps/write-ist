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

## Summary for agents

A reading aid added for implementing agents; the text below it is the record and wins.

- **Decides:** version history is a sequence of **drafts**. The writer **locks** a draft when it is
  done, which freezes its manuscript and the sidecar content anchored into it (narrowed by
  ADR-0014). A locked draft is **read, never restored**, and is immutable on disk; locking is the
  only thing that mints a name, and names are never reused or rewritten. Undo, autosave and drafts
  are three separate mechanisms.
- **Status:** built, with the dated amendments at the end, which win over the text above them.
- **Open drafts (2026-11-26):** the tip of the trunk and of every branch is an *open draft*, so
  several may be open; one is on the paper at a time. Locking copies the open draft backward and
  never closes it. *Branch from here*, on a locked draft read on the paper, makes a branch's open
  draft. The choice of Revision or Draft is made at the lock, never at the start of a draft.
- **Naming (the last 2026-11-29 amendment replaces every earlier rule):** a draft number on the
  trunk (1, 2), an optional revision `.1` to `.99` (1.1), then on a branch letters without end
  (a … z, aa …) on the **base**, and an optional revision (2a.1). New Draft on a branch is the next
  free letters on its base (2a → 2b), never 2a-2. Lineage is kept in `drafts.md` (`Branched from:`,
  `Follows:`, ADR-0025). Names sort as a person counts them. Older names (2aa, 2a-2) still read,
  and nothing is renamed.
- **Other rules to honour:** a locked draft has a caret but takes no keystrokes; each draft keeps
  its own place (the one place store, ADR-0045); a move that fails leaves the writer where they
  were; no export writes over any draft file (`draftFileAt`); reopening puts the writer on the
  draft left on the paper, locked or open, and writes nothing in the project.
- **The pills:** a locked draft read on the paper has a floating pill beside the workspace bar
  (the name, *Return to live*, *Branch from here*). Every draft has the **draft pill**, directly
  above the project's name (2026-12-04): a Lock and the bare name for a locked draft, a question
  mark and the name its lock will take (`lockNameByDefault`) for an open one. Pressing it opens
  the Draft Tree; it writes nothing.
- **Not built:** a retention policy ("deferred, not denied"); the pill row wrapping on a narrow
  window ("for later").
- **Where to look:** *Branching*; the amendments in order: 2026-11-26 (open drafts, the lock),
  2026-11-29 (the Draft Tree as a map; the next letter on the base; *names are simple*; the quieter
  lock dialog and the locked pill; the caret on the paper), 2026-11-30 (failed moves, exports),
  2026-12-02 (reopening), 2026-12-03 (the draft pill), 2026-12-04 (the pill above the name).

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
  ("Lock as Draft 1.1"), for whichever choice is selected. *(Its words quietened 2026-11-29, in
  the last amendment below: "Lock as 1.1?", and "Lock as 1.1" on the button.)*
- **Naming, exactly.** A name is read from the right:
  - `.R` is a revision: 1.1, 1.2, 2a.1, 2a-2.3.
  - A plain number is a trunk draft: 1, 2, 3.
  - Anything else ends in a **branch**: the locked draft it departs from and **one letter**, a to
    z — 2a, 2b (a second departure from 2), 1.1a (from revision 1.1), 2aa (from 2a; since
    2026-11-29 a branch from 2a is 2b, below) — optionally
    followed by **`-K`**, the branch's K-th new draft, K ≥ 2: 2a-2, 2a-3.
  *(Replaced 2026-11-29, in the last amendment below: a name is a base, letters without end, and
  a revision up to .99; nothing mints a hyphen now, though an older 2a-2 still reads.)*
- **What a lock is called.** On a line (the trunk, or one branch) with no lock yet, the name is
  fixed and nothing is asked: **1** on the trunk, the branch's own name (**2a**) on a branch.
  After that, with L the latest lock on the line:
  - **Revision** → L's draft with the next revision number: 1 → 1.1, 1.1 → 1.2, 2a → 2a.1,
    2a-2.1 → 2a-2.2.
  - **New Draft** → the line's next draft: on the trunk the next plain number (1.1 → 2); on
    branch 2a, **2a-2**, then 2a-3. The hyphen is what keeps 2a's second new draft apart from a
    second departure from 2, which is **2b**: `2a-2` can never be read as a branch, and `2b`
    never as a draft on branch 2a. *(Replaced 2026-11-29, in the last amendment below: New Draft
    on 2a is 2b, the next free letter on its base, never 2a-2; and a revision stops at .99.)*
- **Branch letters** are the first letter no branch from that draft has, locked or open. Twenty-six
  departures from one draft are the most there can be; a twenty-seventh is refused in words.
  *(Superseded 2026-11-29, below: the letter is the next free one on the draft's base, so a branch
  from 2a is 2b, not 2aa.)*
- **Branch from here** is on a locked draft read on the paper. It makes the branch's open draft,
  starting as a copy of that locked draft, and the writer is writing in it at once. Nothing types
  a branch into being: a locked draft on the paper takes no keystrokes at all. *(Amended
  2026-11-29, last section below: it has a caret, which the arrows move, but nothing typed,
  pasted or dropped changes it.)*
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
  refused in words, as before. *(Replaced the same day, in the next amendment: there is no last
  letter — after z comes aa.)*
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

## Amended 2026-11-29, last: names are simple, and the tree carries the lineage (Noah)

Noah's final decision on naming, made the same day. **This replaces every naming rule above** —
the hyphen (2a-2 after 2a), New Draft on a branch counting with it, one letter a to z, and the
refusal after z. Names should be simple and easy to refer to; the Draft Tree shows where each
draft came from, so a name does not have to spell out every parent.

- **A name, exactly**, read left to right:
  - a **draft number** on the trunk: 1, 2, 3;
  - optionally a **revision** of it, `.1` to `.99`: 1.1, 1.99 — a draft with a revision is still a
    draft on the trunk, and a base of its own (1.1);
  - on a branch, then, **letters**, without end, counted as a spreadsheet counts its columns:
    a to z, then aa, ab … az, ba … zz, then aaa, and so on;
  - and optionally a **revision** on the branch, `.1` to `.99`.

  So `1`, `1.99`, `2a`, `2a.1`, `1.1a`, `2aa`, `2aaa.1`. The draft number with its revision, if it
  has one, is the **base** the letters are on: 2a and 2b.3 are on base 2, 1.1a on base 1.1.
- **Revisions stop at .99.** Locking a draft whose latest lock is a .99 (1.99, 2a.99, 1.1a.99)
  offers no Revision: the lock dialog has nothing to choose and says the one name New Draft gives,
  on its button too ("Lock as Draft 2"; "Lock as 2" since the next amendment), with *Carry
  comments forward* off, as it always is for a new draft. The writer may still turn it on.
- **New Draft on the trunk** is the next plain number, as before: 1 or 1.1 → 2.
- **New Draft on a branch is the next free letters on its base.** 2a's open draft locks 2a, 2a.1,
  then New Draft is **2b** (2c if 2b is taken). Never 2a-2, never 3a, and never back onto the
  trunk. The open draft goes on being 2a's — the same file, `manuscript 2a.fountain` — and its
  next locks are 2b.1, 2b.2 (revisions stay flat), then the next free letters again.
- **Every new branch takes the next free letters on the base of the draft it leaves**: from 2, 2a,
  2a.1 or 2b.3 alike, 2a, then 2b, 2c, d, and on. **Each base has its own letters**: from 1.1 or
  1.1a the next is 1.1a, 1.1b, never counted with base 2's.
- **Free** means no draft has those letters on that base: none locked, none open, none named in
  `drafts.md`, under any rule — so an older 2aa or 2a-2 (which holds 2a's letter) is skipped. After
  2z the next is 2aa, or 2ab when an older 2aa is there.
- **There is no last letter.** Nothing is refused for want of one.
- **Names sort as a person counts them**, everywhere they are put in order — the tree, the lists,
  what is next, `drafts.md`: numbers as numbers (1.9 before 1.10), shorter letters before longer
  and then alphabetically (2z before 2aa, 2az before 2ba), a draft before its revisions and those
  before its letters (2, 2.1, 2a). In that order a line's locks are the order they were made in.
- **The tree carries the lineage.** A branch's `Branched from:` in `drafts.md` says where it forked
  (ADR-0025); a new draft on a branch records the lock it came after, as `Follows: 2a.1` (ADR-0025,
  amended with this), which keeps 2b on 2a's row. The cards stay as they are: name, note, day.
- **Nothing is renamed.** Names made under the earlier rules still read, still draw and still count
  as taken: an older `2aa` (a branch from 2a, by its name) is now simply the 27th letter name on
  base 2, and is drawn from 2a when `drafts.md` says nothing else; an older `2a-2` is still 2a's
  second draft, drawn on 2a's row, and its revision is still 2a-2.1. Only the next *new* name
  changes: New Draft after a 2a-2 is the next free letters, never 2a-3. Opening an older project
  writes nothing.

## Amended 2026-11-29: a quieter lock dialog, and the locked pill beside the workspace bar (Noah)

Noah found the lock dialog and the card for a locked draft noisy. Only their words and their place
change; **the naming rules above do not.**

- **The lock dialog says one line: the name, as a question** — "Lock as 1.1?", "Lock as 1?",
  "Lock as 2b?" — with no "Draft" in it, and nothing under it about what locking does. It follows
  the choice as it changes. The button says the same name without the question ("Lock as 1.1").
- **The choice is labelled "Draft or Revision"**, and its two options are **Revision · 1.2** and
  **Draft · 2**. The rest is as before: the first lock on a line, and a lock after a .99, have no
  choice and show none; *Carry comments forward* is on for a revision and off for a new draft, and
  the writer's to flip.
- **The note's box is tall enough for its whole 120 characters** without scrolling, with a very
  dim `used/max` count in its bottom right corner. Typing and pasting stop at the cap, quietly; a
  line break pasted in becomes a space, the note being one line.
- **A locked draft on the paper is said by a pill, not a card in the right-hand column.** It is the
  workspace bar's shape, floating just right of it, the panels' gap between them: the Lock, the
  draft's name, then *Return to live* and *Branch from here* — `🔒 Draft 1.1 · Return to live ·
  Branch from here`. When the window is too narrow for it there it takes a row of its own under the
  bar, centred, rather than covering the tabs or leaving the window.
- **The day it was locked and its note are on a card**, the Draft Tree's own, under the pill while
  the pointer is on the lock and the name: the name, the note and the day in the tree's three steps
  of lightness, a missing one an empty line. The lock and the name are a stop for the keys too,
  before the two buttons, and the card comes up while the keys are on them.
- **An open draft has no such pill.** It has no name until it is locked, so nothing names it.

## Amended 2026-11-29: the caret lands on the paper, and the pill's name opens the tree (Noah)

Opening a locked draft left the keys on the File row, ringed in gold, because a locked draft's
paper could not take them. Noah's decisions:

- **A locked draft has a caret.** The keys land on the paper whenever a draft goes on it — a
  locked one opened from the Draft Tree, Return to live, Branch from here — and when the Draft
  Tree or the lock dialog closes. Read-only stays read-only: the arrows move the caret, and
  typing, deleting, Enter, pasting and dropping change nothing.
- **Each draft keeps its own caret.** The caret goes back where the writer last left it *in that
  draft* — the trunk's open draft, a branch's, or a locked draft they have read — and to the start
  of its first line when they never moved it there. It is no longer carried from one draft into
  the next. The places stay in `places.txt` in app data, never in the bundle (ADR-0009,
  ADR-0012): the trunk's line is the one-per-project line written before drafts, so an older file
  still reads as each project's trunk, and any other draft's line names its file in a fifth field.
  A draft only looked at, the caret never moved, is given no line. A file that will not read is
  never written over (ADR-0008 rule 3). *(Since 2026-11-30 the places are kept in the one place
  store, `workspace-places.txt`, through the toolbox, each draft an item named by its file;
  `places.txt` is still read, never written. What each draft keeps is unchanged. ADR-0045,
  amended.)*
- **No ring the writer did not ask for.** The gold ring (`:focus-visible`, `--colour-accent`) is
  for where Tab puts the keys. Focus the app moves itself goes to the paper, which draws no ring;
  the caret says where the keys are. The ring on File was that same token gold, not a stray
  colour: it showed because the closing dialog handed the keys back to File and the locked paper
  could not take them.
- **The lock and the name on the pill open the Draft Tree**: a click, or Enter or Space while the
  keys are on them. Their card still comes up on hover and focus. *Return to live* and *Branch
  from here* do only what they say, and turn gold (`--colour-accent`) under the pointer.

## Amended 2026-11-30: one rule for a move that fails, and nothing exports over a draft

Recorded with the architecture review's draft desk (`src/project/draft-desk.ts`). Not a new
choice of Noah's: the conservative reading of what is above, made consistent.

- **A move that fails leaves the writer where they were, and the project opens there next time.**
  Moving to another open draft already did this. Branching from a locked draft did not: when the
  new branch would not open, `drafts.md` still said the branch, so the project reopened in a draft
  the writer never reached. It now says the open draft that waited, as moving does. The branch
  made is kept, in the Draft Tree; nothing the writer has is deleted.
- **A locked draft is never written over by an export either.** Export As (PDF and Fountain)
  refused only `manuscript.fountain`, so a PDF or a copy saved as `drafts/1.fountain` replaced a
  locked draft, and one saved as `manuscript 2a.fountain` replaced a branch's open draft.
  `drafts.ts` now says once which files are the project's drafts (`draftFileAt`), and both
  refuse every one of them.

## Amended 2026-12-02: the project opens on the draft left on the paper (pre-MVP trust fixes)

Reopening a project put the writer in the open draft named in `drafts.md`, whatever had been on
the paper — a locked draft being read was closed behind them, and the window opened with the
caret's line centred rather than where they had been reading. Noah's rule for the MVP: **reopening
puts the writer exactly where they left** — the same draft, open or locked, the same caret, the
same scroll.

- **Which draft was on the paper is the Editor's own place** (ADR-0045's one place store, in app
  data, never the bundle): `paper="drafts/1.fountain"`. It is kept when the writer moves to another
  draft, never on opening. The project opens on it while it is still one of the project's drafts;
  else on the open draft written in (`drafts.md`), else the trunk's — each giving way to the next if
  it will not read.
- **A locked draft opens read**, with the open draft written in waiting, as when it is read from the
  Draft Tree; nothing types into it.
- **Opening writes nothing in the project.** `drafts.md` still names the open draft written in, and
  only a move changes it (ADR-0008).
- **Each draft's place gains its scroll**, at the paper's own size, so it opens on the same lines at
  any zoom. A draft whose caret is no longer where it was opens with the caret's line centred, as
  before.

## Amended 2026-12-03: a draft pill at the foot, on every draft (pre-MVP polish)

Noah's list: *"A way to see which Draft you are in at a glance???"* The 2026-11-29 amendment said
an open draft has no pill, because it has no name until it is locked. It now has one, at the foot of
the desk between the project's name and the Goal pill, on every draft:

- **A locked draft**: Lucide's Lock and its name, `1.1`. The floating pill beside the
  workspace bar stays as it was: it carries the two ways on (Return to live, Branch from here); the
  foot's pill only says where the writer is.
- **An open draft**: Lucide's CircleQuestionMark and **the name its lock will take** if the writer
  locks it and changes nothing — the revision when Lock this Draft… offers a choice, the one name
  when it does not. One function says that name (`lockNameByDefault`, `drafts.ts`), and the dialog
  starts on the choice it names, so the pill and the lock cannot disagree
  (`test/app/draft-pill.test.ts` checks it through the real dialog, branches, older names and
  `2aa` included). The question mark says it is not yet a draft's name.
- **Pressing it opens the Draft Tree**, as pressing the name pill opens Edit Project Details and the
  Goal pill opens Goals.
- **It reads `drafts/` and `drafts.md`, and writes nothing.** It is said again when a draft goes on
  the paper and after a lock.
- **It shows the bare name, without the word "Draft"** (Noah, after trying it, 2026-12-03): `🔒 1`,
  `? 1.1`. The icon says what the name is, and the pill takes less of the room beside the paper.
  Its words for a screen reader, and its tooltip, stay full: *Locked draft: Draft 1*, *Open draft,
  will lock as Draft 1.1*. Export As still names a draft `Draft 1.1`, in its list, the file's name
  and the title page.
- **Export As can export any draft** (ADR-0046, amended 2026-12-03): the one on the paper to begin
  with, or any other, open or locked, read from its file and never written. The draft's name can go
  in the file's name and the title page's notes, for that export only.

## Amended 2026-12-04: the draft pill a row above the name

Noah, after trying it: the draft pill moves up a row. It sits **directly above the project's name**,
on the same left edge, a tight gap between them (`--space-pill-stack`, 6px, where pills along a row
are 12px apart), so the two read as a pair: which work, and which draft of it. The Goal pill stays in
the bottom row beside the name. The pill itself is unchanged: the same icon, the bare name, the
tooltip and spoken words, and pressing it still opens the Draft Tree. The keys reach it first, then
the name, then the Goal pill.

The Editor's side columns stop a row higher to leave it room (`--space-column-foot`): on a short
window the scenes panel otherwise covered the draft pill. Moving the Goal pill to the right was
offered and Noah turned it down; the row wrapping on a narrow window is for later.

**Note, 2026-12-05 (Noah's retest of polish pass 2):** the tight gap is gone. Noah found the
stacked gaps different from the side-by-side ones, so the draft pill now sits the pills' one gap
over the name (`--space-pill-gap`, 12px), the same as along a row, between the stacked side
panels, and to the window's edge. `--space-pill-stack` was removed; the rest of the amendment
stands.
