# Write-ist v2 — setup & planning checklist

Working order agreed 2026-09-10. Phases 0–4 are the setup, kept as history. **Phase 5 is the
detailed record of what is built and what is not** — the single status source. The Status sections
of `README.md` and `AGENTS.md` are short summaries of it; when a change changes what the app can do,
this file is updated first and they follow.

Rule for the whole list: **timebox the setup.** v1 got built while procrastinating on the
screenplay it was for. If workflow adoption stops producing Write-ist artifacts and starts
producing workflow tuning, it has become the new v1.

---

## Phase 0 — Setup

- [x] Install Matt Pocock's skills (25 skills, user scope, `mattpocock-skills@mattpocock` v1.2.3)
- [x] Create fresh `write-ist` git repo, local
- [x] This checklist
- [x] `gh auth login` (as `nwilps`)
- [x] Create the GitHub repo and push `main` — <https://github.com/nwilps/write-ist> (private)
- [x] Restart Claude Code so the plugin skills load
- [x] Run `/setup-matt-pocock-skills` in this repo — tracker = **GitHub Issues** (native dependency
      edges are UI-visible; a dependency graph is a picture of "the whole"). Docs stay in-repo:
      `GLOSSARY.md` + `docs/adr/` at root, single-context.

## Phase 1 — See the whole

- [x] **Write `GLOSSARY.md`** — the shared glossary. *First pass: 25 terms.* *This is the "I can't see the whole" deliverable.*
      Source it from `docs/PLANNING.md` plus the catalog's 101 load-bearing notes.
      Terms already in play: surface, format, manifest, sidecar, bundle, anchor,
      manuscript, element, workspace, round-trip, project.
- [x] **Convert locked decisions into ADRs** — one record each, with its forcing reason:
    - [x] Fountain is the source of truth — ADR-0004
    - [x] Surfaces vs formats — ADR-0005
    - [x] Formats set defaults, never restrictions — ADR-0006
    - [x] Poetry is a prose format, not a surface — *folded into ADR-0005.* It is a
          consequence of surfaces-vs-formats plus a one-line mechanism, not a separate
          hard-to-reverse decision.
    - [x] Recipes and chord layers cut — ADR-0007
    - [x] Home and Open Project are separate screens — *deliberately not an ADR.* Easy to
          reverse, unsurprising, no real trade-off; it fails all three tests. It stays a
          product decision in the catalog.
    - [x] Two ADRs the checklist didn't anticipate: **ADR-0003** (local-first and readable
          without the app — the values constraint that forces Fountain) and **ADR-0008**
          (sidecar integrity, the six rules the v1 bug forces).
    - [x] **Which desktop platforms are supported** — new; the catalog says answer it
          *before* the editor question. Should take five minutes.

## Phase 2 — Evidence

- [x] **Review the prototypes together** (Plan, Log) — deliberately *after* Phase 1, so
      they're read against a written standard instead of becoming a gravity well.
      Withheld on purpose so the plan wouldn't be reverse-justified from existing code;
      that risk drops once the decisions are written down and dated.
      → `docs/reviews/2026-09-11-prototype-review.md`, against `nwilps/write-ist-ng@3812312`.
      Two Phase 4 questions come back answered (in-band scene ids; buffer-first vs
      model-first), and §5 of the review lists four holes it opened in the ADRs.

## Phase 3 — The blocker

- [x] **`/grill-with-docs` on the document model** — typed elements over Fountain and
      Pandoc Markdown. **Done 2026-09-14.**

      **Landed:** ADR-0019 (model-first, flat typed elements, marks as a set) · ADR-0020
      (what Write-ist may change in a writer's file — the round-trip contract) · ADR-0021
      (the screenplay surface implements all of Fountain) · ADR-0022 (scene metadata is
      derived or inline; v2 writes no scene ids) · ADR-0023 (the prose surface's vocabulary
      and syntax) · ADR-0024 (the engine owns the count; the webview draws) · ADR-0025 (what
      a bundle holds on disk). Amended in place: ADR-0001, ADR-0004, ADR-0008. Evidence in
      `docs/research/scene-metadata-in-other-tools.md` and `docs/research/wrap-divergence.md`.

      **The buffer-first vs model-first question is closed** — model-first, ADR-0019, decided
      with the spike's GO verdict, ADR-0001's reflow trap and ADR-0018's never-show-syntax
      requirement all in hand, as this list intended.

      `GLOSSARY.md` gained **Mark**, **Synopsis**, **Tag**, **Boneyard**, **Passthrough** and
      **Element identity**, sharpened **Round-trip**, **Anchor**, **Element** and **Page**,
      and **renamed the draft `Line` to `Chain`** — pagination needs the word "line" for a
      line of text, and one word could not carry both.

      Issue #9 closed as no longer applicable (no scene ids means no ids-present corpus to
      pin). Issue #10 opened: the prose surface has no corpus, no fixture and no round-trip
      gate — the largest untested claim in the design.

## Phase 4 — Chart the rest

