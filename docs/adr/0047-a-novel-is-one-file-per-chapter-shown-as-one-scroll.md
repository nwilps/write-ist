# A novel is one file per chapter, shown as one scroll

**A novel is stored as one file per chapter and shown as one continuous long scroll. The order of
the chapters is a plain-text order list beside them, and a chapter's file name never changes, so
inserting or moving a chapter touches one line of that list and renames nothing. Only the chapters
near what the writer is looking at are drawn; the rest of the book is held in place by
placeholders of about the right height. This supersedes ADR-0010 in part: its one-file
manuscript, and its rejection of one file per chapter.**

**Status: decided, 2026-12-05 (Noah)** for four things: the storage model (one file per chapter),
the one long scroll, chapter-level virtualisation from the first line of prose code, and the order
list with stable file names. The rest of this ADR is **direction** (the book-page look, the
chapter panel, the Chapters setting, the Enter ladder) or **open** (the list at the end), and each
part says which. Nothing here is built: the prose surface is not in the app.

**Supersedes ADR-0010 in part.** Superseded: *a prose manuscript is one file*, and that ADR's
rejection of one file per chapter. **Still standing:** chapters are headings, prose has no scenes,
and a scene break is an element, not a boundary.

## Summary for agents

A reading aid added for implementing agents; the text below it is the record and wins.

- **Decides (2026-12-05, Noah):** a novel is one file per chapter, shown as one long scroll; the
  book is designed for about 1,200 pages and 100 or more chapters; only chapters near the viewport
  are mounted, from the first line of prose code; chapter order is a plain-text order list, and
  chapter file names never change.
- **Direction, not yet built:** prose looks like a printed book page, not Standard Manuscript
  Format; a table of contents and a chapter panel; a **Chapters** setting in Settings ▸ New
  Project Defaults; Enter once, twice and three times. A fourth Enter for a new Part is
  **Proposed** only.
- **Rules to honour:** the order list is **manuscript**, not sidecar. It is written as safely as
  the chapter text and locked with it. Typing speed must not depend on the length of the book.
  Search, word counts and the chapter list must not need every chapter mounted.
- **Known future change, not made here:** the surface contract (`Surface.file`, ADR-0046) and the
  manuscript session (`src/project/manuscript-session.ts`) assume one manuscript file. Prose will
  need both to learn a work made of many files. That will be a dated amendment to ADR-0046.
- **Where to look:** *What it decides*; *Answering ADR-0010*; *Open questions*. The prose hub,
  [`docs/PROSE.md`](../PROSE.md), holds the same open questions and the picks from Neo.

## The forcing reason

On 2026-12-05 Noah set the target for prose: **very long novels, about 1,200 pages, with 100 or
more chapters.** A typical chapter is about 30 pages, so a book of chapters that length has about
40 of them; a book of 100 or more has shorter ones.

ADR-0010 sized the novel at about 100,000 words and about 600 KB in one file, and leaned on the
400-page speed bar (ADR-0024). A 1,200-page book in one file is three times that bar. One
ProseMirror document that size makes typing, layout, search and memory all grow with the length of
the book. The one-file model cannot meet the new target, and ADR-0010's reasons for rejecting
one file per chapter are answered below.

## What it decides

1. **Novels are stored as one file per chapter but shown as one continuous long scroll.**
   *(Decided.)* The writer sees one book, not a stack of separate documents.
2. **Designed for very long novels: about 1,200 pages, 100 or more chapters, about 30 pages per
   chapter typical.** *(Decided.)* Every choice below is measured against that book.
3. **Chapter-level virtualisation from the start.** *(Decided.)* Only the chapters near the
   viewport are mounted, laid out and drawn, with one small ProseMirror editor for each mounted
   chapter. Every other chapter is a placeholder of estimated height, so the scrollbar still feels
   like one whole book. Typing speed must not depend on the length of the book. Project-wide
   search, word counts and the chapter list must stay efficient, which means they must not need
   every chapter mounted. This is built in from the first line of prose code, not added later.
4. **Prose looks like a printed book page, not Standard Manuscript Format.** *(Direction.)*
   Standard Manuscript Format is a layout for what is sent to an agent or publisher, so it belongs
   to export, not to what the writer sees while writing. The paper for prose is therefore a
   book-like surface, not the screenplay's industry-format sheet. The details of the look are open;
   the font is open too (ADR-0030 says Courier Prime "for now").
5. **Chapter order is a plain-text order list, and chapter file names never change.**
   *(Decided.)* Inserting a chapter touches one line in the order list, and no file is renamed.
   This is model **B1** in
   [`docs/research/prose-manuscript-storage.md`](../research/prose-manuscript-storage.md) §3
   (order in a manifest the reader can read). The research names what B1 costs, and each is a
   consequence here:
   - **The order list is manuscript, not sidecar.** Losing it would lose the book's order, which
     ADR-0003 and ADR-0008 forbid for sidecar data.
   - **It is written as safely as the chapter text** (ADR-0008 rule 5: whole or not at all).
   - **It is locked with the chapters** when a draft is locked (ADR-0002).

   The exact form of the file names and the exact syntax of the order list are **open**.
