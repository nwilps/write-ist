# One Editor hosts every surface, through a surface contract

**There is one Editor workspace, and it adapts to the surface it hosts. The Editor owns the jobs
every surface shares; the surface supplies its format's details through a written list — the
surface contract — and the Editor stops reaching into `src/screenplay` directly. Getting there is
two pull requests: first the Editor moves wholly onto the toolbox, then screenplay plugs in through
the contract.**

**Status: decided, 2026-12-01 — Noah approved it, answering its six open questions (below).
Proposed the same day (YUG-13, Noah's direction).** Nothing here is built. This is pull request 1
of 3; it plans the other two, and the two small changes that follow them. It answers the question
ADR-0005's 2026-12-01 amendment left open — a surface is *not* a kind of workspace; it is what the
Editor hosts.

**PR 2 built, 2026-12-01:** the Editor is on the toolbox, as laid out below; ADR-0045's amendment of
the same day lists what the toolbox gained, and why the command table is declared in the manifest
rather than added through `hotkeys.add`. PR 3 is not started.

**The earlier calls retired, 2026-12-01:** `TOOLBOX_VERSION` is 2 (ADR-0045, amended the same day,
which also writes down one rule for keys, and that surfaces declare theirs in PR 3).

**PR 3 built, 2026-12-01:** the surface contract is written (`src/surface.ts`, `SURFACE_VERSION` 1),
screenplay fills it, and the Editor's folder and the manuscript session import no `src/screenplay`.
The amendment at the end says what was built, and records Noah's decision that a surface's keys are
a level of their own in the key registry.

**As of 2026-12-05:** PR 2, PR 3 and the dated amendments below are built; "Nothing here is built"
above is the status as first proposed. The *Summary for agents* and the amendments are current.

## Summary for agents

A reading aid added for implementing agents; the text below it is the record and wins.

- **Decides:** one Editor workspace hosts every surface. The **Editor** owns the shared jobs (the
  paper and its sheets, typing, caret, undo, find, zoom, saving, drafts and locking, comments'
  cards, goals, *Jump to*'s panel, every dialog's frame). The **toolbox** owns what another
  workspace would use too, including the name lists and the *Jump to* list. The **surface**
  supplies its format's details through the **surface contract** (`src/surface.ts`).
- **Status:** decided 2026-12-01 (Noah). PR 2 (the Editor on the toolbox), the retirement of the
  earlier calls (`TOOLBOX_VERSION` 2), PR 3 (the contract, `SURFACE_VERSION` 1) and the `LATER:`
  fix are **built**. The Editor's folder and the manuscript session import no `src/screenplay`.
- **Search commands: built 2026-12-05** for exactly `pg:`, `cm:` (the Editor's, every surface) and
  `ac:`, `di:`, `sc:`, `by:` (the screenplay's, `Surface.search`, an optional addition:
  `SURFACE_VERSION` stays 1). The set stays open: a command is one entry. `ch:` is kept for prose.
  **Prose is not in these PRs**; it is how the contract will be tested later.
- **Rules to honour:**
  - The sorting rule: would a second surface plausibly use it? Then it is a general Editor or
    toolbox job that the surface configures. Only what is truly one surface's (title page, dual
    dialogue) lives wholly in the surface.
  - `SURFACE_VERSION` follows ADR-0045's versioning rule: adding is free; removing, renaming or
    changing a promise raises the number and is a dated amendment here. Every amendment so far
    keeps it at 1.
  - Extra hooks: "a hook adds to a general job; it never replaces one."
  - The shell still must not contain `"screenplay"`; the Editor picks the surface from the
    project's format through a short list beside the workspace registry.
  - A surface's keys are a level of their own in the key registry (`declareSurfaceHotkeys`,
    `surfaceHotkeys`), listed under **Screenplay** in Settings ▸ Hotkeys and View ▸ Hotkeys.
- **Where to look:** *The surface contract (PR 3)* (the table of what a surface tells the Editor);
  *The sorting table* (every Editor file and screenplay feature, sorted); *Planned, not built:
  search commands*; *How tests guard it*; and the dated amendments at the end — PR 3 built (keys),
  View ▸ Hotkeys, the project's files through the contract (`Surface.project`), the `LATER:` fix
  (whole scene headings), the words in a selection, Export As's options, 2026-12-05's three
  (hiding the side panels; hiding the comments; search commands built), and the same day's note that
  prose will be many chapter files (ADR-0047; nothing added to the contract).

## In one minute

- **Today** the Editor is the only workspace that still goes around the toolbox (ADR-0045), and it
  is wired straight to the screenplay code: about 30 import lines across 12 of its 25 files name
  `src/screenplay`, and the manuscript session under it adds 15 more. Nothing says what a surface
  must provide, so a second surface would mean rewriting the Editor.
- **PR 2 — the Editor on the toolbox.** Menus, dialogs, named things, saving, spelling, side
  panels and hotkeys go through the toolbox, as Notes and Plan already do. The name lists and the
  *Jump to* list become toolbox jobs, so any workspace or tool can read them. **Nothing on screen
  changes.**
- **Straight after PR 2, the earlier calls retire.** `TOOLBOX_VERSION` goes to 2, with a dated
  amendment to ADR-0045.
- **PR 3 — the surface contract.** A written list, with its own version number, of what a surface
  tells the Editor: its elements, how Tab and Enter step between them, how it looks on the paper,
  where pages break, which named things it tracks, what *Jump to* holds, how it writes comments,
  and which export formats it offers. Screenplay fills in that list; the Editor reads only the
  list. **Nothing on screen changes** here either.
- **The sorting rule:** anything a second surface could plausibly use is a general Editor or
  toolbox job that the surface configures. Only what truly belongs to one surface — the title page,
  dual dialogue — lives wholly in the surface. The table below sorts every Editor file and every
  screenplay feature.
- **`LATER:` is a separate fix, after PR 3.** A scene heading like `LATER:` saves correctly, but it
  lands on the Location List as a place called `LATER:`. Noah decided: it comes off the Location
  List, stays a scene in *Jump to*, and autocomplete offers it whole, as a **whole scene heading**.
  `LATER` and `LATER:` behave the same.
- **Planned, after PR 3, not built: search commands, an open set that grows.** A command is a
  short prefix and a colon, typed into Search. Some are general, from the Editor or the toolbox
  (`pg: 23` goes to page 23); some come from the surface, such as a filter for each element kind
  (`ac: text` searches action lines only). Those two are examples, not the list. A new command is
  an addition, so `SURFACE_VERSION` does not change. Search stays the Editor's; PR 2 and PR 3 only
  leave room for it. *Built 2026-12-05 for exactly `pg:`, `cm:`, `ac:`, `di:`, `sc:` and `by:`;
  see the amendment of that date at the end.*
- **Prose is not in these PRs.** It is how the contract will be tested later.

## The forcing reason

