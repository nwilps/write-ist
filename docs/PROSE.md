# Prose

The prose hub: how Write-ist will hold and show novels, short stories and poems, what is decided,
and what is still open. Written 2026-12-05.

## Summary for agents

A reading aid added for implementing agents; the hub below it is the reference, the ADRs it names
are the record, and where this hub and an ADR disagree, the ADR wins.

- **What it describes:** the prose surface's design, which is not built in the app. Its file model
  is in `src/prose/`. The storage decision is
  [ADR-0047](adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md): **a novel is one
  file per chapter, shown as one continuous long scroll**, superseding ADR-0010 in part.
- **Status:** decided 2026-12-05 (Noah): one file per chapter, one long scroll, chapter-level
  virtualisation from the first line of prose code, and a plain-text order list with chapter file
  names that never change. The look, the chapter panel, the Chapters setting and the Enter ladder
  are direction. A fourth Enter for a new Part is **Proposed** only. Everything in *Open
  questions* is undecided.
- **Rules to honour:**
  - Typing speed must not depend on the length of the book. Search, word counts and the chapter
    list must not need every chapter mounted.
  - The order list is manuscript, not sidecar: written as safely as the text, and locked with it.
  - Formats set defaults, never restrictions (ADR-0006): no prose format is blocked from chapters.
  - Until prose is being built, add nothing to the surface contract "for prose" (ADR-0046).
  - Words: "the paper" is the sheet the writer types on; "a page" is the counted unit
    ([`GLOSSARY.md`](../GLOSSARY.md): Page, Paper).
- **Where to look:** §2 for the design in one page; §3 for where today's code assumes one
  manuscript file; §4 for what is decided where; §5 for the picks from Neo; §6 for the open
  questions, kept in step with ADR-0047's.

---

## 1. Where prose stands today

As of 2026-12-05:

- **The file model exists.** `src/prose/` reads and writes a prose manuscript as a flat sequence of
  typed elements, in the Pandoc Markdown subset (ADR-0011, ADR-0019, ADR-0023): `document.ts`,
  `parse.ts`, `serialise.ts`, `import.ts`, `marks.ts`. It is tested in `test/prose/` (structure,
  marks, quotes and verse, cuts and notes).
- **There is a fixture.** `test/fixtures/Republic-manuscript.md` is a public-domain text built for
  the tests (661,745 bytes, in three parts). It closed issue #10, which said prose had no corpus,
  no fixture and no round-trip gate. There is still **no writer's prose corpus**: ADR-0023 calls
  round-tripping real prose the largest untested claim in the design.
- **Nothing is in the app.** No prose surface, no prose paper, no prose export. New Project shows
  Novel, Short Story, Novella, Flash Fiction and Poem dimmed, tagged *soon*; they cannot be picked
  (`COMING_FORMATS`, `src/project/marker.ts`).
- **The file model is one file.** `src/prose/` models one manuscript. Nothing in it knows about
  chapter files or an order list yet.

## 2. The design in one page

Decided by Noah on 2026-12-05, unless marked otherwise:

1. **Novels are stored as one file per chapter but shown as one continuous long scroll.**
2. **Designed for very long novels:** about 1,200 pages, 100 or more chapters, about 30 pages per
   chapter typical. At that length a book has about 40 chapters; 100 or more means shorter ones.
3. **Chapter-level virtualisation from the start.** Only chapters near the viewport are mounted,
   laid out and drawn, with one small ProseMirror editor for each. Everywhere else is a placeholder
   of estimated height, so the scrollbar still feels like one whole book. Typing speed must not
   depend on book length. Search, word counts and the chapter list must stay efficient without
   every chapter mounted. Built in from the first line of prose code, not added later.
4. **Prose looks like a printed book page, not Standard Manuscript Format.** *(Direction.)*
   Standard Manuscript Format is for submission output, not for what the writer sees. So the paper
   for prose is a book-like surface, not the screenplay's industry-format sheet. Details are in §5
   (item 1); the font is open.