- [x] **`/wayfinder`** over the remaining open questions — charted 2026-09-12 as
      [**What v2 writes to disk on day one**](https://github.com/nwilps/write-ist/issues/1),
      destination *"Phase 3 can start without stopping to decide something."*
      **Closed 2026-09-14**, seven tickets for seven decisions: what freezes at a lock
      (ADR-0014), project identity (ADR-0015), the layer above a bundle (ADR-0016), the ledger
      (ADR-0017), comments (ADR-0018), the default bundle location, and the research that
      unblocked two of them. `GLOSSARY.md` gained **Comment**, **Project id**, **Registry** and
      **Ledger**. What is left on the map is fog that Phase 3 *produces* rather than needs:
      the sidecar's file formats, and retention for locked drafts.

      **The map is the only home for open questions.** This list does not restate them —
      that is how `PLANNING.md` became a second store. Two of the originally listed items were
      answered by the Phase 2 fold and are closed here; live pagination and three others are
      recorded on the map as out of scope, each with its reason.
    - [x] The sidecar anchoring scheme (ids in Fountain `[[ ]]` notes?) — **answered.**
          ADR-0008 rule 1 now records the mechanism as confirmed rather than likely.
    - [x] Whether log tasks/notes link to scenes — **answered: they don't,** and neither does
          Plan. ADR-0013.
- [x] **`/prototype` the buffer-first vs model-first spike.** Run, in `write-ist-ng`, against
      the acceptance test this list named: **lossless Fountain round-trip of the 170 KB
      manuscript.** A model-first prototype met it. Evidence in
      `docs/research/editor-shape-spike.md`; the *decision* waits for Phase 3, which decides
      with it in hand.

## Phase 5 — Build

### Done: the document model's read and write layer

Built against `~/round-trip-test-guide.md`, Phases A–F, and merged 2026-09-18. **One layer:
bytes on disk ↔ a flat sequence of typed elements**, both surfaces, in `src/`.

- The whole of Fountain's element vocabulary (ADR-0021), the boneyard as a range, the title page
  as fields, `(CONT'D)` maintained (ADR-0026).
- The prose vocabulary of ADR-0023, paragraphs holding their own line wraps.
- Marks as a set, read across elements and stored inside one (ADR-0027).
- The nine enumerated normalisations of ADR-0020, applied at import and reported, each counted
  per occurrence changed (#27).
- Comments (ADR-0018): held once on the document, with an id, a remark and two ends, and removed
  from element text so nothing reading text sees them.
- A file in any encoding opens with every character kept, and nothing refuses to open (#33).
- The gate: bytes at both ends, real files compared on disk. Five manuscripts, 346 tests.
  The acceptance corpus is read from `$WRITE_IST_CORPUS` and its tests skip when it is absent;
  it is not in the repo and must not enter it.

Two defects the byte gate could not see were found by measuring the element census
independently and are fixed: a cue recognised without its blank line (#23), and marks that
stopped at the element boundary (#26).

### Not done, and belonging to the editor rather than to this layer

- [x] **Ranges** — scenes computed from the flat sequence (ADR-0019): `src/screenplay/ranges.ts`,
      with `sceneAt` / `elementUnder` beside `elementAt` in `place.ts`, the one "where is this"
      module (slice 2, step 8). Chapters belong to the prose surface and are not built.
- [x] **Name lists** — characters and locations derived from the cues and headings, on the list
      from their first use, kept up to date from the elements each edit changed (`names.ts`,
      `names-sync.ts`). Edit ▸ Character List / Location List add and remove by hand; Remove
      deletes a name, and typing it as a new cue or heading brings it straight back once the
      caret leaves the line (Noah, 2026-11-22: no three-use count, no hiding, no counting of
      uses at removal). What was added and removed is in `names.txt`. Spellcheck does
      not read them.
- [x] **Autocomplete** — a character on the list finishes a cue; a heading is finished in pieces
      (`INT.`/`EXT.`, a location on the list, a time of day). Ghost text and a short list drawn as a
      widget decoration, never in the document; Tab/Enter accept as one undo step, Esc closes
      (`src/screenplay/autocomplete.ts`, `app/src/workspaces/editor/autocomplete-draw.ts`; slice 2,
      step 9). Times of day are the built-in vocabulary only; the script's own are not yet derived.
- [x] **Spellcheck** — off by default; Ctrl/Cmd+; or View ▸ Spellcheck toggles a pass that
      underlines misspelt words on screen only (a decoration, never in the file, the clipboard or
      the PDF). The engine is `spellbook` (MPL-2.0) in Rust behind a small `SpellEngine` trait,
      with SCOWL `en_US` compiled in beside its licence, off the UI thread, offline
      (`src-tauri/src/spelling.rs`, `src/screenplay/spelling.ts`, `src/screenplay/spellcheck.ts`;
      slice 2, step 10, ADR-0032). It checks everything, cues and headings included: the character
      and location lists play no part, and a name is right only once it is in the dictionary (Noah,
      2026-11-22; the "Did you mean MICHAEL?" near-match is gone with that link). The custom dictionary is `custom-words.txt` in the app's local
      data folder. The right-click menu on the paper is built (ADR-0039,
      #105): up to five suggestions, then Add to Dictionary (the dictionary only, never a list), via
      `suggestionsAt`, `replaceWord` and `addToDictionary`. **Not built:** the same menu on text fields and the desk's panels; `en_GB`. A keyboard way to suggestions is the Menu key / Shift+F10.
- [x] **Element identity** — the in-memory handle the editor redraws against (ADR-0019). It is a
      ProseMirror node: a persistent value, created on load, dead when the project closes, never
      written to a file (#39). Comment ends were still element *indices*, which nothing moved
      while nothing edited; **#41 moves them**, holding each end as a document position for as
      long as the project is open and rebuilding the indices after every change. The check in
      `fromEditorDocument` stays, as the guard it always was.

### Decided before `/to-tickets`, 2026-09-19

The four steps agreed as the way into Phase 5 are done: the code merged and the status corrected
(#29, #30); the import report fixed (#27); comments modelled (#35); and autosave and spellcheck
decided — **ADR-0028** and **ADR-0029**, closing #11 and #12.

### Done: the application launches, and a screenplay can be brought into it (#38, #55)

A Tauri shell over the system webview, Linux/WebKitGTK (ADR-0001, ADR-0024), opening on the home
screen, with **Open Project** its own screen — the shape Phase 1 recorded above, restored by #55
after #38 built the single screen an earlier draft of #37 described. `src/project/` holds the
layer above the document model: the bundle on disk (ADR-0025), the `project.md` marker with its
format version and minted project id (ADR-0004, ADR-0015), **import** into the default location
(ADR-0016, ADR-0028), and the import report in the writer's words (ADR-0020; no longer shown since 2026-11-18).

- Everything is above a four-method `Filesystem` port, so the disk tests use real files in a
  temporary folder and the application uses Tauri's plugin. No logic lives in the window.
- The look is data (ADR-0030): one set of values in `app/src/style/tokens.css`, JetBrainsMono
  Nerd Font bundled, and a test that fails on a styling literal in any component.
- Shape and flow of both screens follow v1's `HomeScreen` and `OpenProjectScreen`: a centred
  composition, a column of gestures each with its letter, Escape to leave. v1's editor is not a
  reference for anything.
- 443 tests with the acceptance corpus present, 9 of them new in #55 — the letter beside each
  gesture, which is the part of a screen decidable without a window.

### Done: the home design (ADR-0042)

The home screen and the New Project dialog follow the approved home design: one typeface, a
tagline with a blinking cursor, a rule above and below the menu, the first row selected, and a
dialog without a heading — Cancel [Esc] left, Confirm [Enter] right. The WRITE-IST ASCII logo is
drawn too, held byte for byte to the design's `logo.txt` (`app/src/screens/logo.ts`), and the
tagline is typed by the v1 ghostwriter (#132). Not built: the ASCII background, an open type list,
Novel. Metrics and Settings are drawn and do nothing yet (Noah's decision).

### Done: the Open Project design (ADR-0043)

The Open Project screen follows the approved Open Project design: the header drawn in characters
(`app/src/screens/open-project-header.ts`, held byte for byte to the design's `open-project.txt`),
drawn at 9px, a rule of up to 70 dashes (630px) above and below the real list of projects, one
row lit, and **Home [Esc]**, **Import [I]** and **New Project [N]** along the foot — the header
size, rule width and Import are Noah's changes after testing. The list shows **eight rows at
most** and is the only thing that scrolls: fewer whole rows on a short window, the arrows keeping
the lit row in view, the right-click menu still on the row pointed at. It draws no scrollbar:
Lucide chevrons above and below the list, nudging gently (still under reduced motion), show only
when rows are out of view that way, measured from the rows themselves so a scaled WebKitGTK's
rounding cannot leave the down chevron at the bottom. Home's `>` marks the one thing lit, a row or
an action in the foot. New Project opens the home screen's
dialog over this screen. Search has no control: Alt+Enter opens the desk's search dialog, centred,
finding projects.

### Done: renaming and deleting a project (ADR-0044)

Right-click on a project row on Open Project (or the Menu key, or Shift+F10, on the lit row) opens
the shared context menu with **Rename Project** and **Delete Project**, for the row right-clicked;
blank space opens nothing. Rename changes the folder and `project.md` together and refuses a name
already taken. **Delete moves the whole bundle into the Graveyard, `~/Documents/write-ist/Graveyard/`, and
erases nothing**; a `Deleted Projects` folder from before the name changed is moved into it. To
recover a project, move its folder back into `write-ist`. Every move is the `move_folder` command (`src-tauri/src/folders.rs`): one rename, never over anything, never across
disks, only inside the projects folder. Not built: a restore screen, and emptying the folder.

The open project can be renamed too, from **File ▸ Rename Project…** or the right-click menu on the
project name pill: the same dialog and the same rename. The move waits its turn between saves, and
the Editor stays up and writes to the new folder from then on.

**New Project** is the pattern for the other dialogs: buttons lit as Home's selected row is, a
drawn drop-down with a right-click-menu tray, and the whole dialog walkable by keyboard, from three
shared pieces (`dialogAction`, `dialogSelect`, `dialogKeys`). Rename Project, Delete Project, Export
As, Import, Goals and Edit Title Page use them too (the last two have no drop-down, so not
`dialogSelect`); the title page preview and Search keep their own. Goals adds a fourth, `dialogToggle`, the app's sliding on/off
switch, for the next dialog that needs one. Its type list
offers **Feature, Episode and Short Film**, all screenplays, and records the choice as `Format:` in
`project.md`. Novel, Short Story, Novella, Flash Fiction and Poem are shown dimmed and tagged *soon*;
they cannot be picked or created.

**Import** is a dialog on Open Project (Import [I]; Home has no Import row): the same type list, an
optional Project Name, and a display-only file field the dialog's full width, which opens the system
file picker when pressed. The project takes the typed name; left blank, it is named for its title
page's Title, or for the file when there is none. A failure stays in the dialog. The report that used to follow an
import is gone; the normalisations still apply.

### Done: the screenplay is displayed, in an Editor the shell hosts (#39)

Opening a project from the list shows its manuscript. The **Editor** is a workspace declared
through a manifest and hosted by the **shell**, which knows nothing about what it hosts
(ADR-0005) — a rule with a test that fails on it, over `app/src/shell/`: no `"screenplay"`, no
element type by name, no import from a surface. It is the only real workspace. *Since then:* the
workspace bar is drawn (#110), with temporary **Notes** and **Plan** placeholder tabs, since
replaced by the real workspaces (see *Done: Notes and Plan* below).

- The editing engine is **ProseMirror** (ADR-0024), its document mapped from the existing model
  and back to it (`src/screenplay/schema.ts`, `src/screenplay/editor.ts`). Nothing in `src/`
  touches a DOM: the schema's `toDOM` returns specifications, which are data.
- **The round-trip holds through the editor.** All four screenplay manuscripts come back byte
  for byte — 2,886 / 146,097 / 147,139 / 172,327 — *and* as the same model, asserted whole
  rather than only as bytes, because ADR-0021 records twice that the byte gate cannot see a
  misread element.
- Every one of ADR-0021's fourteen element types is displayed, each carrying its type in the
  page as `data-element`, which is what spellcheck keys on next slice (ADR-0029). Marks are
  `em`, `strong` and `u`; no delimiter is drawn. The title page was at the top (it has since left the paper, #117), cut material is
  struck through, dual dialogue is stacked with its flag intact, and the five comments survive
  invisibly.
- The page follows the **spike** and the furniture the **prototype**; the page's spacing mirrors
  the serialiser's blank-line table, checked over all 196 ordered pairs of element types with
  the browser's own CSS parser, because CSS fails silently.
- Typing was off (`editable: () => false`) until #41 gave a keystroke somewhere to go; it is on.

### Done: the spacing table and squished gaps (ADR-0038)

- The paper and the PDF read `SPACING` in `src/screenplay/geometry.ts`, keyed by the pair of element
  types: any number of blank lines, and whether the gap may be squished. Scene headings are two lines
  down (*Big Fish* 123 pages, was 120); the file's blank-line rule is unchanged for everything else.
- A squished gap is `Element.squished`, written as two lines with no blank line between them. Backspace
  at the start of the lower line squishes it; Enter at the end of the upper line restores it.
- **Not run:** the acceptance corpus (`$WRITE_IST_CORPUS`) — its page count will move.

### Done: the paper is drawn as separate sheets (Slice 2 step 2, PR B)

The layout (`layout()`, which `paginate`'s count is the source of) says where each page breaks; the
view draws each break across the paper as a decoration (`src/screenplay/sheets.ts`) and never as a
change to the document, so copy, cut, Select All and the saved file cannot contain it.

- A seam is the rest of the sheet's 55 rows, its bottom margin, **28px of desk**, the next sheet's
  top margin with its **page number** (`2.` at 7.5in, 48px down; none on page 1), and — where a
  speech crosses — `(MORE)` at the foot and `CHARACTER (CONT'D)` (not doubled) in the next sheet's
  top margin, as ADR-0033 and Final Draft's PDF have it.
- Every size is a token or the manuscript's own leading (ADR-0030).
- The keystroke now includes rebuilding the seams, and stays far inside the budget.
- **Not yet checked in the window:** caret, Backspace and Delete across a seam inside a split
  element, on WebKitGTK. The geometry was checked in headless Chrome.

### Done: the screenplay is laid out in industry format (#40)

**Courier Prime is bundled**, four weights, 304 KB, OFL with no reserved font name — so the page
is set in the face its pagination is defined against rather than in whatever fontconfig answers
with (ADR-0001, ADR-0030). The writer's machine has no Courier Prime and was answering with
Liberation Sans, a proportional face.

- **The geometry is one table**, `src/screenplay/geometry.ts`: the sheet, the type on it, and
  every element type's indent and measure in characters, each with its provenance beside it. The
  page reads it through `app/src/style/geometry.css`, which is *generated* from it and which a
  test fails on if it is stale; the page count (#48) reads the table directly. Two tables would
  let what the writer sees and what gets counted drift silently.
- **The numbers are measured from Final Draft's PDF of *Big Fish***, not from the spec and not
  from the reference stylesheet: all 122 pages decompressed and every text run's `Tm` matrix
  read, so the values are Final Draft's own pen positions rather than an extractor's guess at an
  ink box. Where the spike disagrees, the PDF wins and the disagreement is recorded beside the
  value — dialogue is 39 characters wide, not the spike's 35, and the leading is 12pt, not 1.4.
- **Action wraps at 61 characters where the margins imply 60.** Final Draft lays its own text out
  at about 7.0pt a character rather than Courier's 7.2, so 61 fit inside its 7.5in right margin.
  Write-ist matches the character count, because that is what moves a page break; the cost is a
  0.9in right margin rather than 1.0in, written down in the table.
- Measures are emitted as CSS `ch`, which *is* the advance width — ADR-0024's mitigation for the
  one risk its wrap measurement did not cover, at the one CSS rule it said it would cost.
- **No `text-transform` and no CSS-decided spacing**, the ticket's two named traps: capitals are
  in the writer's text or they are not there, and the serialiser's table decides blank lines.

### Done: the writer types, and it saves itself (#41)

The page is editable and Write-ist saves without being asked: a couple of seconds after typing
stops, when the window loses focus, and when the project is closed (ADR-0028). Close it, reopen
it, and the words are there.

- **One save routine**, `src/project/save.ts`, and autosave is only a clock over it
  (`src/project/autosave.ts`, a clock a test can be rather than wait for). Four things call it: the
  pause after typing, switching to another application, closing the project, and **Ctrl/Cmd+S**.
  It writes through the **existing serialiser** and nothing else.
- **Temp, flush, rename** (ADR-0008 rule 5), and the middle word needed the shell's first command:
  `@tauri-apps/plugin-fs` writes and renames but exposes no flush, so `commit_write` in
  `src-tauri/src/lib.rs` flushes the temporary file, renames it, and flushes the directory the
  rename is an entry in. The bytes do not cross that boundary. The test port does the same three
  steps with `node:fs`, because a test port that flushed less would be testing a weaker promise
  than the one that ships.
- **Switching away is asked of Tauri, not of the DOM.** `window`'s own `blur` is what a web page
  has; whether the system webview fires it when the *window* loses focus is the webview's business
  rather than a promise, and a leg of autosave that quietly never fires is the failure
  `docs/STANDARDS.md` is written against. The window's close button is the same gesture as **Quit**,
  so a writer who closes from the titlebar has closed the project.
- **The Editor will not come down over a save it could not finish.** Its `unmount` answers whether
  it came down; on a failed last save it says so beside the page and stays up, because the words
  are on screen and nowhere else and destroying the view would destroy them. Closing a project is
  awaited for the same reason: closing and immediately reopening must not read the file while the
  save that closing asked for is still in flight.
- **A manuscript that could not be read is never written over** as a *type* rather than a check:
  a session is made from an `OpenedProject`, and a failed read produces none (ADR-0008 rule 3).
- **Opening a project and closing it without typing writes nothing at all** — not equal bytes, no
  write, so nothing watching the file for an outside change (#42) sees one that never happened.
- **Comments move with the words they were left on.** Held as document positions while the
  project is open and mapped through every transaction, so the cost is the number of comments and
  not the length of the manuscript (ADR-0018, ADR-0019). Deleting everything a comment covers
  removes it with the text.
- **A blank line the writer makes is not written to the file.** ADR-0019: blank lines are not
  stored. Deleting every character of a line leaves an empty element on screen, and writing it
  out as a blank line would give a file that does not read back as itself — ADR-0020 point 2. All
  four screenplay manuscripts hold no element with empty text, which is what makes the rule safe,
  and a test pins that.
- **The keystroke budget: 0.07 ms** on the full acceptance corpus, measured including the
  measurement's own cost, against a 16 ms budget — and 0.04 ms on `Big-Fish-augmented.fountain`,
  which is the manuscript with comments in it, because the corpus has none. Everything the
  application does per keystroke is in that figure and is the real call rather than a stand-in;
  drawing the result is `prosemirror-view`'s and the webview's, which ADR-0024 puts on the other
  side of the line and #37's fourth seam gives to the writer. Turning the model back into bytes
  costs 11–14 ms on the corpus and is deliberately off that path: once per save, seconds after
  the writer stopped typing.
- **Enter, Tab and the two joining keys are #43's** (`src/screenplay/element-keys.ts`), and they
  leave no gap for the browser to split a `div` into an element with no type.
- 563 tests with the acceptance corpus present.

### Done: never overwrite a change made elsewhere (#42)

Something other than Write-ist — another editor, a sync service — can change the manuscript while
it is open, and Write-ist never writes over it (ADR-0028).

- **Every save reads the manuscript first** and compares it, byte for byte, with what Write-ist
  last read or wrote. Switching back to Write-ist is a save too, asked of Tauri as switching away
  is, so the comparison runs at both of ADR-0028's moments through the one routine.
- **Changed, nothing typed:** the new version is loaded through the importer — ADR-0020's
  normalisations applied to the model and applied silently (ADR-0031, which superseded the report) — and nothing
  is written. The normalisations reach the file with the writer's next typed save, so loading
  someone else's file does not change it under them.
- **Changed, and typed:** the version found is written beside the manuscript, byte for byte, as
  `manuscript changed elsewhere YYYY-MM-DD HH.MM.SS.fountain`, **before** the manuscript is
  replaced — a copy that could not be written stops the save. Then the writer's version is saved.
  Silently (ADR-0031): the copy is the safety net, and nothing is shown.
- **A manuscript that cannot be read at save time is not written over**, and a read that never
  answers is given up on at the same `DISK_LIMIT` as a write.
- Every save now compares at least once, so the comparison is a plain loop: 0.28 ms over the
  corpus, against 3.9 ms for `every`. Reading the corpus takes 0.3 ms; a reload's import, 48 ms.
- 582 tests with the acceptance corpus present.

### Done: Enter, Tab, capitals, undo, marks, and the clipboard (#43–#47)

The keyboard the writer expects is in place: Enter and Tab move between elements (#43);
character cues capitalise and (CONT'D) appears when a speech continues (#44); undo and redo
cover typing and structural edits (#45); bold, italic and underline toggle from the keyboard
(#46); cut, copy and paste move text within Write-ist and to/from the system clipboard (#47).

### Done: the page count, live as you type (#48, #49)

One engine owns the count (ADR-0024). Opening a project shows the count (#48); typing keeps it
current (#49). The status bar it first sat in is gone: the count is now in the bottom pills as
`Pages: ~X / Y | Words: …` (#114). *Big Fish* reads about 120 pages; *Brick & Steel* reads 4.
The geometry table (#40) is what both the page and the count read — there is only one.

### Done: the title page matches Final Draft (#62)

Title, Credit, Author and Source are centred; Notes right-align to the 7.5in margin; Copyright
and Contact sit at 1.0in — measured from the same *Big Fish* PDF pass as #40. Continuations
carry a view-only field attribute so Notes can be selected without a CSS sibling trap. *Since
then:* the title page is off the paper (#117) — edited in Edit Title Page and seen in View Title
Page and the PDF, with the same measured placements.

### Done: the ledger records the writer's days (#50)

From the first run, Write-ist appends to `ledger.txt` under app-local data (ADR-0017): when the
application opened and closed, and each day left on a project, the absolute word and page counts.
Nothing reads it yet; it exists so the history exists.

### Done: the desk around the paper (#110, #111, #114, #115)

- **The workspace bar** (#110): a floating tab pill at the top — **Editor**, plus what were then
  placeholder **Notes** and **Plan** tabs, now real workspaces (below).
- **Search** (#111): Alt+Enter opens a dialog over the paper; a case-insensitive find over the
  visible text, each match with its page, Enter to jump (`src/screenplay/search.ts`). On Open
  Project the same dialog finds projects.
- **The bottom pills** (#114) replace the status bar: the project's name at the left;
  `Pages: ~X / Y | Words: …` and the save state at the right.
- **The File menu** (#115), with Edit and View beside it (#117), all read from one command table
  (#126) that the right-click menu on the paper also reads (#128).

### Done: Save a Copy as Fountain (#116, slice 2 step 7)

**File ▸ Export As…, Fountain** (first shipped as its own File item) writes the script as it is now, unsaved typing included, to a
`.fountain` file wherever the writer chooses — with comments and the boneyard left out (a speech
whose every line was cut loses its cue too). The project's own manuscript is never touched and
cannot be chosen as the destination. Temp, flush, rename; cancel writes nothing.

### Done: the title page leaves the paper, Edit Title Page and View Title Page (#117, steps 4 and 6)

**Edit Title Page…** is a form over the Fountain title page (Title, Credit, Author(s), Source,
Draft date, Contact, Copyright, Notes, and an Other box), written back through the parser and
serialiser; saving unchanged writes nothing, and a save is one undo step. **View Title Page**
draws it read-only from `titlePageRuns()`, the same runs the PDF prints. The title page stays in
the document and the file but is no longer drawn on the paper, and the caret cannot enter it.

### Done: Export as PDF (#118, slice 2 step 5)

**File ▸ Export As…, PDF** (first shipped as its own File item) exports what is on screen, unsaved
typing included, through a save dialog, as all pages or a range of the numbered pages. Pages come from `layout()` — the same page rule as the paper — with comments and the
boneyard stripped as in the Fountain copy; `(MORE)` and `CHARACTER (CONT'D)` printed; page numbers
from page 2; the title page as page 1 when it has anything on it. Courier Prime is embedded as a
subset; nothing is fetched. `pdf-lib` and `@pdf-lib/fontkit` (MIT) in `src/pdf/render.ts`, the
only code that touches them. It never writes `manuscript.fountain`. Measured on *Big Fish* at the
time: 120 layout pages, 121 PDF pages.

Headings and transitions print **regular** unless the writer switches on *Bold scene headings* or
*Bold transitions* in Export As, for that export only (Noah, 2026-11-22). The project's own bold
settings (`details.md`, New Project Defaults) are the paper's and never reach the PDF; the paper
draws headings bold and transitions regular for a project that never chose, and a new project
starts with both bold. Courier Prime's bold is metrically its regular, so bold moves no line or page
on either.

### Done: writing goals, the Goal pill and the Goals dialog (ADR-0040)

A daily word goal per project, with the weekdays that count and a streak; a one-time sprint; and a
thirty-day chart. The goal and each day's words written live in the bundle's `goals.md` (ADR-0025), so
they travel with the script. Words written is added minus cut, never below zero; opening a file, loading
another program's version and moving text add nothing (`src/goals/`, `src/project/manuscript-session.ts`).
The Goal pill sits with the project's name at the foot-left; the dialog opens from **Edit ▸ Edit Goals…**,
the word count and the Goal pill (`app/src/workspaces/editor/goals-dialog.ts`). *Day ends at* is midnight,
from one function (`dayEndsAt`) a settings page will drive. **Not built:** that settings page, and the
completion animations.

### Done: Slice 2 closed (#86)

- [x] **#92** — the caret, Backspace and Delete where one sheet meets the next, checked in the real
      window on Linux (WebKitGTK). Up and Down beside a seam inside an element now move by the
      lines as drawn (`app/src/workspaces/editor/seam-caret.ts`, with `test/app/seam-caret.test.ts`).
- **#103** — no longer matches where Write-ist is now; a later test audit will cover it.

### Done: Notes and Plan

Both are workspaces of their own, each a manifest in `app/src/workspaces/registry.ts` and a folder
(`app/src/workspaces/notes/`, `app/src/workspaces/plan/`, with `src/notes/` and `src/plan/`); the
shell changed only in ways that name no workspace. A workspace is mounted the first time its tab is
chosen and kept mounted, out of sight, while another is on screen; turning one off takes it down
(saving it) and leaves its file alone.

- **Notes**: plain-text notes, each a `.md` file in the project's `notes/` folder, exactly as typed,
  in a window floating on the desk (16:9, seven tenths of the workspace's width, scrolling inside
  itself). A bar of pills never wider than the window, the bottom pills' gap between each and under
  it: a folder menu of every note (open, or delete after an alarm-coloured confirmation), tabs (all
  one width; five at most, + and the closed notes in the menu greyed while five are open; they
  scroll sideways on a narrow window; double-click the one in front to rename it and its file; ×
  closes and keeps it), and + beside the last tab for `Untitled`, `Untitled 2`…; with no tab open, a
  quiet empty state. An old `notes.md` is moved in once as `notes/Notes.md` (never
  over a note already there; `src/notes/notes-folder.ts`). Autosave as the manuscript's
  (`src/project/workspace-file.ts`), per note: undo and redo, Write-ist's own right-click menu,
  spellcheck on demand from the same dictionary (a plain-text pass, `src/spelling/plain.ts`). Open
  tabs, the one in front, and each note's caret and scroll kept in app data
  (`workspace-places.txt`, `src/project/workspace-places.ts`, format in its header).
- **Plan**: cards on a grid of quiet dots (the beats and the end of the target drawn as lines dead
  centre on a column of dots at any display scale, the cards over all of it) whose length is the project's target page count (100 with none),
  stored in `plan.md` as shares of the whole, so a new target moves nothing; free lanes; nine
  colours from a palette picker; four structure sheets, one drawn at a time as bands. The selected
  card sits beside the Structure button under the grid and grows with its description to the
  bottom pills' margin; the project name pill is hidden on Plan (its manifest's `showsProjectName`). Nothing in it reads the manuscript (ADR-0013).

### Done: the workspace toolbox (ADR-0045)

Every workspace is given one versioned **toolbox** (`Toolbox`, `app/src/shell/workspace.ts`,
version 1) when it is mounted, and Notes and Plan reach the application through it alone: their
declared files (`toolbox.files`, `src/project/workspace-files.ts`), the writer's place
(`toolbox.memory`), the shared dictionary, the pills, hotkeys, their own settings (declared in the
manifest and drawn in Settings, Edit Project Details and New Project Defaults), menus, and the
application's confirm. They import only `app/src/toolbox/index.ts`. The registry is a plain list;
the Hotkeys lists read it; deleting a file is one generic, narrow command for any declared folder
(`remove_workspace_file`, replacing the note-only one). The Editor moved onto it on 2026-12-01
(ADR-0046, PR #172), and the earlier calls then retired: **version 2** (ADR-0045, amended
2026-12-01), with one rule for keys — every key a workspace has is declared in a manifest and is
the writer's to rebind (`hotkeys.add` retired; Add Comment's Ctrl+M joined the Editor's table), and
the only locked keys are the application's fixed set, which Settings ▸ Hotkeys lists greyed with a
lock.
`docs/WORKSPACES.md` is the guide, `app/src/workspaces/_template/` the folder to copy, and
`test/app/toolbox.test.ts` the proof (Notes and Plan unplugged; a test-only workspace plugged in).

### Done: comments in the Editor (ADR-0018, amended 2026-11-25)

The writer makes a comment from the left panel's button, Ctrl+M (added through the Editor's
toolbox) or the right-click menu; it covers the selection, or the caret's line. Its card opens in
a side column ready to type in, and leaving it with words makes the comment, one undo step; left
empty it quietly goes. Clicking a card rewords it; Resolve deletes it and keeps its words, and
Ctrl+Z brings it back. `src/screenplay/comment-editing.ts` holds the comments while the project is
open (moved out of `editing.ts`) and the commands; `app/src/workspaces/editor/comment-cards.ts`
draws the cards, the tint and the connectors, and `comment-layout.ts` is where they go, as numbers.
The file format is the spike's, unchanged: comments were already read, written byte-exact and
stripped from counts, pagination and both exports. Clearing comments at the lock waits for drafts.

### Done: drafts, locking and the Draft Tree (ADR-0002, ADR-0018 and ADR-0025, amended 2026-11-26)

File ▸ **Lock this Draft…** copies the open draft backward into `drafts/<name>.fountain`, never to
be written again, and dates it in `drafts.md` with an optional one-line note. The dialog says the
exact name: the first lock on a line asks nothing (Draft 1, or a branch's own 2b); after that the
writer chooses Revision (1.1, 2a.1) or New Draft (2 on the trunk; 2b on branch 2a). *Carry comments forward* is on for a
revision and off for a new draft; the locked copy keeps its comments either way, and off takes them
out of the open draft only (that is what "clearing comments at the lock" became). File ▸ **Draft
Tree…** draws the trunk, revisions, branches and every open draft as a map of nodes (ADR-0002,
amended 2026-11-29: name and mark on the node, the rest on a card on hover or focus) — several may be open at once,
the trunk's in `manuscript.fountain` and each branch's in `manuscript 2a.fountain` — and moves
between them, saving first. A locked draft opens on the paper read-only, with the caret on the paper
(amended 2026-11-29: each draft keeps its own caret — since 2026-11-30 in the one place store,
`workspace-places.txt`, through `toolbox.memory` (ADR-0045, amended) — the start of its first line
when it has none; no ring on File), and a pill just right of
the workspace bar (Return to live, Branch from here, gold on hover; its day and note on a card on
hover; a click, Enter or Space on its name opens the Draft Tree) rather
than a bar — a card in the right column until it was quietened on 2026-11-29 (ADR-0002, amended),
when the lock dialog came down to one line, "Lock as 1.1?". A project with only
`manuscript.fountain` is one open draft that locks as 1. `drafts.md` records each lock's *Carry
comments forward* as `Comments: carried` or `Comments: not carried`; older locks have no such line,
and keep none (ADR-0025, amended 2026-11-29). A branch takes the next free letter on its draft's
base — from 2a it is 2b, never 2aa — and `drafts.md` records where it came from as `Branched from:`,
which the map forks it from; an older branch without one is read from its name. Names are final
(ADR-0002 and ADR-0025, amended last on 2026-11-29): a base, letters without end (z, then aa) and
a revision up to .99, after which the lock offers only New Draft; New Draft on a branch is the next
free letters on its base (2a, 2a.1, then 2b), recorded as `Follows:` so the map keeps it on its
branch's row; names sort as counted (1.9 before 1.10, 2z before 2aa); no hyphen is minted, and an
older 2a-2 or 2aa still reads and is never renamed. Open drafts are gold
rings, only the one written in filled, with *You are here* beside it; nothing is focused when the tree
opens; a node's card is its name, note and day alone (ADR-0002 and ADR-0025, amended later on
2026-11-29). `src/project/drafts.ts` is the disk;
`lock-dialog.ts`, `draft-tree-dialog.ts` and `editor.ts` the window; `test/project/drafts.test.ts`
and `test/app/drafts-from-editor.test.ts` the proof. Retention of locked drafts is still deferred.

### Not started, and deliberately above this layer

The registry (ADR-0015/0016), the prose surface in the
application (novels as one file per chapter, shown as one scroll: ADR-0047, `docs/PROSE.md`), and the rest of the workspaces (the Log). Workspaces
loaded at runtime, a permission sandbox for them, and installing and signing them (ADR-0045, *Not
yet*). The paper's own right-click menu is the design; Write-ist adds no other right-click menus (#105).

Open questions live in GitHub Issues and nowhere else. Slice 1's parent is #37; Slice 2's is #86.
The early list's last question, #15 (leading whitespace), was decided 2026-10-30: normalised
(ADR-0020's tenth entry).

---

## Not doing (yet)

- **Ralph loop / AFK agents.** Built for grinding through well-specified tickets. The
  current goal is understanding the whole yourself; an unattended loop defeats that.
- **Migrating the feature catalog.** Never migrated, and now not needed: **the catalog is
  retired** (Noah's decision, 2026-11-17). It was scaffolding for *deciding*, given a sunset on
  2026-09-10 so the repo would become the single source of truth; its load-bearing content landed
  in `GLOSSARY.md`, the ADRs and the tracker. Nothing reads it or adds to it.