ADR-0005 says surfaces are expensive and few, and that the shell must never know which one it
hosts. ADR-0045 gave every workspace one door, the toolbox, and recorded that the Editor is "the one
workspace still on the earlier calls". Its amendment of 2026-11-30 moved the Editor's places across
and showed the shape: *the toolbox owns the waiting, the comparing and the file; the surface
supplies what the numbers mean.*

The rest of the Editor has not had that treatment. It imports the screenplay's element types,
Tab order, pagination, title page, name lists and export together with the paper, the caret and
the zoom, with no line between them. Three things want the line drawn now:

1. **ADR-0005, amended 2026-12-01, welcomes a surface built by hand.** Today there is nothing to
   build against: no list of what a surface provides, and "no finished example to follow".
2. **Irregular entries have nowhere to go.** The name lists know exactly two kinds and one heading
   shape (`INT./EXT. PLACE - TIME`). A heading outside that shape is filed as a place.
3. **Prose will come.** When it does, it should be a surface filling in a list, not a second Editor.

## What it decides

### One Editor; who does what

The **Editor** owns the shared jobs: the paper and its sheets, typing, the caret and its margins,
undo, find, zoom, saving, the writer's place, drafts and locking, comments' cards, goals, *Jump
to*'s panel and Previous/Next, and the frame of every dialog and panel. The **toolbox** owns what
another workspace or tool would use too — among them, now, the name lists and the *Jump to* list.
The **surface** supplies the details: its element and line
types, their styling, what Tab and Enter do, pagination and what is drawn at a seam, its export
formats, the named things it tracks and how to read them, what *Jump to* holds, its comment
delimiters, and how pasted text becomes elements.

***Jump to*** is the general word for the ranges a writer jumps between — the side panel's list and
Previous/Next — in this note and in code names (`jumpTo`). It is the job's name, not a label: the
screenplay's panel keeps saying "Scenes", and a prose surface would name its own. The list itself
is the toolbox's (below); the Editor draws it.

**The sorting rule.** Would a second surface plausibly use it? Then it is a general job — the
Editor's, or the toolbox's if another *workspace* would use it too — and the surface configures
it. Only what is truly one surface's moves wholly into that surface. This is the test
`docs/WORKSPACES.md` §4 already uses for toolbox against surface; this note applies it inside the
Editor.

### The surface contract (PR 3)

A `Surface` is a plain object the Editor is handed, holding the following. Each is something the
Editor already gets from `src/screenplay` today; the contract only names it.

**The contract carries its own version from the start**, `SURFACE_VERSION`, 1, kept by the same
rule as the toolbox's (ADR-0045, *The versioning rule*): adding is free; removing or renaming a
part, or changing what one promises, raises the number and is a dated amendment to this ADR. A
surface says which version it was written against, as a workspace's toolbox says its own. A
hand-built surface (ADR-0005, amended 2026-12-01) relies on the contract the way a workspace relies
on the toolbox, so it needs to know what it can rely on.

