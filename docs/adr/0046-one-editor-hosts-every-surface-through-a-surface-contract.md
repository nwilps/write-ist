# One Editor hosts every surface, through a surface contract

**There is one Editor workspace, and it adapts to the surface it hosts. The Editor owns the jobs
every surface shares; the surface supplies its format's details through a written list — the
surface contract — and the Editor stops reaching into `src/screenplay` directly. Getting there is
two pull requests: first the Editor moves wholly onto the toolbox, then screenplay plugs in through
the contract.**

**Status: Proposed, 2026-12-01 (YUG-13, Noah's direction).** A design note: nothing here is built.
This is pull request 1 of 3; it plans the other two. If accepted, it answers the question ADR-0005's
2026-12-01 amendment left open — a surface is *not* a kind of workspace; it is what the Editor hosts.

## In one minute

- **Today** the Editor is the only workspace that still goes around the toolbox (ADR-0045), and it
  is wired straight to the screenplay code: about 30 import lines across 12 of its 25 files name
  `src/screenplay`, and the manuscript session under it adds 15 more. Nothing says what a surface
  must provide, so a second surface would mean rewriting the Editor.
- **PR 2 — the Editor on the toolbox.** Menus, dialogs, saving, spelling, side panels and hotkeys
  go through the toolbox, as Notes and Plan already do. **Nothing on screen changes.**
- **PR 3 — the surface contract.** A written list of what a surface tells the Editor: its
  elements, how Tab and Enter step between them, how it looks on the paper, where pages break,
  which named things it tracks, what its jump list is, how it writes comments, and which export
  formats it offers. Screenplay fills in that list; the Editor reads only the list.
  **Nothing on screen changes** here either.
- **The sorting rule:** anything a second surface could plausibly use is a general Editor or
  toolbox job that the surface configures. Only what truly belongs to one surface — the title page,
  dual dialogue — lives wholly in the surface. The table below sorts every Editor file and every
  screenplay feature.
- **`LATER:` is a separate fix.** A scene heading like `LATER:` saves correctly, but it lands on the
  Location List as a place called `LATER:`. PR 3 makes the lists able to take such an entry; what
  the lists *should do* with it is Noah's call (open question 1), and that small change follows
  PR 3 on its own.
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

## What it decides (if accepted)

### One Editor; who does what

The **Editor** owns the shared jobs: the paper and its sheets, typing, the caret and its margins,
undo, find, zoom, saving, the writer's place, drafts and locking, comments' cards, goals, and the
frame of every dialog and panel. The **surface** supplies the details: its element and line
types, their styling, what Tab and Enter do, pagination and what is drawn at a seam, its export
formats, the named things it tracks, what the jump list holds, its comment delimiters, and how
pasted text becomes elements.

**The sorting rule.** Would a second surface plausibly use it? Then it is a general job — the
Editor's, or the toolbox's if another *workspace* would use it too — and the surface configures
it. Only what is truly one surface's moves wholly into that surface. This is the test
`docs/WORKSPACES.md` §4 already uses for toolbox against surface; this note applies it inside the
Editor.

### The surface contract (PR 3)

A `Surface` is a plain object the Editor is handed, holding the following. Each is something the
Editor already gets from `src/screenplay` today; the contract only names it.

| The surface tells the Editor… | Screenplay's answer today |
| --- | --- |
| Who it is, and its file (`.fountain`) | `MANUSCRIPT_FILE`, `src/project/bundle.ts` |
| How bytes become elements and back (the round trip) | `parse`, `serialise`, `import.ts` |
| Its element types, their names, side-panel rows and Ctrl+1…7 | `schema.ts`, `NUMBERED_TYPES` |
| What Tab, Shift+Tab and Enter do | `element-keys.ts`, `TAB_CYCLE` |
| How it looks on the paper, and the project's formatting choices | `formatting.ts`, `editor.css` |
| Where pages break, and what a seam shows | `layout.ts`, `paginate.ts`, `sheets.ts`, `continuations.ts` |
| How words and pages are counted | `counts.ts`, `pdf-pages.ts` |
| Which elements start a range in the jump list, and the list's title | `scene-heading`, "Scenes" |
| Which named things it tracks, and how to read them off an element | `names.ts`: character, location |
| Its comment delimiters | `src/comments.ts` (already holds both surfaces') |
| Its export formats | `EXPORT_FORMATS`, `src/project/export-formats.ts` |
| Which text spellcheck and find read | `spellcheck.ts`, `search.ts` |
| What a caret place is | `caret-place.ts` |
| How pasted text becomes elements | `clipboard.ts` |
| **Extra hooks**, optional (below) | dual dialogue, title page, heading autocomplete |

The Editor picks the surface from the project's format, through a short list of surfaces kept
beside the workspace registry — not in the shell, which still must not contain `"screenplay"`.
Today every format names screenplay, so it always picks screenplay.

### Named things, and irregular entries

Today `NameKind` is exactly `"character" | "location"`, written into the lists, the names file, the
dialog and the commands. In PR 3 the lists become the Editor's general job and the **kinds come
from the surface**: each kind has an id and the name its menu item and dialog use ("Character
List"). The surface supplies one reader — *what does this element name?* — which may answer
nothing, one entry, or more. The lists keep what they keep now (counts, added and removed by hand,
`names.txt`, autocomplete by prefix) and **assume nothing about a name's shape**: any non-empty
name under any declared kind is accepted. Everything about `INT.`, `EXT.` and times of day stays in
the screenplay's reader and its heading autocomplete.

That is how an irregular entry gets in: the reader decides what `LATER:` is, and whatever it
answers — no place, a place, or an entry of another kind — the general lists can hold. The jump
list already copes, because it shows a heading's text as written.

**The `LATER:` bug, measured on `main` (412f064).** A scene heading `LATER:` is written to the file
as `.LATER:` (forced) and reopens as a scene heading: the round trip is right. But `locationName`
strips no prefix and finds no time of day (the colon keeps `LATER` from matching), so `LATER:` goes
on the **Location List**, and typing `INT. LA` offers `LATER: - ` as a place. Plain `LATER` (no
colon) is read as a time of day and names no place, so the two spellings behave differently.

**It is a separate piece of work, after PR 3, not part of it.** PR 2 and PR 3 promise no visible
change, and their tests prove it by passing unchanged; a fix that changes what the Location List
holds would mix a wanted change into a refactor, and a slip in one could hide behind the other.
The fix also needs a decision only Noah can make (open question 1). After PR 3, it is one change
in the screenplay surface's reader plus its tests. It could equally land before PR 3, in
`names.ts`; it is simply smaller after.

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
- **`TOOLBOX_VERSION` stays 1 through both PRs.** PR 2 *adds* to the toolbox (below); adding is
  free (ADR-0045, rule 1). The surface contract is a separate contract, not a toolbox call. Only
  **retiring the earlier calls** (`filesystem`, `places`, `setStatus` and the rest) raises the
  version to 2, and that is its own dated amendment to ADR-0045 (open question 3).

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
| `panels.ts` | Configured | The two columns are the Editor's; the element rows and the jump list's contents are the surface's. |
| `scene-jump.ts` | Configured | "Jump to the next range" is general; the surface says which element starts one (scene heading; for prose, a chapter heading). |
| `search-dialog.ts` | General | Find is every surface's; the surface only says which text is searched. |
| `caret-centre.ts` | General | Centring the caret after a jump knows no format. |
| `caret-margin.ts` | General | Keeping the caret clear of the fades knows no format. |
| `margin-click.ts` | General | A click in the margin goes to a drawn line, of any surface. |
| `paper-zoom.ts` | General | Zoom levels are measured from the window, not the format. |
| `sheet-break.ts` | Configured | Drawing the seam is the Editor's; `(MORE)` and `(CONT'D)` come from the surface. |
| `paper-formatting.ts` | Configured | Applies the project's formatting choices, which the surface defines. |
| `autocomplete-draw.ts` | General | Draws whatever offer it is given, as ghost text and a list. |
| `name-list-dialog.ts` | Configured | One dialog for any kind of named thing; the kinds and titles come from the surface. |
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
| Character and location lists (`names.ts`) | Configured | Lists are general and their kinds open; reading a cue or a heading is screenplay's. |
| Heading autocomplete (`INT.`, times of day) | Surface-only | An extra hook on the general offer. |
| Scenes list and Previous/Next Scene | Configured | The jump list is general; "scene" is the surface's word. |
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
| Boneyard | Surface-only | Fountain's `/* */`; prose has no equivalent today. |
| Title page | Surface-only | Fountain's title page; nothing like it is planned for prose. |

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
5. **Hotkeys.** The command table is registered through the toolbox, and `main.ts` stops importing
   `workspaces/editor/commands.ts`. The table's keys can be rebound in Settings ▸ Hotkeys;
   `toolbox.hotkeys.add` cannot do that yet, so it gains an option for it (an addition).
6. **Side panels.** After menus and hotkeys, which they use.
7. **Saving, last.** The manifest's `files` declares what the Editor writes (`manuscript.fountain`,
   `drafts/`, `drafts.md`, `names.txt`, `goals.md`). The manuscript session is handed a disk
   scoped to those files, so the save routine itself does not change. Export As and Save a Copy
   write outside the project, so the toolbox gains a call to write to a place the writer has just
   chosen. `filesystem` is then unused.
8. **The door shuts.** The Editor's folder joins the list `test/app/toolbox.test.ts` holds to the
   toolbox alone.

## PR 3: screenplay through the contract

1. **Write the contract, change nothing.** A `Surface` type, and a screenplay surface that fills
   it from the functions that already exist. A test checks screenplay fills every part.
2. **Choose the surface.** The short list of surfaces, and the Editor picking one from the
   project's format.
3. **Move the Editor's imports onto the surface, one group at a time**, in this order: reading and
   writing; elements and keys; styling and pagination; counts; named things (the lists become
   general, kinds from the surface); the jump list; comments and marks; export formats; spellcheck,
   find, caret place and paste.
4. **The manuscript session too.** `src/project/manuscript-session.ts` takes the surface instead
   of importing screenplay.
5. **Surface-only window code moves out of the Editor's folder**: the title page dialogs, and the
   dual dialogue and page break commands, as extra hooks.
6. **The new door shuts.** A test fails if any file in the Editor's folder or the manuscript
   session imports `src/screenplay`.

## How tests guard it

- **Nothing on screen changes, so no expected value changes.** Both PRs pass the existing app
  tests untouched: about thirty under `test/app/` drive the Editor (commands, dialogs, panels,
  jumps, search, export, drafts, title page, zoom, spellcheck). A test edited to pass is a bug
  found, per `AGENTS.md`.
- **The round-trip gate**, `npm test`, with the corpus run locally: byte-for-byte, and the element
  census and name-list counts before and after, quoted in each PR.
- **Two boundary tests** that can fail: PR 2's (the Editor imports only the toolbox) and PR 3's
  (the Editor and session import no `src/screenplay`). Each is first shown a file it must object to
  (`docs/STANDARDS.md`: a check that cannot fail is a reassurance).
- **`shell-knows-nothing.test.ts`** keeps holding: the surface list lives outside `app/src/shell/`.

## Risks

- **Saving is where a writer can lose words.** Step 7 of PR 2 moves last and alone, keeps the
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
- Retire the toolbox's earlier calls, or raise `TOOLBOX_VERSION` (open question 3).
- Fix `LATER:` (above).
- Decide runtime loading, a sandbox, or community surfaces (ADR-0045, *Not yet*).

## Open questions for Noah

1. **What should `LATER:` do?** Today it is a place on the Location List. Should a heading like it
   be (a) left off every list, (b) on a list of its own — and if so, what is that list called — or
   (c) left as it is? And should `LATER:` and `LATER` behave the same?
2. **What is the jump list called in general?** The glossary keeps "section" away from chapters,
   and "scene" is screenplay's. The Editor needs one word for "the ranges a writer jumps between";
   the panel itself would still say "Scenes".
3. **When do the earlier calls retire?** Straight after PR 2 (one amendment to ADR-0045,
   `TOOLBOX_VERSION` 2), or later? No workspace outside this repository relies on them yet.
4. **Should the surface contract carry a version** like the toolbox, from the start? A hand-built
   surface would rely on it the way a workspace relies on the toolbox.
5. **Named things: the Editor's, or the toolbox's?** `docs/WORKSPACES.md` §4 lists them as a
   toolbox job. This note makes them the Editor's in PR 3; moving them on into the toolbox, so
   another workspace (a Characters workspace, say) could read the lists, would be a later step.
   Is that the right order?
6. **"Surfaces that are just workspaces."** `docs/WORKSPACES.md` *Planned* describes surfaces
   becoming workspaces. This note proposes the opposite shape — one Editor that hosts surfaces —
   as Noah directed. If accepted, that *Planned* entry is rewritten to match.