6. **A table of contents and a chapter panel.** *(Direction.)* The chapter panel works like the
   Scenes panel. ADR-0046 already splits the job: the Editor draws the *Jump to* panel and does
   Previous and Next; the toolbox owns the list; the surface says which element starts a range and
   what the panel is called. For prose that element is a chapter heading and the panel lists
   chapters.
7. **A Chapters setting, on or off, in Settings ▸ New Project Defaults.** *(Direction.)* On for
   Novel, Novella and Short Story; off for Flash Fiction and Poem. It is a **default, not a lock**:
   no format is ever blocked from it (ADR-0006). It would sit where New Project Defaults already
   draws a surface's formatting choices (`Surface.project.formattingChoices`, ADR-0046, amended
   2026-12-02, *the project's files through the contract*). What a work with Chapters off is on
   disk is **open**.
8. **Enter, Enter, Enter.** *(Direction; inspired by Neo, see [`docs/PROSE.md`](../PROSE.md).)*
   Enter once starts a new paragraph. Enter twice makes a scene break (`* * *`, written `***`;
   GLOSSARY: Scene break). Enter three times starts a new chapter. **Proposed, not decided:** a
   fourth Enter starts a new Part.

### What stays the same

- **Each chapter's text is the Pandoc Markdown subset** (ADR-0011, ADR-0023).
- **The document model is flat typed elements** (ADR-0019). A chapter is still a range within a
  file's elements, from one chapter heading to the next; it is now also a file.
- **Prose has no scenes** (ADR-0010, still standing). A scene break is an element, not a boundary.
- **Comments and cut prose are HTML comments** in the text (ADR-0018, ADR-0023).
- **The book is readable without the app** (ADR-0003).
- **One Editor hosts every surface through the surface contract** (ADR-0046).
- **Surfaces are expensive and few** (ADR-0005). **Poetry is a prose format**, not a surface.
- **1.0 means screenplays and prose both solid** on Linux, Windows and macOS (Noah; the three
  platforms are ADR-0001's).
- **`ch:` is kept for prose chapters** as a search command (ADR-0046, amended 2026-12-05).
- **New Project lists Novel, Short Story, Novella, Flash Fiction and Poem dimmed**, tagged *soon*
  (`COMING_FORMATS`, `src/project/marker.ts`).

## Considered options

- **One file per draft, as ADR-0010 decided.** Rejected. A single 1,200-page ProseMirror document
  makes typing, layout, search and memory grow with the length of the book. Virtualising inside
  one document is possible, but every edit still lands on the one document and every save writes
  the whole book.
- **Order in numbered file names (B2).** Rejected. Reading order is plain from a folder listing,
  which is its strength, but inserting or moving a chapter renames the files after it. Anything
  keyed by a file's name breaks, and a writer renaming a file by hand changes the book's order.
- **A chapter tree held in the sidecar (C).** Still rejected, for ADR-0010's reasons: it fails
  ADR-0003, because the reading order is lost without the app, and ADR-0008, because boundaries
  held only in the sidecar are not anchors.
- **An order list beside chapter files whose names never change (B1).** **Chosen.** A move or an
  insert is one line of the order list, and nothing is renamed. Its costs are the three
  requirements in item 5.

## Answering ADR-0010

ADR-0010 gave three reasons for rejecting one file per chapter. Honestly, against the new target:

- **"Easier moving and overview is an editor concern."** This still holds, and now it is how the
  move is done: moving a chapter is one line of the order list.
- **"Crash safety is covered by atomic saves (ADR-0008)."** No longer enough on its own. One file
  saved whole cannot half-save; a book of many files plus an order list can. ADR-0008 rules 5 and
  6 need a story for many files. That story is **open**.
- **"Sync and version control are covered by sync being rejected (ADR-0003)."** Unchanged. Sync
  stays out of scope.

ADR-0010's other points stand: publishers want a single `.docx`, which is an export, and that
compile is an open question below.

## Consequences

- **The reading order is recoverable without the app.** The order list is plain text and it is
  manuscript, so a reader with a text editor can read the book in order.
- **Every save is no longer one file.** A change to the order list and a change to a chapter may
  land together, which is a multi-file save. How it stays whole after a crash is open.
- **The surface contract and the manuscript session assume one manuscript file.** `Surface.file`
  (`src/surface.ts`) names one file; the manuscript session (`src/project/manuscript-session.ts`)
  takes one manuscript; `MANUSCRIPT_FILE` (`src/project/bundle.ts`) is one name; and the drafts
  code (`src/project/drafts.ts`) treats an open draft as one file and a lock as one file. Prose
  will need the contract and the session to learn a work made of many chapter files. **This is a
  known future amendment to ADR-0046 and a future change to `src/project/`, and neither is made
  here.** ADR-0046's caution still holds: nothing is added to the contract "for prose" until
  prose is being built. The shape of the new part of the contract is open.
- **What this changes in other records.** Each is marked with a dated note and a pointer here, not
  rewritten:
  - **ADR-0004** names ADR-0010 (one file per draft) as prose's counterpart; for a novel it is now
    one file per chapter.
  - **ADR-0010** is superseded in part; its body stays as it was.
  - **ADR-0011** says one file per draft on both surfaces; for a novel each chapter is a file.
  - **ADR-0024** names a 400-page bar; for prose the target is about 1,200 pages in 100 or more
    chapters, by chapter-level virtualisation. The screenplay's bar is unchanged.
  - **ADR-0025** shows `manuscript.md` as the prose draft and a lock as one file; for a novel both
    are open.
  - **ADR-0046** assumes one manuscript file; the sorting table's rows for the boneyard and the
    title page are corrected, and an amendment records the future change.
  - **`GLOSSARY.md`**: Chapter, Format, Manuscript and Bundle gain a pointer; the **Chapter order
    list** is a new entry.

## Open questions

None of these is decided. The same list is kept in [`docs/PROSE.md`](../PROSE.md); the two are
kept in step.

1. **Drafts and locking across chapter files.** Today an open draft is one file for its life and a
   lock is one file written once (ADR-0002, ADR-0025). What is an open draft for a work of many
   files: one folder per draft? Does a lock copy every chapter file and the order list? How do
   ADR-0008 rules 5 and 6 (whole or not at all; no disagreement after a crash) scale to many files
   plus the order list? *This is where a writer could lose words.*
2. **Comments and cut prose across chapters.** A comment may nest and cross (ADR-0018). Can one
   cross a chapter file's edge? The same for cut prose (`<!--cut-->`, ADR-0023). *Each is one
   construct in one file today.*
3. **Undo across files.** One undo history for the whole scroll, or one per chapter? What does
   Undo do after Backspace at a chapter's start merges it into the one before (adopted from Neo
   as undoable)? *A merge changes two files and the order list at once.*