| The surface tells the Editor… | Screenplay's answer today |
| --- | --- |
| Who it is, and its file (`.fountain`) | `MANUSCRIPT_FILE`, `src/project/bundle.ts` |
| How bytes become elements and back (the round trip) | `parse`, `serialise`, `import.ts` |
| Its element types, their names, side-panel rows and Ctrl+1…7 | `schema.ts`, `NUMBERED_TYPES` |
| What Tab, Shift+Tab and Enter do | `element-keys.ts`, `TAB_CYCLE` |
| How it looks on the paper, and the project's formatting choices | `formatting.ts`, `editor.css` |
| Where pages break, and what a seam shows | `layout.ts`, `paginate.ts`, `sheets.ts`, `continuations.ts` |
| How words and pages are counted | `counts.ts`, `pdf-pages.ts` |
| What *Jump to* holds: which elements start a range, and the panel's title | `scene-heading`, "Scenes" |
| Which named things it tracks, and how to read them off an element | `names.ts`: character, location; whole scene heading after the `LATER:` fix |
| Its comment delimiters | `src/comments.ts` (already holds both surfaces') |
| Its export formats | `EXPORT_FORMATS`, `src/project/export-formats.ts` |
| Which text spellcheck and find read | `spellcheck.ts`, `search.ts` |
| What a caret place is | `caret-place.ts` |
| How pasted text becomes elements | `clipboard.ts` |
| **Extra hooks**, optional (below) | dual dialogue, title page, heading autocomplete |

The Editor picks the surface from the project's format, through a short list of surfaces kept
beside the workspace registry — not in the shell, which still must not contain `"screenplay"`.
Today every format names screenplay, so it always picks screenplay.

### Named things belong to the toolbox

Today `NameKind` is exactly `"character" | "location"`, written into the lists, the names file, the
dialog and the commands, and the lists are the Editor's own. **The name lists become a toolbox job**,
as `docs/WORKSPACES.md` §4 already lists them, so any workspace can read them — a Characters
workspace, say — not only the Editor. The toolbox keeps what the lists keep now: counts, what was
added and removed by hand, `names.txt`, and autocomplete by prefix. They **assume nothing about a
name's shape**: any non-empty name under any declared kind is accepted.

The move is in two halves, one in each PR:

- **PR 2 moves the keeping.** The lists, `names.txt` and the offer by prefix go into the toolbox,
  with kinds declared by whoever fills them rather than fixed as two. The Editor declares character
  and location, as now, and feeds the toolbox each element's names.
- **PR 3 moves the knowing.** The **kinds come from the surface**: each kind has an id and the name
  its menu item and dialog use ("Character List"). The surface supplies one reader — *what does
  this element name?* — which may answer nothing, one entry, or more. The Editor passes the
  surface's kinds and readings to the toolbox and no longer names either. Everything about `INT.`,
  `EXT.` and times of day stays in the screenplay's reader and its heading autocomplete.

A kind also says **how it is offered**. Most kinds are offered as a part of an element — a place
inside a heading, after `INT.`. A kind may instead hold **whole headings**: each entry is a complete
heading in its own right, offered whole when the writer types at the start of a heading. That is
how an irregular entry gets in without breaking the shape of the regular ones: the reader decides
what a heading is, and whatever it answers — no entry, a place, or a whole heading — the general
lists can hold. *Jump to* already copes, because it shows a heading's text as written.

**The `LATER:` bug, measured on `main` (412f064).** A scene heading `LATER:` is written to the file
as `.LATER:` (forced) and reopens as a scene heading: the round trip is right. But `locationName`
strips no prefix and finds no time of day (the colon keeps `LATER` from matching), so `LATER:` goes
on the **Location List**, and typing `INT. LA` offers `LATER: - ` as a place. Plain `LATER` (no
colon) is read as a time of day and names no place, so the two spellings behave differently.

**What `LATER:` should do (Noah, 2026-12-01).** A standalone heading such as `LATER:`:

- is **not on the Location List** — it names no place;
- **is still a scene** in *Jump to*, as every scene heading is;
- **is offered whole by autocomplete.** The screenplay surface declares a third kind, the **whole
  scene heading**: a heading such as `LATER:` is a complete scene heading in its own right. Typing
  at the start of a heading offers it whole, beside the `INT.` and `EXT.` offers, and choosing it
  writes the heading as it stands. The `INT./EXT. PLACE - TIME` offers are untouched: a whole scene
  heading is never offered as a place, and a place is never offered whole;
- **behaves the same as `LATER`.** The colon makes no difference: neither spelling is a place, both
  are scenes, and both are offered whole.

Where the line falls between a standalone heading and a forced heading that does name a place
(`.KITCHEN`), and whether whole scene headings get a list of their own in the Edit menu, is for the
fix's pull request to set out, with the corpus's counts before and after. Nothing else about the
lists changes.

**It is a separate piece of work, after PR 3, not part of it.** PR 2 and PR 3 promise no visible
change, and their tests prove it by passing unchanged; a fix that changes what the Location List
holds would mix a wanted change into a refactor, and a slip in one could hide behind the other.
After PR 3 it is one change in the screenplay surface's reader and kinds, plus its tests — a small
pull request of its own.

### *Jump to* belongs to the toolbox

Today the list is the Editor's: `sceneHeadings` in `scene-jump.ts` reads the scene headings off
the document, and the Scenes panel and Previous/Next Scene both read from it, so they cannot
disagree. **The list becomes a toolbox piece (Noah, 2026-12-01)**, as the name lists do: the
toolbox keeps the ranges in order — each one's text as written and where it starts — and any
workspace or tool may read it. The Editor fills it and still draws the panel and does
Previous/Next. In PR 3 the surface says which elements start a range and what the panel is called,
as the contract table above already has it.

The reason is what could read it later. Search could say which scene each match is in; another
workspace could show a writer's place in the story by scene. **Neither is promised here**: this
note only puts the list where they could reach it. If one is built, asking the list "which range
holds this place?" is an addition to the toolbox, free under ADR-0045's versioning rule.

### Planned, not built: search commands

**Built, 2026-12-05 (polish pass 2, YUG-22), for exactly `pg:`, `cm:`, `ac:`, `di:`, `sc:` and
`by:`** — the amendment of that date at the end says how. The text below is the plan as written.

**Planned, after PR 3, and not part of PR 2 or PR 3 (Noah, 2026-12-01).** A writer types a short
command into Search instead of words to find. **The commands are an open set that grows**, which
Noah means to build on; the two named here are examples, not the list.

A command is a short prefix and a colon. Commands come from two places:

- **General commands**, from the Editor or the toolbox, which work the same on every surface. For
  example, `pg: 23` goes to page 23.
- **Surface commands**, which the surface supplies — such as a filter for each of its element
  kinds, by that kind's prefix. For example, `ac: text` finds `text` in action lines only.

**A new command is an addition.** Commands can be added over time without changing the
contract's version: `SURFACE_VERSION` stays 1, under ADR-0045's versioning rule. A workspace might
one day register commands of its own; that is a possibility, not a promise.

**Search stays a general Editor job.** The commands are read by the Editor's search, not by the
surface. The surface supplies its element kinds and a short prefix for each (`ac` for action); the
Editor supplies pages, because the paper, its sheets and the page each element lands on are
already the Editor's. A prose surface would name its own kinds and prefixes, and `pg:` would work
for it unchanged.

What the two PRs leave in place for it, without building it:

- **Element kinds are data in the contract**, not code paths: the contract's element types already
  carry their names and their side-panel rows. A short prefix for each is one more optional field
  there — an addition, so `SURFACE_VERSION` stays 1.
- **Pages stay the Editor's.** Where a page breaks is the surface's; numbering the sheets and
  knowing which page holds a place is the Editor's, for any surface.
- **Find already asks the surface which text is searched** (the contract table); limiting it to one
  kind is a filter on the same reading.
- **The *Jump to* list is the toolbox's**, so a search result could later name its scene too.

PR 2 and PR 3 add no prefix, no command and no new search behaviour; the prefixes, the commands'
spelling and what Search shows for them are for that later pull request to set out.

### Extra hooks, and how they fit ADR-0005 and ADR-0045

A surface may ask for a few extra hooks without replacing the Editor: its own commands (Dual
Dialogue, Remove Page Break), its own dialog (the title page), its own pieces of autocomplete
(`INT.` and the times of day). The rule: **a hook adds to a general job; it never replaces one.**
The Editor still runs the key, draws the offer, opens the dialog's frame and does the undo.

- **ADR-0005** is kept: the shell knows no surface; surfaces stay few and real work; a hand-built
  surface (amended 2026-12-01) now has a written list to fill in.
- **ADR-0045** is kept: a surface's window code (the title page dialog) imports only the toolbox's
  public module, held by the same test as Notes and Plan. The surface's core stays in `src/`,
  windowless, as now.
- **`TOOLBOX_VERSION` stays 1 through PR 2**, which only *adds* to the toolbox (below; adding is
  free, ADR-0045 rule 1). **Straight after PR 2, the earlier calls retire** (`filesystem`,
  `places`, `setStatus` and the rest): a short pull request of its own removes them, raises
  `TOOLBOX_VERSION` to 2, and adds a dated amendment to ADR-0045 saying what went and why. Nothing
  outside this repository relies on them. PR 3 then builds on version 2. The surface contract is a
  separate contract with its own number, `SURFACE_VERSION`, not a toolbox call.

## The sorting table

**General** = an Editor or toolbox job, the same for any surface. **Configured** = a general job the
surface fills in. **Surface-only** = wholly the surface's.

### Every file in `app/src/workspaces/editor/`

| File | Sort | Why |
| --- | --- | --- |
| `editor.ts` | General | Mounts the paper and the session; after PR 3 the one place that is handed a surface. |
| `commands.ts` | Configured | The command table and its keys are the Editor's; dual dialogue, element types and page breaks become rows the surface adds. |
| `menus.ts` | General | Reads File, Edit and View from the command table, whatever is in it. |
| `context-menu-items.ts` | General | Reads the right-click menu from the same table (ADR-0039). |
| `keyboard-shortcuts-dialog.ts` | Configured | The Hotkeys list is general; its Tab-order rows are read from the surface. |
| `panels.ts` | Configured | The two columns are the Editor's; the element rows and what *Jump to* holds are the surface's. |
| `scene-jump.ts` | Configured | Previous/Next are the Editor's and the list is the toolbox's; the surface says which element starts a range (scene heading; for prose, a chapter heading). |
| `search-dialog.ts` | General | Find is every surface's; the surface only says which text is searched. The planned search commands would be read here too. |
| `caret-centre.ts` | General | Centring the caret after a jump knows no format. |
| `caret-margin.ts` | General | Keeping the caret clear of the fades knows no format. |
| `margin-click.ts` | General | A click in the margin goes to a drawn line, of any surface. |
| `paper-zoom.ts` | General | Zoom levels are measured from the window, not the format. |
| `sheet-break.ts` | Configured | Drawing the seam is the Editor's; `(MORE)` and `(CONT'D)` come from the surface. |
| `paper-formatting.ts` | Configured | Applies the project's formatting choices, which the surface defines. |
| `autocomplete-draw.ts` | General | Draws whatever offer it is given, as ghost text and a list. |
| `name-list-dialog.ts` | Configured | One dialog for any kind of named thing, reading the toolbox's lists; the kinds and titles come from the surface. |
| `comment-cards.ts` | General | Comment cards, tint and connector are the same on any surface; the delimiters are the surface's. |
| `comment-layout.ts` | General | Numbers in, numbers out: where cards sit. |
| `export-dialog.ts` | Configured | The Export As flow is general; the formats are registered by the surface (page range and bold are already per-format flags). |
| `goals-dialog.ts` | General | Goals count net words (ADR-0040); how words are counted is the surface's. |
| `lock-dialog.ts` | General | Drafts and locking are the project's, not the format's (ADR-0002). |
| `draft-tree-dialog.ts` | General | The draft map is the same for any surface. |
| `locked-pill.ts` | General | Says a locked draft is on the paper, of any surface. |
| `title-page-dialog.ts` | Surface-only | The Fountain title page belongs to screenplay. |
| `title-page-preview.ts` | Surface-only | Draws the screenplay title page as it prints. |

### Screenplay features (mostly `src/screenplay/`)

| Feature | Sort | Why |
| --- | --- | --- |
| Elements and their schema | Configured | Every surface has elements (ADR-0019); which ones is the surface's (ADR-0005). |
| Tab and Enter (`element-keys.ts`) | Configured | Every surface steps between element types; the order is its own. |
| Fountain reading and writing | Configured | The safe save is general (ADR-0028, ADR-0031); bytes ↔ elements is the surface's. |
| Pagination, sheets, page count | Configured | The paper and its sheets are general; where a page breaks is the surface's. |
| `(MORE)` / `(CONT'D)` (`continuations.ts`) | Surface-only | A screenplay page rule, reached through the seam the Editor draws. |
| Character and location lists (`names.ts`) | Configured | The lists are the toolbox's, for any workspace, and their kinds open; reading a cue or a heading is screenplay's. |
| Whole scene headings (`LATER:`, after PR 3) | Configured | Offering an entry whole is a kind the toolbox's lists support; deciding a heading is one is screenplay's. |
| Heading autocomplete (`INT.`, times of day) | Surface-only | An extra hook on the general offer. |
| Scenes list and Previous/Next Scene | Configured | The *Jump to* list is the toolbox's, for any tool to read; the panel and Previous/Next are the Editor's; "Scenes" is the surface's word for it. |
| Comments (`comment-editing.ts`, `src/comments.ts`) | Configured | Behaviour is shared (ADR-0018); the delimiters are each surface's. |
| Marks (bold, italic, underline) | Configured | Marks are shared (`src/marks.ts`); their delimiters are each surface's. |
| Export: PDF and clean Fountain copy | Configured | The flow is general; these two formats are screenplay's rows. |
| Spellcheck (`spellcheck.ts`) | Configured | Already the toolbox's dictionary (ADR-0032); the surface says which text is checked. |
| Find (`search.ts`) | Configured | General; the surface says what is visible text. |
| Caret place (`caret-place.ts`) | Configured | Already split this way (ADR-0045, amended 2026-11-30). |
| Paste (`clipboard.ts`) | Configured | Paste is general; turning text into elements is the surface's. |
| Undo grouping, off-paper undo | General | Undo knows no format. |
| Word and page counts (`counts.ts`) | Configured | The pills and goals are general; counting rules are the surface's. |
| Dual dialogue | Surface-only | Two speakers side by side is screenplay alone (ADR-0037). |
| Forced page breaks | Surface-only | Fountain's `===` today; promoted to configured if prose wants page breaks. |
| Boneyard | Surface-only | Fountain's `/* */`. Prose's counterpart is cut prose, `<!--cut-->` (ADR-0023; corrected 2026-12-05). |
| Title page | Surface-only | The title page *dialog* is the screenplay's. Prose's front matter is part of the manuscript (ADR-0011, ADR-0023), and where it lives is open ([`docs/PROSE.md`](../PROSE.md); corrected 2026-12-05). |

## PR 2: the Editor on the toolbox

Each step is its own commit, and the whole test suite passes after each.

1. **The flat calls.** `context` becomes `toolbox`; `setStatus`, `setGoal`, `setSaved`,
   `setSpellcheck`, `whenSwitchedAway`/`Back`, `whenDetailsAsked`, `editProjectDetails` and
   `openSettings` become their grouped calls. Same behaviour, new names.
2. **Dialogs.** The pieces the Editor's eight dialogs are built from (`dialogAction`, `dialogKeys`,
   `dialogSelect`, `dialogToggle`, `field`, `chevron`, `trouble`, the Settings cells) are exported
   from `app/src/toolbox/index.ts`, so any workspace may use them.