5. **Chapter order is a plain-text order list, and chapter file names never change.** Inserting a
   chapter touches one line in the list and renames nothing. Because the list holds the book's
   order, it is manuscript: written as safely as the text, and locked with it. The names' form and
   the list's syntax are open.
6. **A table of contents and a chapter panel**, like the Scenes panel. *(Direction.)*
7. **A Chapters setting**, on or off, in Settings ▸ New Project Defaults: on for Novel, Novella
   and Short Story; off for Flash Fiction and Poem. A default, never a lock. *(Direction.)*
8. **Enter, Enter, Enter.** *(Direction.)* Once: a new paragraph. Twice: a scene break (`***`).
   Three times: a new chapter. **Proposed:** four times, a new Part.
9. **Unchanged:** each chapter's text is the Pandoc Markdown subset (ADR-0011); elements are flat
   and typed (ADR-0019); a chapter is a range within a file's elements, and now also a file; prose
   has no scenes; comments and cut prose are HTML comments (ADR-0023); the book is readable without
   the app (ADR-0003); one Editor hosts every surface (ADR-0046); surfaces are expensive and few,
   and poetry is a prose format (ADR-0005); 1.0 means screenplays and prose solid on Linux, Windows
   and macOS; `ch:` is kept for chapters; the prose formats stay dimmed at New Project until the
   surface exists.

One book, on disk and on screen (the names are placeholders; the real ones are open):

```
On disk                                On screen: one long scroll
-------                                --------------------------
order list   (plain text, manuscript)  [ placeholder: chapters 1-11, estimated height ]
  chapter A                            [ chapter 12, mounted: its own small editor     ]
  chapter B                            [ chapter 13, mounted: the caret is here        ]
  chapter C                            [ chapter 14, mounted                           ]
  ...                                  [ placeholder: chapters 15-104, estimated height ]
chapter A file  (Pandoc Markdown)
chapter B file
...
```

Move a chapter and only the order list changes. Scroll and the mounted window moves with you.

## 3. How it plugs into the app

**One Editor, one contract.** The prose surface fills the surface contract (`src/surface.ts`,
[ADR-0046](adr/0046-one-editor-hosts-every-surface-through-a-surface-contract.md)) and reaches the
application only through the Editor and the toolbox (version 3,
[`WORKSPACES.md`](WORKSPACES.md)). Anything it cannot fill is a gap in the contract.

- **Jump to.** The Editor draws the panel and does Previous and Next; the toolbox owns the list;
  the surface says which element starts a range and what the panel is called. For prose: a
  chapter heading, and a chapter panel.
- **Search.** `pg:` and `cm:` are the Editor's, for every surface. `ch:` is kept for prose's
  chapters and is not built (ADR-0046, amended 2026-12-05). What `pg:` means for prose is open.
- **Comments.** The cards, tint and connector are the Editor's; prose writes a comment as an HTML
  comment (ADR-0018, ADR-0023).
- **Notes and Plan** are workspaces of their own. Plan's cards do not refer to the manuscript
  (ADR-0013), so neither needs to know which surface a project runs.
- **Settings.** New Project Defaults draws each project type's formatting choices from its surface
  (`Surface.project.formattingChoices`, ADR-0046, amended 2026-12-02). The Chapters setting would
  be one of the prose surface's choices. ADR-0046 names a gap: `details.md` still keeps formatting
  under the screenplay's names.
- **New Project.** The prose types are listed, dimmed, until the surface exists.

**Where today's code assumes one manuscript file** (read 2026-12-05; nothing here is changed):