4. **Compiling exports.** How is one DOCX, EPUB or PDF made from many files, and how is one chapter
   exported alone? Neo's export is the inspiration. *Publishers take one file.*
5. **Front matter, dedications, prologues, epilogues and indexes.** Where do they live: separate
   files, a special first file, chapter kinds? ADR-0011 and ADR-0023 give prose typed front and back
   matter, and ADR-0046's sorting table said nothing like a title page is planned for prose (now
   corrected to point here). *They do not number like chapters.*
6. **Chapter kinds and Parts.** Neo's items 19 and 20, the proposed fourth Enter, and whether
   chapter numbers restart after each Part. *Numbering is derived, so the rule must be set once.*
7. **File names and the order list's syntax.** What exactly are they? What happens when someone
   edits the order list, or renames or adds a chapter file, outside the app (ADR-0031)? *A
   reader's edits must never lose a chapter.*
8. **A work with Chapters turned off.** What is it on disk: one file, or the same folder shape with
   one chapter? Can the writer turn Chapters on later? ADR-0005 refuses a change of surface, but
   this is a change within one surface. *It decides whether short works need a migration.*
9. **The other prose formats.** Do Short Story, Novella, Flash Fiction and Poem share the novel's
   storage when Chapters is on? *One shape is cheaper to keep safe than several.*
10. **The paper for prose.** The book-page look, the font (ADR-0030 says Courier Prime for now),
    and what a page means. A novel's length is words, not pages. What do the counts pill and `pg:`
    mean for prose? When might the two-page printed view come? *ADR-0046 makes `pg:` the Editor's,
    for every surface.*
11. **Contract and session changes.** How `Surface.file`, the manuscript session and
    `MANUSCRIPT_FILE` learn a work of many files, and whether the Editor must host many mounted
    editors at once. Today the session holds one editing state for one manuscript. *This is the
    amendment to ADR-0046 noted above.*
12. **The real prose corpus, and a test book.** Issue #10 is closed with a stand-in fixture
    (`test/fixtures/Republic-manuscript.md`, a public-domain text), but there is still no writer's
    prose corpus, and ADR-0023 calls round-tripping real prose the largest untested claim. A
    1,200-page synthetic test book, for measuring typing, scrolling, search, word counts and
    memory, is **wanted, not scheduled** (Noah declined to start it on 2026-12-05). When does each
    happen? *The numbers prove item 3.*
13. **Search, word counts and goals across chapters.** They must stay efficient. How: an index,
    reading files on demand, something else? *They must not need every chapter mounted.*
14. **Import from Neo's approach** (Neo item 42). When? *Import is wanted and hard.*