3. **Menus.** The side panels' drop menus and the right-click menu go through `toolbox.menus`.
4. **Spelling.** The session's dictionary comes from `toolbox.spelling`, not `spell-tauri.ts`.
5. **Named things.** The name lists move into the toolbox (`toolbox.names`, an addition): the lists,
   what was added and removed by hand, `names.txt`, and the offer by prefix, with kinds declared by
   the caller. The Editor declares character and location and feeds each element's names, as
   above; the Character and Location List dialogs read the toolbox's lists. `names.txt` keeps its
   place and its format.
6. ***Jump to*.** The list moves into the toolbox (`toolbox.jumpTo`, an addition): the ranges in
   order, each one's text and where it starts, readable by any workspace. The Editor fills it from
   the scene headings, as `sceneHeadings` does now, and the Scenes panel and Previous/Next Scene
   read it from there.
7. **Hotkeys.** The command table is registered through the toolbox, and `main.ts` stops importing
   `workspaces/editor/commands.ts`. The table's keys can be rebound in Settings ▸ Hotkeys;
   `toolbox.hotkeys.add` cannot do that yet, so it gains an option for it (an addition).
8. **Side panels.** After menus and hotkeys, which they use.
9. **Saving, last.** The manifest's `files` declares what the Editor writes (`manuscript.fountain`,
   `drafts/`, `drafts.md`, `goals.md`; `names.txt` is now the toolbox's). The manuscript session is
   handed a disk scoped to those files, so the save routine itself does not change. Export As and
   Save a Copy write outside the project, so the toolbox gains a call to write to a place the writer
   has just chosen. `filesystem` is then unused.
10. **The door shuts.** The Editor's folder joins the list `test/app/toolbox.test.ts` holds to the
   toolbox alone.

## Straight after PR 2: the earlier calls retire

A short pull request of its own, before PR 3. With the Editor on the toolbox, nothing uses the
earlier calls (`filesystem`, `places`, `setStatus` and the rest of the flat context). They are
removed, `TOOLBOX_VERSION` becomes 2, and ADR-0045 gains a dated amendment saying what went and
why. `docs/WORKSPACES.md` and the template move with it (ADR-0045, rule 3).