| Where | What it assumes |
| --- | --- |
| `Surface.file`, `src/surface.ts` | A surface has one manuscript file in the bundle (`manuscript.fountain`). |
| The manuscript session, `src/project/manuscript-session.ts` | One manuscript open for writing, held as one editing state, saved by one routine. |
| `MANUSCRIPT_FILE`, `src/project/bundle.ts` | One name, `manuscript.fountain`; its comment says prose's would be `manuscript.md`. |
| `src/project/drafts.ts` | An open draft is one file (`manuscript.fountain`, `manuscript 2a.fountain`); a lock is one file (`drafts/1.fountain`). |
| [ADR-0025](adr/0025-what-a-bundle-holds-on-disk.md)'s layout | `manuscript.md` as the prose draft; a locked draft as one file. |

Prose will need the contract and the session to learn a work of many chapter files. That is a
known future amendment to ADR-0046 and a future change to `src/project/`, recorded in ADR-0047 and
not made.

## 4. Decisions and where they live

| Decision | Status | Where |
| --- | --- | --- |
| A novel is one file per chapter, shown as one long scroll | Decided, 2026-12-05 | ADR-0047 |
| Designed for about 1,200 pages, 100 or more chapters | Decided, 2026-12-05 | ADR-0047 |
| Chapter-level virtualisation from the first line of prose code | Decided, 2026-12-05 | ADR-0047 |
| Chapter order in a plain-text order list; file names never change | Decided, 2026-12-05 | ADR-0047 |
| The order list is manuscript, written safely, locked with the text | Decided (consequence) | ADR-0047 |
| Exact file names and order-list syntax | Open | §6 |
| Prose looks like a printed book page, not Standard Manuscript Format | Direction | ADR-0047, this doc |
| The font for prose | Open (Courier Prime for now) | ADR-0030 |
| Table of contents and a chapter panel | Direction | ADR-0047, ADR-0046 |
| Chapters setting in New Project Defaults, a default never a lock | Direction | ADR-0047, ADR-0006 |
| Enter once: new paragraph | Direction | ADR-0047, §5 |
| Enter twice: scene break | Direction | ADR-0047, §5 |
| Enter three times: new chapter | Direction | ADR-0047, §5 |
| Enter four times: new Part | **Proposed** | ADR-0047, §5 |
| Chapters are headings; prose has no scenes; a scene break is an element | Decided, still standing | ADR-0010 |
| Pandoc Markdown subset | Decided | ADR-0011, ADR-0023 |
| Flat typed elements | Decided | ADR-0019 |
| Comments and cut prose are HTML comments | Decided | ADR-0018, ADR-0023 |
| Poetry is a prose format, not a surface | Decided | ADR-0005 |
| `ch:` kept for chapters | Decided (reserved, not built) | ADR-0046 |
| Neo picks (§5) | Noah's picks, 2026-12-05 | this doc |

## 5. Learned from Neo