## PR 3: screenplay through the contract

1. **Write the contract, change nothing.** A `Surface` type and `SURFACE_VERSION` (1), and a
   screenplay surface that fills it from the functions that already exist. A test checks screenplay
   fills every part.
2. **Choose the surface.** The short list of surfaces, and the Editor picking one from the
   project's format.
3. **Move the Editor's imports onto the surface, one group at a time**, in this order: reading and
   writing; elements and keys; styling and pagination; counts; named things (the kinds and the
   reader come from the surface; the lists are already the toolbox's); *Jump to* (which elements
   start a range, and the panel's title, come from the surface; the list is already the
   toolbox's); comments and
   marks; export formats; spellcheck, find, caret place and paste.
4. **The manuscript session too.** `src/project/manuscript-session.ts` takes the surface instead
   of importing screenplay.
5. **Surface-only window code moves out of the Editor's folder**: the title page dialogs, and the
   dual dialogue and page break commands, as extra hooks.
6. **The new door shuts.** A test fails if any file in the Editor's folder or the manuscript
   session imports `src/screenplay`.

## After PR 3: the `LATER:` fix

A small pull request of its own, as decided above: the screenplay surface declares the whole scene
heading kind, and its reader files `LATER:` and `LATER` there instead of on the Location List. This
one *does* change what a writer sees, so its tests change on purpose — each changed expectation
named in the pull request, with the corpus's Location List and whole-scene-heading counts before
and after.

## How tests guard it

- **Nothing on screen changes, so no expected value changes.** PR 2, the retirement and PR 3 pass
  the existing app
  tests untouched (the retirement only removes calls nothing uses): about thirty under `test/app/`
  drive the Editor (commands, dialogs, panels,
  jumps, search, export, drafts, title page, zoom, spellcheck). A test edited to pass is a bug
  found, per `AGENTS.md`.
- **The round-trip gate**, `npm test`, with the corpus run locally: byte-for-byte, and the element
  census and name-list counts before and after, quoted in each PR.
- **Two boundary tests** that can fail: PR 2's (the Editor imports only the toolbox) and PR 3's
  (the Editor and session import no `src/screenplay`). Each is first shown a file it must object to
  (`docs/STANDARDS.md`: a check that cannot fail is a reassurance).
- **`shell-knows-nothing.test.ts`** keeps holding: the surface list lives outside `app/src/shell/`.

## Risks

- **Saving is where a writer can lose words.** Step 9 of PR 2 moves last and alone, keeps the
  save routine unchanged, and keeps `unmount` answering `false` over a failed save (ADR-0008).
- **Rebindable keys.** The Editor's command table is also the application's main key table
  (Settings ▸ Hotkeys reads it through `main.ts`). Getting it through the toolbox without losing a
  writer's own bindings is the hardest part of PR 2.
- **The keystroke path.** The contract must hand the Editor the same functions, not wrap each
  keystroke in new work. `test/editor/keystroke-budget.test.ts` holds the budget, and its numbers
  before and after go in the PR.
- **A contract shaped by one surface.** With only screenplay to fill it, the contract will fit
  screenplay too closely. Prose is the test; until then, every part is kept to what the Editor
  asks today, and nothing is added "for prose".
- **PR 3 is large.** If it grows past review, it is split at step 3's groups, each its own PR.

## What this does not do

- Build prose, or any part of it in the app. Prose is the future test of the contract: when it is
  built, it fills in the same list, and anything it cannot fill is a gap in the contract.
- Change the Fountain file, `names.txt`, or anything a writer sees.
- Build any of what it plans: PR 2, the retirement, PR 3 and the `LATER:` fix each come later, in
  their own pull requests.
- Build search commands (for example `pg:` and `ac:`), or anything that reads the *Jump to* list besides the
  Editor. Both are later work; this note only leaves room for them.
- Decide runtime loading, a sandbox, or community surfaces (ADR-0045, *Not yet*).

## Decided by Noah, 2026-12-01

The note was proposed with six open questions. Noah answered them the same day, and the answers
are written into the sections above:

1. **What should `LATER:` do?** Off the Location List; still a scene in *Jump to*; offered whole by
   autocomplete, as a whole scene heading, without disturbing the `INT./EXT.` offers. `LATER` and
   `LATER:` behave the same. The fix stays a small pull request after PR 3.
2. **What is the jump list called in general?** No special word: ***Jump to***, in prose and in code
   names. The screenplay's panel keeps saying "Scenes".
3. **When do the earlier calls retire?** Straight after PR 2: `TOOLBOX_VERSION` 2, with a dated
   amendment to ADR-0045.
4. **Should the surface contract carry a version?** Yes, from the start: `SURFACE_VERSION`, 1.
5. **Named things: the Editor's, or the toolbox's?** The toolbox's, so any workspace can use them.
   The keeping moves in PR 2; the kinds and the reader come from the surface in PR 3.
6. **"Surfaces that are just workspaces."** That *Planned* entry in `docs/WORKSPACES.md` is
   rewritten to one Editor that hosts surfaces through this contract.

Noah added two notes the same day, also written into the sections above. They reopen none of the
six answers:

- ***Jump to* belongs to the toolbox.** The list is a toolbox piece other tools may read later —
  search, or a workspace showing which scene a match is in. Nothing that reads it is promised. It
  moves in PR 2.
- **Search commands are planned, after PR 3.** For example, `pg: 23` goes to a page; `ac: text`
  searches action lines only. Search stays the Editor's; the surface supplies element kinds and their prefixes,
  the Editor supplies pages. Not built, and not part of PR 2 or PR 3.

## Amended 2026-12-01: PR 3 built, and a surface's keys are a level of their own (Noah, YUG-16)

PR 3 followed the six steps above. What was built, and the one decision Noah added for it:

**A surface declares its own keys, at a level of their own (Noah, 2026-12-01).** The sorting table
had dual dialogue, element types and page breaks become "rows the surface adds" to the Editor's
command table. For their **keys**, Noah decided otherwise: the surface declares them to the
application's one registry of keys (ADR-0045, amended 2026-12-01) as a distinct **surface** level,
not as rows inside the Editor's own key table.

- **How.** The surface's commands (`Surface.commands`: Ctrl+1…7, Make Dual Dialogue, Make Normal
  Dialogue, Swap Speakers, Remove Page Break) carry their own keys. `declareSurfaceHotkeys` (in the
  toolbox's public module, an addition) makes a key table of those with keys, and the Editor's
  manifest lists it as `surfaceHotkeys` (an addition to `WorkspaceManifest`), so Settings lists
  them from Home, before any project is open, as it lists every declared key.
- **What the writer sees.** Settings ▸ Hotkeys lists them after the Editor's own keys, under a small
  heading with the surface's name — **Screenplay** — every one the writer's to rebind, as every
  declared key is. The application's fixed set stays listed, greyed and locked. There is still no
  per-command rebindable flag, and no toast: a clash is said in a line under the command. This
  heading is the only change on screen in PR 3.
- **Kept as they were.** Their ids are the ones they always had (`element-action`), so a key a
  writer rebound before is still theirs. They answer only while the Editor is on screen, so they
  clash only with the Editor's keys and the application's. The Editor still answers them, draws
  their hints in the side panel and View ▸ Hotkeys, and offers dual dialogue and Remove Page Break
  on the right-click menu, exactly where it did: the command table the Editor runs is its own rows
  with the surface's added (`tableFor`), only the keys' keeping and listing moved.
- **Not moved.** Enter, Tab and Shift+Tab, Backspace, Delete and the marks' keys stay the Editor's
  typing keys, in the application's fixed set (ADR-0045): moving them would change that set, which
  is a decision of its own.

**What else was built, step by step:**

1. `src/surface.ts`: the `Surface` type, grouped in step 3's order, and `SURFACE_VERSION`, 1.
   `src/screenplay/surface.ts` fills every part from functions that already existed;
   `app/src/surfaces/screenplay/` adds the title page's hook. `test/app/surface-contract.test.ts`
   checks every part is filled.
2. `app/src/surfaces/index.ts`: the short list (`SURFACES`) and `surfaceFor(format)`, outside the
   shell. The Editor's folder may read it, and nothing else of the application's but the toolbox
   (`test/app/toolbox.test.ts`).
3. The Editor's imports moved onto the surface, group by group. The names' menu items are made from
   the surface's kinds; the Scenes panel's title and what starts a range are the surface's; the
   title page's two menu items are offered where the surface has a title page.
4. The manuscript session takes the surface as a port, and is generic in the surface's types, so
   what it hands back is the surface's own.
5. The title page dialogs moved to `app/src/surfaces/screenplay/`, held to the toolbox's public
   module like a workspace. Dual dialogue and Remove Page Break moved with step 3, as commands.
6. `test/app/surface-contract.test.ts` fails if the Editor's folder or the session imports
   `src/screenplay`, a type included, and is first shown files it must object to.

**General pieces that were under `src/screenplay/`.** Undo grouping and off-paper undo are General
in the sorting table; they moved to `src/editing/`, and `src/screenplay/` re-exports them where they
were.

**Gaps, said plainly.** The project layer under the session — `openProject`, the save routine, the
ledger and the export formats' writing — still reads and writes Fountain directly, typed on the
screenplay's document; the session's `HostedTypes` names that. A second surface would need that
layer to take the surface's `read` and `write` too. The Editor's and the session's words to the
writer still say "screenplay" ("Reading your screenplay…"), and Export As's two bold switches are
the screenplay's. Each is unchanged on screen, which this PR promised.

## Amended 2026-12-02: a surface's keys in View ▸ Hotkeys (Noah, YUG-16)

View ▸ Hotkeys (Ctrl+K) is the application's now and reads the one registry for whichever workspace
is on screen (ADR-0045, amended 2026-12-02). A surface's keys are listed there as they are in
Settings ▸ Hotkeys: under the surface's name (**Screenplay**), after the hosting workspace's own.
The screenplay's Tab order, drawn as a loop, follows them: the Editor's manifest hands it with the
surface's table (`WorkspaceKeyTable.glance`, an addition), read from the surface's own
`elements.tabOrder`. Nothing is added to the surface contract; `SURFACE_VERSION` stays 1.

## Amended 2026-12-02: the project's files through the contract (the toolbox survey, 1i)

The gap named in the 2026-12-01 amendment is closed. The project layer under the session reads no
format of its own: opening, the save routine's encode and load, the ledger, New Project, Import and
Save a Copy ask the surface, and Settings ▸ New Project Defaults draws a type's formatting choices
from its surface. **`SURFACE_VERSION` stays 1**: one group is added, `project`
(`SurfaceProject`), and no part was removed, renamed or made to promise something else.

| `Surface.project` | What it answers | Who asks |
| --- | --- | --- |
| `open(bytes)` | A manuscript Write-ist wrote, read exactly as it is, nothing put right | `openProject` |
| `bringIn(bytes)` | Bytes from outside, with the surface's normalisations and their report (ADR-0020) | Import; the save routine's reload of a manuscript changed elsewhere (ADR-0031) |
| `blank(title)` | A new project's manuscript, as bytes | New Project |
| `titleOf(manuscript)` | The title to name an imported project by, if any | Import |
| `ledgerCounts(manuscript)` | A day's words and pages (ADR-0017) | The ledger, on leaving |
| `importFiles`, `copyFiles` | What Import's file chooser and Save a Copy's save dialog offer | `main.ts`, the Import screen |
| `formattingChoices` | The formatting a project keeps, as switches and choices of whole numbers | Settings ▸ New Project Defaults, under the surface's `name` |

The save routine writes with the surface's existing `write`. The screenplay answers each from what
the project layer did itself before (`src/screenplay/project-files.ts`): the same bytes, the same
counts, the same words on screen. `test/project/surface-project.test.ts` holds each route to the old
bytes and the element census, on an invented script, and fails if the project layer imports
`src/screenplay` again.

**The safe save does not move.** Writing whole or not at all (temp, flush, rename), comparing with
the disk before every save, never writing over a file that will not read (ADR-0008), keeping both
when the writer and another program both changed the manuscript (ADR-0031), autosave and its
moments (ADR-0028), and `unmount` answering `false` over a failed last save stay the application's.
Only *which bytes mean what* is asked of the surface.

**Gaps, said plainly.** `details.md` still keeps the formatting under the screenplay's names
(`details.ts` reads the screenplay's `Formatting`); a surface with other choices would need it to
keep them by the choice's `setting`. Export As's two bold switches are still the screenplay's. The
session's `HostedTypes` still names the screenplay's document, now only through the export formats
the surface supplies. Each is unchanged on screen.


## Amended 2026-12-02: the `LATER:` fix built, and three offers (keyboard and dialog feel)

The fix planned above is built, as Noah decided on 2026-12-01. **A whole scene heading is the
screenplay's third kind of named thing** (`whole-heading`, `src/screenplay/names.ts`,
`wholeHeadingName`). A scene heading is one when it is **standalone** — no `INT.`, `EXT.` or their
kin — and either **ends with a colon** (`LATER:`, `MONTAGE:`, `BACK TO SCENE:`) or is **only times
of day** (`LATER`, `MOMENTS LATER`). Nothing else is a word list: the times of day are the ones the
reader already knew, and every other such heading is found in the manuscript as the writer used it.
A forced heading that names a place (`.KITCHEN`, `.THE RIVER - LATER`) still names a place.

- **Off the Location List.** `LATER:` and `LATER` name no place, so neither is listed, and typing
  `INT. LA` no longer offers `LATER: - ` as a place. That was measured first, on an invented
  script: the test was red on `af9b692` and is green now (`test/screenplay/whole-headings.test.ts`).
- **Still a scene in *Jump to*.** Jump to reads elements, not the lists, so nothing changed there;
  a test holds it.
- **Offered whole.** At the start of a heading line, autocomplete offers `INT.`/`EXT.` first, as
  before, then the whole scene headings the script has used: `LA` offers `LATER:`, and taking it
  writes the heading whole, with no ` - ` and no time of day after it. After `INT. ` the place
  offers are unchanged.
- **`LATER` and `LATER:` are alike**: neither is a place, both are offered whole, each as written.
- **No list in the Edit menu.** The kind is declared with `listed: false` (`SurfaceNameKind.listed`,
  absent meaning yes), so the Edit menu still has two lists. `names.txt` keeps its two kinds; a
  project's file reads and writes byte for byte as before.
- **The file is untouched.** `.LATER:` saves and reopens as it did; the round trip tests pass
  unchanged.

**Three offers, and a click takes one.** Autocomplete shows at most **three** choices (it showed up
to six), in the lists' own order, the first lit and taken by Tab or Enter as before; Up and Down
move the light, Escape puts the list away. A press on a choice takes it, as Tab takes the lit one:
one change, one Undo, and the paper keeps the keys. The list is drawn over the paper, so nothing on
the paper moves. `OfferDrawing.choose` is how the Editor's drawing hands a click back to the offer.

**`SURFACE_VERSION` stays 1.** Both `SurfaceNameKind.listed` and `OfferDrawing.choose` are optional
additions; nothing was removed, renamed or made to promise something else.

**Not measured, said plainly.** The plan above asked for the corpus's Location List and
whole-scene-heading counts before and after. This change was made without the corpus (it stays
unset in agent sessions), so those numbers are still to be taken by hand.

## Amended 2026-12-03: the words in a selection (pre-MVP polish)

Noah's list: *"Text Selection to show Relative Word Count."* With words selected, the counts pill
says the selection's words **in the total's place** — `p. ~3 / 112 | w. 123` — and goes back to
`w. 18,402` when the selection collapses. (The first version said `w. 123 of 18,402`; Noah, after
trying it the same day, asked for the selection's count to replace the total, with no "of".) The
pill says what the number is to a screen reader and as its tooltip (*Words in selection*), shows it
a step brighter, and keeps the total's width, so the pills beside it never move (`StatusAside`,
`toolbox.pills.setStatus`, ADR-0045). One addition to `counts`, so `SURFACE_VERSION` stays 1:

- `counts.selectedWords?(doc, from, to)`, optional: the words between two positions by the rule
  `counts.words` counts by — for the screenplay the ledger's (ADR-0017): split on whitespace, cut
  material and the title page left out, a comment never a word (`wordsBetween`, `counts.ts`). A
  line wholly inside the selection is counted as `wordsIn` counts it, remembered, so selecting the
  whole script costs no more than its count.
- `counts.text(page, pages, words)` is unchanged: the session asks it again with the selection's
  words in the total's place. (A fourth `selected` number was added and taken out again before
  this reached `main`, so nothing that shipped changed shape.)

The session asks for it only when the selection is not empty, so the typing path — whose selection
is a caret — never counts anything more (`manuscript-session.test.ts` holds it to that; the
keystroke budget is unchanged). Notes says its own selection the same way, `w. 3` in place of
`w. 6`, from its own count (`wordsOf`, the same rule).

**Only while the selection is shown** (Noah, after trying it again, 2026-12-03). A click away from
the paper — on the desk, on chrome, into a dialog, to another workspace — took the highlight off
the words, but the count stayed until the caret came back. The cause: the count read the editor's
own selection, which ProseMirror keeps when the keys leave the paper; the highlight is the
webview's, which goes. Now the session asks its host whether the selection is still shown
(`SessionPorts.selectionShown`, `NotesSessionPorts.selectionShown`: the keys in the paper, or in the
note) and says the total when it is not; the Editor and Notes say the count again whenever the keys
come to their text or leave it. **The window's own focus is not asked**: behind another window
(alt-tab) the keys and the highlight stay on the paper, so the selection's count stays too, and a
click anywhere in the app clears it. Asked only when there is a selection, so typing asks nothing
more (`test/app/select-all.test.ts`, the session tests). Not a contract change: these are the
session's ports, not the surface's or the toolbox's.

## Amended 2026-12-03: Export As's options — which draft, and what a format may set (pre-MVP polish)