[Neo](https://github.com/hughhowey/neo) is a free, open-source (MIT) writing app for novelists by
Hugh Howey. Write-ist takes inspiration from it and copies no code without a licence check. What
follows are Noah's picks from 2026-12-05, written in Write-ist's words, not Neo's. The numbers are
those of the feature list Noah worked from (Neo's code on `main` at version 2.0.1). Neo's
screenplay features are left out.

### Adopting

- **1. A book-like paper.** A large decorative first letter at the start of each chapter, a body
  font the writer chooses, and the rest of the printed-book look. Themes are handled by Write-ist's
  own theme plans (ADR-0030), not Neo's.
- **3. Smart punctuation.** Two hyphens become a dash, three full stops an ellipsis, and quotes
  curl the right way, including in pasted text.
- **4. Automatic capitals.** A sentence starts with a capital and a lone "i" becomes "I". Undo
  straight after puts the lowercase back, and poetry is left alone.
- **6. Flush and poetry paragraphs.** Shift+Enter starts a paragraph with no indent (for a sign, a
  list, a letter in the story); another key starts an indented poetry paragraph; a plain Enter
  goes back to normal prose. Noah: "pretty cool".
- **8. Typing never goes off-screen.** Adopted in spirit only: Write-ist manages its own
  auto-scrolling.
- **9. Picks up where you left off.** Reopening a work returns the writer to the same chapter,
  paragraph and letter. The same philosophy as the screenplay's (GLOSSARY: Writer's place), and it must cover
  drafts and revisions, which Neo does not have.
- **14. Enter, Enter, Enter.** Once, a new paragraph; twice, a scene break; three times, a new
  chapter. **Proposed:** a fourth Enter for a new Part (Noah floated it; not decided).
- **15. Guard rails.** Enter on a scene break line does nothing; inside a poetry or flush
  paragraph, Enter returns to normal prose. How Enter behaves on dedications, prologues,
  epilogues and indexes needs further thought.
- **16. Backspace merges chapters.** Backspace at the very start of a chapter merges it into the
  one before, and Undo brings the split back.
- **17. A single-chapter work shows no heading.** Add a second chapter and the first becomes
  Chapter 1.
- **18. Chapters number themselves.** Insert a chapter anywhere and the rest renumber; the writer
  never types "Chapter 12".
- **23. A printed-page view.** The book shown as two pages side by side. Noah: "could be cool".
  Later.
- **35. Plain files, no account, one file per chapter, safe writes.** Now ADR-0047.
- **41. Export.** Loved. EPUB ready for Amazon's KDP, Word (DOCX), PDF with page numbers and
  bookmarks, HTML, Markdown and plain text, of one chapter or the whole work. Neo's export code is
  to be studied.
- **42. Import.** Word, plain text and Markdown, with chapters and scene breaks found
  automatically. Wanted, and hard. Peek at Neo's approach later.
- **50. Design principles.** See the end of this section.

### Our own way / needs further thought

- **5. Emphasis by asterisks.** A writer may type Markdown syntax if they like, but Write-ist
  handles inline formatting its own way.
- **19. Chapter kinds.** Marking a chapter as a dedication, epigraph, prologue, epilogue,
  unnumbered chapter, and so on. Noah likes it; Write-ist needs its own design.
- **20. Parts.** A Part with its own page, and chapter numbers that may restart after each Part.
  Maybe a writer's preference; needs thought.
- **21. A chapter list.** Write-ist plans a chapter panel like the Scenes panel, plus a table of
  contents, rather than Neo's slide-out list.
- **31. Honest word counts.** Moving words between chapters does not count as new writing. Fair,
  and it fits, but Write-ist has its own goals system: words written are words added minus words
  cut, and moving text adds nothing (ADR-0040; GLOSSARY: Words written).
- **36. Save cadence.** Maybe learn from Neo's timing, or keep Write-ist's own autosave
  (ADR-0028). Needs thought.

### Maybe future

- **11. Vim keys**, off by default. They would be for all surfaces.
- **12. Accented letters on a held key** (macOS).
- **13. Hiding switched-off features** from the menus entirely. Write-ist's own way.
- **25. Combining several works into one volume:** a trilogy, an omnibus, a collection that exports
  as one. Write-ist's own system.
- **32. Placeholders.** A marker for a name or fact to look up later, with a list of them all.
  Write-ist's own system, possibly for all surfaces.
- **33. Darlings.** Taking a passage out of the work without losing it. This is the same idea as
  Write-ist's boneyard, and as cut prose (`<!--cut-->`, ADR-0023; GLOSSARY: Boneyard). Write-ist's
  own system, to be decided.
- **37. Snapshots.** Unsure how they fit beside drafts; needs thought.
- **38. Daily zip backups.** Unsure; needs thought.
- **47. Stat boxes for game-style fiction.** Far future, and may be out of scope.
- **48. Footnotes and endnotes.** Far out of near-term scope.
- **49. Translations of the app.** Far future; Write-ist's own approach, perhaps borrowing ideas.

### Not decided

- **39. Email yourself a dated PDF with a SHA-256 fingerprint.** Firm NOT DECIDED.

### Not adopting

- **2. Menus and panels that fade away.** Write-ist manages its panels its own way.
- **10. Asking on first launch whether the writer plans ahead.**
- **22. Reordering by dragging outline cards.** Write-ist has its own plan cards.
- **24. A bookshelf as the home screen.** Write-ist has its own home screen and project system.
- **26. Pen names.**
- **29. A locked writing mode that is hard to leave.** (Neo removed it too.)

**Already have, or handled our own way** (no action):

- **7. Typewriter scrolling.** Write-ist's own plans.
- **27. Full screen.** Handled our own way.
- **28. Focus mode.** Handled our own way.
- **30. A progress screen.** Write-ist already has writing goals (ADR-0040).
- **34. Outline notes shown in the manuscript.** Handled by Write-ist's own system.
- **40. Sync through a shared folder.** Handled our own way; sync is out of scope (ADR-0003).

### Design principles (item 50)

Neo's four rules, adopted by Noah as stated principles ("Great philosophy!"):

1. **Never interrupt a writer mid-sentence.** Spellcheck runs only when asked (ADR-0032), and a
   change made outside the app is handled quietly (ADR-0031).
2. **Keep the interface invisible until it is needed.** The side panels can be hidden (ADR-0046,
   amended 2026-12-05).
3. **Never throw words away.** A locked draft is never restored over live work (ADR-0002), the
   boneyard and cut prose keep removed text in the file (ADR-0023), and the app changes a writer's
   file only in the ways ADR-0020 lists.
4. **Store books as plain files, not a database.** A bundle holds only text and is readable
   without the app (ADR-0003, ADR-0009); autosave writes those files directly (ADR-0028).

## 6. Open questions

None of these is decided. The same list is in ADR-0047; keep the two in step. When work on one
starts, it becomes a GitHub Issue, as AGENTS.md asks of every open question.

1. **Drafts and locking across chapter files.** Today an open draft is one file for its life and a
   lock is one file written once (ADR-0002, ADR-0025). What is an open draft for a work of many
   files: one folder per draft? Does a lock copy every chapter file and the order list? How do
   ADR-0008 rules 5 and 6 scale to many files plus the order list? *This is where a writer could
   lose words.*
2. **Comments and cut prose across chapters.** A comment may nest and cross (ADR-0018). Can one
   cross a chapter file's edge? The same for cut prose (`<!--cut-->`, ADR-0023). *Each is one
   construct in one file today.*
3. **Undo across files.** One undo history for the whole scroll, or one per chapter? What does Undo
   do after Backspace merges two chapters (Neo item 16, adopted)? *A merge changes two files and
   the order list at once.*
4. **Compiling exports.** How is one DOCX, EPUB or PDF made from many files, and one chapter
   exported alone? Neo's export is the inspiration. *Publishers take one file.*
5. **Front matter, dedications, prologues, epilogues and indexes.** Separate files, a special first
   file, chapter kinds? ADR-0011 and ADR-0023 give prose typed front and back matter; ADR-0046's
   sorting table now points here. *They do not number like chapters.*
6. **Chapter kinds and Parts** (Neo items 19 and 20), the proposed fourth Enter, and whether
   numbers restart after each Part. *Numbering is derived, so the rule must be set once.*
7. **File names and the order list's syntax.** What exactly are they? What happens when someone
   edits the order list, or renames or adds a chapter file, outside the app (ADR-0031)? *A reader's
   edits must never lose a chapter.*
8. **A work with Chapters turned off.** One file, or the same folder shape with one chapter? Can
   the writer turn Chapters on later? ADR-0005 refuses a change of surface, but this is within one
   surface. *It decides whether short works need a migration.*
9. **The other prose formats.** Do Short Story, Novella, Flash Fiction and Poem share the novel's
   storage when Chapters is on? *One shape is cheaper to keep safe than several.*
10. **The paper for prose.** The book-page look, the font (ADR-0030: Courier Prime for now), and
    what a page means. A novel's length is words, not pages: what do the counts pill and `pg:` mean
    for prose? When might the two-page printed view come? *`pg:` is the Editor's, for every
    surface.*
11. **Contract and session changes.** How `Surface.file`, the manuscript session and
    `MANUSCRIPT_FILE` learn a work of many files, and whether the Editor must host many mounted
    editors at once. Today the session holds one editing state for one manuscript. *It is the
    future amendment to ADR-0046.*
12. **The real prose corpus, and a test book.** Issue #10 is closed with a stand-in fixture, but
    there is no writer's prose corpus, and ADR-0023 calls round-tripping real prose the largest
    untested claim. A 1,200-page synthetic test book, for measuring typing, scrolling, search, word
    counts and memory, is **wanted, not scheduled** (Noah declined to start it on 2026-12-05).
    *The numbers prove the virtualisation.*
13. **Search, word counts and goals across chapters.** They must stay efficient. How: an index,
    reading files on demand, something else? *They must not need every chapter mounted.*
14. **Import from Neo's approach** (Neo item 42). When? *Import is wanted and hard.*

## 7. Reading list

| Read | What it still gives you | What is stale |
| --- | --- | --- |
| [ADR-0003](adr/0003-local-first-and-readable-without-the-app.md) | Readable without the app: why the order list is plain text. | Nothing. |
| [ADR-0005](adr/0005-surfaces-are-engines-formats-are-manifests.md) | Surfaces are few; formats are data; poetry is a prose format. | Its opening format list (marked). |
| [ADR-0006](adr/0006-formats-set-defaults-never-restrictions.md) | Why Chapters is a default, never a lock. | Nothing. |
| [ADR-0008](adr/0008-sidecar-integrity-rules.md) | Whole-or-nothing saves (rules 5 and 6); anchors. | Nothing; its many-file story is open. |
| [ADR-0010](adr/0010-a-prose-manuscript-is-one-file.md) | Chapters are headings; no scenes; a scene break is an element. | One file per draft, and its rejection of one file per chapter (ADR-0047). |
| [ADR-0011](adr/0011-prose-manuscripts-are-pandoc-markdown.md) | The Pandoc Markdown subset each chapter is written in. | "One file per draft" for a novel (marked). |
| [ADR-0019](adr/0019-the-document-model-is-flat-typed-elements.md) | Flat typed elements; chapters as ranges. | Nothing. |
| [ADR-0020](adr/0020-what-write-ist-may-change-in-a-writers-file.md) | What the app may change in a writer's file. | Nothing. |
| [ADR-0023](adr/0023-the-prose-surfaces-vocabulary-and-syntax.md) | Prose's elements, comments and cut prose, front and back matter. | Nothing directly. |
| [ADR-0024](adr/0024-the-engine-owns-the-count-the-webview-draws.md) | ProseMirror; the serialiser writes the file. | The 400-page bar, for prose (marked). |
| [ADR-0025](adr/0025-what-a-bundle-holds-on-disk.md) | The bundle's layout; drafts on disk. | `manuscript.md` and one-file locks, for prose (marked). |
| [ADR-0030](adr/0030-look-is-data-two-typefaces-and-no-styling-value-in-code.md) | Look is data; themes; Courier Prime for prose "for now". | Nothing. |
| [ADR-0045](adr/0045-every-workspace-is-given-one-versioned-toolbox.md) | The toolbox and its versioning rule. | Nothing. |
| [ADR-0046](adr/0046-one-editor-hosts-every-surface-through-a-surface-contract.md) | The surface contract; *Jump to*; search commands. | Its one-manuscript-file assumption, for prose (amended 2026-12-05). |
| [ADR-0047](adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md) | The storage decision and the open questions. | New. |
| [Prose manuscript storage](research/prose-manuscript-storage.md) | How other tools store a book; models A, B1, B2 and C. | Nothing: it weighs the models and recommends none. ADR-0047 chose B1. |
| [Prose publishing standards](research/prose-publishing-standards.md) | What publishers and ebook platforms ask for. | Nothing known. |
| [`WORKSPACES.md`](WORKSPACES.md) §5 | Prose as the proof of the contract. | Nothing. |