Noah's list asked for four export options: blank lines before scene headings, which draft or
revision, the draft's number in the file's name, and in the title page's notes. The export flow
stays general — the dialog lists the surface's formats and knows none by name — so each option is
one of two kinds:

- **The Editor's, for every format: which draft.** Export As's Draft row offers every draft of the
  project, the one on the paper chosen to begin with, each named as the draft pill names it,
  with the word "Draft" before it (`exportDrafts`, `draft-pill.ts`). The paper's draft is exported from its live words, unsaved
  typing included, as before; any other is read from its file (`openProject`), **only read**, so a
  locked draft is never written. The two switches that add the draft's name — after the file's
  name (`Night Ferry - Draft 1.1.pdf`) and as one more line of the title page's notes — start off,
  and are the export's alone (`ExportJob.nameSuffix`, `ExportJob.titlePageNote`).
- **The surface's, declared on each format row** (additions to `ExportFormat`, so
  `SURFACE_VERSION` stays 1): `formatting`, the ids of the surface's own formatting choices
  (`SurfaceProject.formattingChoices`) an export may set for itself — the PDF declares
  `blank-lines`, starting at the project's own value, and the Fountain copy declares none, its
  blank lines being the script's; and `titlePageNote`, whether the format has a title page to put
  a line in (PDF and Fountain do; Final Draft, unwritten, does not).

Left as it opens, an export is byte for byte what it was (`test/project/export-options.test.ts`),
and exporting changes no file in the project (`test/app/export-dialog.test.ts` compares every byte
of an invented project, a locked draft exported from it).

## Amended 2026-12-05: hiding the side panels (polish pass 2, YUG-22)

**View offers a row for each of the Editor's side panels, and All Panels** — the Menus panel
(the formats, and File, Edit and View; F6), the *Jump to* panel by the surface's name for it (Scenes, F7), Element Types (F8), Search
(F9), and All Panels (Ctrl+\), each ticked while its panel shows, as Spellcheck is while the pass
is on (`panel-toggles.ts`). All Panels hides every panel while they all show, and otherwise shows
every one. The keys are rows of the command table, heard wherever focus is, and the writer's to
rebind; none of them clashes with another key of the Editor's, its surface's or the application's
(`test/app/panel-toggles.test.ts`).

- **A hidden panel keeps its room** (`visibility: hidden`), so nothing else moves: not the panel
  below it, not the comment cards under the column, and never the paper, which the desk centres
  whatever the columns hold. The Menus panel's File, Edit and View still drop on Alt+F, Alt+E and
  Alt+V while it is hidden, drawn where they always are, so View — and the way back — is never out
  of reach.
- **Remembered per project**, in the Editor's own place in the toolbox's memory, beside the draft
  on the paper (`hidden-panels`, the ids joined by commas), and read when the project opens. No
  new store: the place is the one `paper` is already kept in. Nothing is said when a panel goes.
- **The panels are the Editor's**, as the sorting table has them; the surface still only names the
  *Jump to* panel. Nothing in the contract changes: **`SURFACE_VERSION` stays 1**, and the toolbox
  is untouched by this part.
- **View ▸ Hotkeys runs its last section on into the other column** (`columnsOf`) when that keeps
  it inside the app's first window (1100 × 820): the five new rows would have made the Editor's
  glance 850px high. Everywhere's last rows now sit at the foot of the screenplay's column, under
  their heading again.

## Amended 2026-12-05: hiding the comments (polish pass 2, YUG-22)

**View ▸ Comments (Ctrl+/) hides every comment's card, connector line and tint at once**, and shows
them again; ticked while they show. All or nothing: there is no hiding one comment. It is drawing
only. **The script, the file saved and the counts never change**: no transaction is made, the
comments stay in the manuscript as written, and the word count — which never counted a remark —
is the same hidden or shown (`test/app/comments-hidden.test.ts` saves the same bytes both ways).

- **Add Comment is refused, quietly, while they are hidden** — its key does nothing, and its menu
  rows are greyed — because its card could not be seen. The conservative of the two choices (the
  other was to show them again); nothing is said either way.
- **Remembered per project**, as the hidden panels are (`hidden-comments: yes` in the Editor's
  place), and read when the project opens.
- **Free on the keystroke path**: while hidden the cards' layer measures and draws nothing, and the
  tint is the stylesheet's (`.desk--comments-hidden`). Words being typed in a card when they are
  hidden are kept first, and the keys go back to the paper.
- Comments are drawn by the Editor (`comment-cards.ts`) from what the surface says
  (`Surface.comments`); **`SURFACE_VERSION` stays 1** and the toolbox is untouched by this part.

**Note, 2026-12-05 (Noah's retest, the same day): the tints stay.** Hiding the comments now takes
only their cards and connector lines off the screen. The tint and underline on each comment's words
stay on the paper, so the writer can still see where the comments are. Add Comment is still refused
quietly while they are hidden: a new comment's card could not be seen any more than before, and
showing them again unasked is the choice this amendment turned down. Nothing else above changes;
the bytes saved are still the same hidden or shown.

## Amended 2026-12-05: search commands, built (polish pass 2, YUG-22)

**Built, for exactly these six.** A command is a short prefix and a colon at the very start of
Search's box (`src/search-commands.ts`); the rest of the box is searched the command's way:

| Command | Whose | What it finds |
| --- | --- | --- |
| `pg: 23` | the Editor's | Page 23's first line, as one find; Enter goes there. A page past the last is the last, quietly; anything but a whole number finds nothing. |
| `cm: text` | the Editor's | The text in comments' remarks only; a find selects the words the comment is about. |
| `ac: text` | the screenplay's | Action lines only. |
| `di: text` | the screenplay's | Dialogue only. |
| `sc: text` | the screenplay's | Scene headings only. |
| `by: NAME text` | the screenplay's | The dialogue NAME speaks (`MARGO (V.O.)` is MARGO). With no text, every line of theirs. |

- **Whose is which, by the sorting rule.** Pages are the Editor's — the paper, its sheets and the
  page each element starts on — so `pg:` works for any surface unchanged; so are the comments'
  cards, drawn from `Surface.comments`, so `cm:` is the Editor's too. Element kinds are the
  surface's, so the kind filters and `by:` are the screenplay's.
- **The contract gains one optional part, `Surface.search`**: `commands`, each a `prefix`, a
  `label`, an optional `names` (a named kind's id: `by:` names a `character`), and `find(doc,
  query, named?)`. A kind filter is one line in the screenplay (`byType`). **An addition: no
  contract shape changed, and `SURFACE_VERSION` stays 1.** The toolbox is untouched:
  `TOOLBOX_VERSION` stays 3.
- **The Editor reads one list** (`searchCommandsFor`): its own two first, then the surface's; a
  surface's command can never shadow one of the Editor's. Adding a command is one entry in either
  list (`test/app/search-commands.test.ts` adds one for a sketch surface).
- **Names can have spaces.** `by:` reads the name off the front by the longest name on the
  toolbox's character list — the list autocomplete offers from — so `by: MARGO LANE the lamp` is
  MARGO LANE with MARGO on the list too. While a name is typed, the names it begins are offered
  under the field, and Tab takes the first. A name not on the list is taken to be the first word,
  and the hint says "(not on the list)", so a cue the writer took off the list is still found.
- **Plain text stays plain.** Only a prefix in the list is a command, at the very start of the
  box: `Note: this`, `zz: lamp` and `ch: one` are searched as the words they are. **`ch:` is not a
  command**: it is kept for prose's chapters.
- **Quiet.** While a command is typed, its label shows under the field with a Lucide icon
  (`ListFilter`), in tokens; nothing else is said, and an unknown prefix is just text. Results
  list, move (Up, Down) and jump (Enter) as Find's do, the found words marked. On a locked draft
  Search reads and jumps, and writes nothing.
- **Off the typing path.** A command runs on the search box's input, never on the paper's keys:
  the keystroke budget and the held-key pacer are untouched.

**Note, 2026-12-05 (Noah's retest, the same day): `by:` offers names as a cue does.** The names on
offer for a name being typed after `by:` no longer sit in a line under the field with Tab taking the
first. They drop down just below the name in the box, in the paper's own offer list
(`drawChoices`, `autocomplete-draw.ts`), by the same rule over the same list as a cue being typed
(`namesFinishing`, `src/names/named-things.ts`): the best three, in the list's order. Up and Down
move the light, Tab or Enter take the lit name with a space after it, a press on one takes it, and
Escape puts the list away first — the dialog closes only on a second Escape. While names are on
offer Enter is the offer's; with none, it searches as before. One difference from a cue: a space
after the name ends it, because the words searched for come next.

## Amended 2026-12-05: prose will be many chapter files (ADR-0047)

**A novel is one file per chapter, shown as one long scroll**
([ADR-0047](0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md), Noah, 2026-12-05). The
contract assumes one manuscript file: `Surface.file` names one, and the manuscript session
(`src/project/manuscript-session.ts`) takes one manuscript and holds one editing state. Prose will
need both to learn a work made of many chapter files, with only the chapters near the viewport
mounted. **That is a known future amendment, and nothing is added now.** The caution above still
holds: nothing goes into the contract "for prose" until prose is being built, and the shape of
the new part is open (ADR-0047, *Open questions*; [`docs/PROSE.md`](../PROSE.md)).
**`SURFACE_VERSION` stays 1.** The sorting table's rows for the boneyard and the title page are
corrected the same day.
