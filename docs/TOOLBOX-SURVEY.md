# Toolbox survey — what is still outside the toolbox and the surface contract

**A report, 2 December 2026, on `main` at `8547a68` (the merge of PR #174).** `TOOLBOX_VERSION` was 2;
`SURFACE_VERSION` is 1. It sorts what is left and proposes an order of work for Noah to approve,
change or drop.

> **Status, 2 December 2026:** steps **1–8 (1a–1h) are built**, in one pull request
> (branch `refactor/toolbox-survey-1-8`), with Noah's decisions: one Undo and Redo for every
> workspace; Ctrl+K a global key and the Hotkeys list contextual; the File rows in Notes and Plan;
> Notes' Spellcheck kept on Ctrl+;. `TOOLBOX_VERSION` is now **3** (ADR-0045, amended 2026-12-02).
> Steps **9–10 (1i) are built** too, in a second pull request stacked on the first (branch
> `refactor/toolbox-survey-9-10`): the surface contract gains `project`, and `SURFACE_VERSION`
> stays 1 (ADR-0046, amended 2026-12-02). Each entry below says what was done.

Read with: [ADR-0045](adr/0045-every-workspace-is-given-one-versioned-toolbox.md) (the toolbox, and
its amendments), [ADR-0046](adr/0046-one-editor-hosts-every-surface-through-a-surface-contract.md)
(the surface contract, and its amendment), and [`WORKSPACES.md`](WORKSPACES.md).

## Summary for agents

A reading aid added for implementing agents; the report below it is the record and wins.

- **What it is:** a report (2 December 2026) sorting what was still outside the toolbox
  (ADR-0045) and the surface contract (ADR-0046) into three groups, with an order of ten pull
  requests.
- **Status:** **all ten are done.** Steps 1–8 (1a–1h) in one pull request, steps 9–10 (1i) in a
  second. `TOOLBOX_VERSION` is now **3** (ADR-0045, amended 2026-12-02); `SURFACE_VERSION` stays
  **1** (the contract gained `project`; ADR-0046, amended 2026-12-02). The five known gaps are all
  closed (*Already known*).
- **The groups, and the rule to honour:**
  1. **Move into the toolbox** (or behind the surface contract): only when a second workspace or
     surface already uses it, or plausibly would. Each entry names that second user.
  2. **Fine where it is:** one user only; most of the Editor's own work stays in
     `app/src/workspaces/editor/`.
  3. **App-only core:** no workspace or surface replaces it — saving and crash safety, the
     application's own keys, Settings, the screens before a project opens. This is about
     organization, **not security**: a real sandbox is under *Not yet* in ADR-0045, and nothing
     here builds it.
- **Caution carried from ADR-0046:** until prose exists, add nothing to the contract "for prose"
  beyond what opening, saving and counting need today.
- **Where to look:** *1. Move into the toolbox* (1a zoom keys … 1i Fountain outside the contract,
  each with what was done); *2. Fine where it is*; *3. App-only core*; *Already known*; *Proposed
  order of pull requests* (the table, with each step's version effect).

## In one minute

- **The two doors are in place.** The Editor, Notes, Plan and the template use only the toolbox,
  and the Editor uses only the surface contract to reach the screenplay. Tests hold all of that.
- **What is left falls into three groups:**
  1. **Move into the toolbox** (or behind the surface contract): pieces that two or three
     workspaces each build for themselves today, or that a second surface would need. Nine small
     pull requests, listed in order at the end.
  2. **Fine where it is:** pieces only one workspace or surface uses. Most of the Editor is here,
     and that is correct: the Editor already shares them with every surface it hosts.
  3. **App-only core:** pieces no workspace or surface may replace, such as saving, crash safety,
     the application's own keys, Settings and the screens before a project opens.
- **The five known gaps** are each placed below. See *Already known* at the end.

## How to read the groups

**The test for group 1** is the one ADR-0046 and `WORKSPACES.md` §4 already use: *would a second
workspace or surface use it?* Group 1 only includes a piece when a second one already uses it, or
plausibly would. Each entry names that second user.

**Group 3 is about organization, not security.** "Must not override" means the code is arranged
so that no workspace *needs* to, and a test fails if one in this repository reaches past the
toolbox. It does **not** stop a workspace that wants to misbehave. A workspace runs inside the
application, with the application's access to the disk and the window. A workspace written by
someone else would be as trusted as Write-ist itself. A real sandbox is listed under *Not yet* in
ADR-0045, and nothing here builds it.

---

## 1. Move into the toolbox

Each of these is either built two or three times today, or tied to the screenplay where a second
surface would need it.

### 1a. The webview's zoom keys, swallowed — **done**

> **Done (step 1):** the shell keeps the zoom keys from the webview unless the workspace on screen answers one (since 1h, in the registry's `answerWindowKey`). Notes' and Plan's copies are gone; `icon` and `tokenMilliseconds` rode along into the public module.

Notes and Plan each keep the same list of the window's zoom keys (Ctrl+=, Ctrl+−, Ctrl+0) and
answer them with nothing, so the whole window does not zoom (`notes.ts` `WINDOW_ZOOM`, `plan.ts`
`WINDOW_ZOOM`). The Editor answers the same keys with the paper's zoom. **Second user:** every
workspace that does not zoom, including any new one, which would otherwise copy the list a third
time or forget it. **Where it goes:** the shell swallows them unless the workspace on screen
declares a zoom key of its own.

### 1b. The right-click menu's keys — **done**

> **Done (step 2):** `asksForRightClickMenu`, in the public module, used by the Editor, Notes and Plan. The three ids stay, so the writer's keys keep working.

The Editor, Notes and Plan each check the Menu key and Shift+F10 by hand. Each also declares its
own "Right-Click Menu" key (Ctrl+Alt+Enter), kept under three ids (`context-menu`,
`notes-context-menu`, `plan-context-menu`). **Second user:** all three already, and the template's
pattern. **Where it goes:** one helper in the toolbox's public module that says whether a press asks
for the right-click menu. The writer's rebinding of each workspace's key must keep working.

### 1c. Spelling's right-click group and its switch — **done**

> **Done (step 3):** `spellingItems`, `spellcheckItem` and `SPELLCHECK_KEY` (Ctrl+;, unchanged in both workspaces), shared by the Editor and Notes.

The Editor and Notes each build the same menu group: up to five suggestions, "No Suggestions",
Add to Dictionary, and a ticked Spellcheck item, plus the Ctrl+; switch and the spellcheck pill
(`notes.ts` `menuItems`; the Editor's `context-menu-items.ts`). The dictionary is already the
toolbox's (`toolbox.spelling`). Only the menu and the switch are copied. **Second user:** Notes
today, and Plan's card text if it ever gets spellcheck.

### 1d. The text-editing keys and the clipboard items *(known gap)* — **done**

> **Done (step 4):** `TEXT_EDITING_KEYS` and `clipboardItems`; `declareHotkeys(…, { textEditing: true })` lists Cut, Copy, Paste and Select All under a workspace, locked. Notes says so. (Notes' Undo and Redo went to 1e instead.)

Notes' editing view answers Cut, Copy, Paste, Select All, Undo and Redo from a hard-coded list
(`notes.ts` `KEYS`, and a ProseMirror keymap). They are **not rows in Settings ▸ Hotkeys**, because
the fixed set names only the Editor's typing keys (`TYPING_KEYS`, `commands.ts`). The Editor's and
Notes' right-click menus also build the same Cut / Copy / Paste / Select All items. **Second user:**
Notes already. **Where it goes:** one shared list of text-editing keys that any workspace with a
writing area can say it uses, listed and locked in Settings under that workspace, as the Editor's
typing keys are. The clipboard items come with it.

### 1e. Undo and Redo *(known gap)* — **done**

> **Done (step 5), Noah's decision: one key for every workspace.** Undo and Redo are global keys (`GLOBAL_KEYS`), set once in Settings ▸ Hotkeys under Everywhere; each workspace answers them from its own history (`undoOrRedo`, which keeps Ctrl+Shift+Z redoing). Plan's old rebinds are carried over.

Undo and Redo are built three times, each a little differently:
- **Editor:** commands in its table (`commands.ts`, `undo`, `redo`), rebindable, with Ctrl+Shift+Z
  turned into Redo by hand (`editor.ts`).
- **Plan:** declared keys (`plan-undo`, `plan-redo`), rebindable, with Shift handled by hand on the
  grid.
- **Notes:** fixed in its keymap (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z), not rebindable, and its own menu
  items.

Each workspace's *history* is rightly its own: what one step is differs between the paper, a note
and a card. What is copied is the command around it: its name, icon, keys, the Shift rule and the
menu items. **Second user:** all three already. **Decision for Noah:** whether Undo is one key the
writer sets once for every workspace, or one per workspace as today.

### 1f. View ▸ Hotkeys (Ctrl+K) *(known gap)* — **done**

> **Done (step 6):** Ctrl+K is a global key, answered everywhere and never shadowed; the list is the application's (`app/src/screens/hotkeys-dialog.ts`), read from the registry for the workspace on screen ("Hotkeys: Plan"), with "All Hotkeys in Settings". Settings ▸ Hotkeys groups every key under a heading. `TOOLBOX_VERSION` 3. Notes' Spellcheck stays on Ctrl+; (it was never Ctrl+K by default).

The glance at the keys is the Editor's alone (`keyboard-shortcuts-dialog.ts`, the `keyboard-shortcuts`
row in `commands.ts`). It lists the Editor's keys and the tabs' Alt keys, but not Notes' or Plan's,
and Ctrl+K does nothing outside the Editor. The plan is for it to become **contextual** (the keys of
the workspace on screen, with the application's own) and a **global key**. **Second user:** Notes,
Plan and every future workspace. **Where it goes:** the dialog reads the one registry of keys
(`app/src/shell/hotkeys.ts`) for whichever workspace is on screen. Ctrl+K becomes an application key.
**Note:** adding Ctrl+K to the keys `declareHotkeys` refuses changes what a call refuses, so under
ADR-0045's rule it raises `TOOLBOX_VERSION` to 3, with a dated amendment.

### 1g. The application's File menu rows — **done**

> **Done (step 7), Noah said yes:** `FILE_ROWS` and `toolbox.menus.fileMenu`; Notes and Plan show a "File [Alt + F]" menu beside the workspace bar, so Settings is reachable without going Home.

Save Project, Open Project, Edit Project Details, Settings… and Home are rows in the Editor's
command table (`commands.ts`), so they only appear in the Editor's File menu. In Notes and Plan the
writer reaches Edit Project Details only through the name pill, and **cannot open Settings at all**
without first going Home. **Second user:** Notes and Plan. **Where it goes:** the application
offers these rows, and any workspace that draws a menu places them. **This changes what the writer
sees**, so it needs Noah's say before it is built.

### 1h. Answering keys *(known gap)* — **done**

> **Done (step 8):** the registry answers the window's keys once (`answerWindowKey`, through the shell): not under a dialog, not for a key being recorded, only for the workspace on screen. Workspaces hand it an answer with `toolbox.keys.answer`; none listens to the window itself. Keys a focused writing area hears stay answered there.

Every workspace still listens to the window itself, and runs the same checks before asking the
shared list `matches`: is it on screen, is a dialog open (`document.querySelector("dialog[open]")`,
in more than a dozen places), is Settings recording a key (`isCapturedKey`), is focus in a text field.
ADR-0045 (amended 2026-12-01, *Dispatch*) left moving this into the registry "for when a reason
comes", because it changes when and where each key is heard. **Second user:** all three. 1a to 1f
each remove some of the copied checks, so this comes last among the key work, once what remains
is clear.

### 1i. Fountain outside the surface contract *(known gap)* — **done**
The Editor and the manuscript session reach the screenplay only through the surface. But the
project layer beneath them, and a few app screens, still read and write Fountain directly:

- **Opening, saving and the ledger** (the known gap): `src/project/open.ts` calls the screenplay's
  `parse`; `save.ts` is typed on the screenplay's document and imports from its importer; `ledger.ts`
  counts words and `pageCount` on a screenplay. ADR-0046's amendment names this, along with the
  session's `HostedTypes`.
- **The rest of the same thread:** New Project writes a Fountain manuscript (`create.ts`), Import
  takes only Fountain (`import.ts`, `import-project.ts`), Save a Copy is Fountain's
  (`copy.ts`, and the "Save a copy as Fountain" chooser in `main.ts`). The project's formatting
  choices are the screenplay's (`details.ts` imports its `Formatting`; Settings ▸ New Project
  Defaults draws a "Screenplay" block, `settings.ts`). Some words the writer reads still say
  "screenplay" ("Reading your screenplay…").

**Second user:** prose, or any hand-built surface, which could not open, save or be counted today.
**Where it goes:** behind the surface contract, so the project layer uses the surface's `read`,
`write` and `counts`, and the surface declares its formatting choices, as a workspace declares its
settings. **The safe save itself does not move.** It is app-only core (group 3). Only *which bytes
mean what* moves.

**Done (2 December 2026).** The surface contract gains one group, `project` (`SurfaceProject`):
`open`, `bringIn`, `blank`, `titleOf`, `ledgerCounts`, `importFiles`, `copyFiles` and
`formattingChoices`. `open.ts`, `save.ts`, `ledger.ts`, `create.ts`, `import.ts` and `copy.ts` ask
it and import nothing of `src/screenplay`; the Import picker and Save a Copy's dialog read their
files from it; Settings ▸ New Project Defaults draws a type's formatting under its surface's name.
The screenplay's answers are what the project layer did before (`src/screenplay/project-files.ts`),
held to the same bytes by `test/project/surface-project.test.ts`. "Reading your screenplay…" and the
two save troubles name the manuscript by its surface. Nothing changes on screen. The safe save did
not move. **Left:** `details.md` keeps formatting under the screenplay's names (`details.ts`), and
Export As's bold switches are the screenplay's (ADR-0046, amended 2026-12-02, *Gaps*).

### Small helpers that can ride along
Reading a timing token in milliseconds is written twice (`shell.ts` `savingLook`, `plan.ts`
`tokenMilliseconds`). Drawing a Lucide icon with `aria-hidden` is written in several files. Neither
is worth a pull request of its own. Either can go into the public module with 1a.

---

## 2. Fine where it is

Each piece below has one user. Moving it would make the toolbox bigger without anything gaining.

**The Editor's own work** (`app/src/workspaces/editor/`). The Editor is the one workspace that
hosts surfaces, so its general jobs are already shared with every surface through the Editor. That
is ADR-0046's design, not a leftover.
- **The paper:** sheets, the seams (`sheet-break.ts`), zoom (`paper-zoom.ts`), the caret's margins
  and centring (`caret-margin.ts`, `caret-centre.ts`), clicks in the margin (`margin-click.ts`), and
  the project's formatting on the paper (`paper-formatting.ts`).
- **Typing aids:** autocomplete's drawing (`autocomplete-draw.ts`), Search (`search-dialog.ts`;
  ADR-0046 keeps Search the Editor's, with search commands planned there), and the side panels and
  Previous/Next (`panels.ts`, `scene-jump.ts`; the *Jump to* list itself is already the toolbox's).
- **Comments' cards** (`comment-cards.ts`, `comment-layout.ts`). `WORKSPACES.md` §4 names comments
  as an eventual toolbox job. Today only the Editor shows comments, and every surface gets them
  through it. Revisit if Notes or Plan ever wants comments.
- **The Export As flow** (`export-dialog.ts`). Surfaces supply the formats. The toolbox already has
  the parts another workspace would need (`chooseCopyLocation`, `choosePdfLocation`,
  `writeChosen`). Revisit if another workspace exports.
- **Goals, drafts and locking:** `goals-dialog.ts`, `lock-dialog.ts`, `draft-tree-dialog.ts`,
  `locked-pill.ts` (which already goes through `pills.setBesideBar`).
- **The name list dialog** (`name-list-dialog.ts`). It reads the toolbox's lists. A Characters
  workspace would draw its own.
- **The command table and the menus made from it** (`commands.ts`, `menus.ts`,
  `context-menu-items.ts`). They are the Editor's, apart from the rows in 1d, 1e, 1f and 1g.

**The screenplay's window code** (`app/src/surfaces/screenplay/`): the title page dialogs. These are
one surface's alone (ADR-0046's sorting table) and are already held to the toolbox's public module.

**Notes' and Plan's insides.** Notes' tabs, folder menu, six-tab limit and renaming
(`notes.ts`). Plan's grid, cards, outline, colour picker and structure sheets (`plan.ts`,
`src/plan/`). Each is that workspace's own way of working, and each already uses the toolbox for
everything shared.

**The template** (`_template/`). It is the example, and moves with the guide (ADR-0045, rule 3).

**Open Project's project search** (`project-search.ts`), **Home's typed tagline**
(`ghostwriter.ts`) and the logo. These belong to one screen each, and no workspace is involved.

---

## 3. App-only core

These are the application's, and no workspace or surface replaces them. ADR-0045 (amended
2026-12-01) already names the centre of it: *the safe save and its moments, the application's keys,
and Settings itself.* Again, this is how the code is organized. It is not protection against a
workspace that means harm.

- **Saving and crash safety.** The safe save (write a temporary copy, flush it, rename it;
  `safe-save.ts`), autosave and its moments (`autosave.ts`, ADR-0028), handling a file changed
  outside Write-ist (ADR-0031), never writing over a file that will not read (ADR-0008), the save
  pill, and `unmount` answering `false` so a failed last save keeps the project open. Workspaces
  reach all of this through `toolbox.files`. The Fountain parts in 1i move; this does not.
- **Closing and quitting.** The window's close button and Quit wait for every workspace's last save
  before the window goes (`main.ts` `closeProject`, `quit`, `closeWindow`). Switching away and back
  is read from Tauri.
- **The one registry of keys** (`app/src/shell/hotkeys.ts`): the fixed set (Escape, Ctrl+S, the
  tabs' Alt keys, Alt+Left, Alt+Right, and the typing keys), clash checks, rebinding, and keeping
  the writer's keys in `settings.json`. The tabs' keys themselves (`workspace-keys.ts`) are here too.
  Workspaces only declare. 1d, 1f and 1h add to this registry. They do not hand any of it out.
- **Settings and its files**: the Settings dialog (`settings.ts`), `settings.json`, appearance and
  the moving background (`app/src/background/`), and where workspaces' declared settings are drawn.
- **The screens before a project opens**: Home, Open Project, New Project, Import, Edit Project
  Details, Delete Project, the Graveyard, Recover and Exile (`app/src/screens/`, `main.ts`).
  No toolbox exists yet on these screens, and they act on whole projects.
- **The shell** (`shell.ts`): the workspace bar, where the pills sit, trouble shown beside the
  workspace, turning workspaces on and off, and carrying a project rename across every workspace
  that is open.
- **The toolbox's own machinery** (`app/src/shell/toolbox.ts`, `workspace.ts`), the workspace
  registry (`registry.ts`) and the surface list (`app/src/surfaces/index.ts`).
- **What the toolbox wraps**: the disk (`tauri-filesystem.ts`, and the Rust check behind
  `remove_workspace_file`), the dictionary (`spell-tauri.ts`), the one place store
  (`workspace-places.txt`), the ledger (ADR-0017), and turning off the webview's own right-click
  menu (`native-menu.ts`, ADR-0034).

---

## Already known

The five gaps found before this survey, and where each now sits:

| Gap | Group | Entry |
| --- | --- | --- |
| Workspaces still answer their own keys after checking the shared list | 1 | 1h — **done** |
| The Ctrl+K list is the Editor's only (planned: contextual, and a global key) | 1 | 1f — **done** |
| Notes' text keys are not rows in Settings | 1 | 1d — **done** |
| Undo and Redo are built three times: Editor, Plan, Notes | 1 | 1e — **done** |
| Opening, saving and the ledger read Fountain directly, not through the surface contract | 1 | 1i — **done** (the safe save itself stays in group 3) |

---

## Proposed order of pull requests

One piece at a time. Each pull request leaves nothing visibly different unless it says so, and
each passes the existing tests unchanged. In order:

Steps 1–8 were built together in one pull request (Noah, 2 December 2026); 9–10 in a second, stacked on it.

| # | Pull request | Size | Visible change? | Version | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | **1a** Zoom keys swallowed by the shell (with the two small helpers) | Small | No | Addition | Done. |
| 2 | **1b** One helper for the right-click menu's keys | Small | No | Addition | Done. |
| 3 | **1c** Spelling's right-click group and switch, shared by the Editor and Notes | Small to medium | No | Addition | Done. |
| 4 | **1d** Shared text-editing keys. Notes' keys become locked rows in Settings | Small to medium | Settings gains rows | Addition | Done. |
| 5 | **1e** One Undo and Redo command around each workspace's own history | Medium | Possibly, if Notes' Undo becomes rebindable | Addition (after Noah's decision) | Done. |
| 6 | **1f** View ▸ Hotkeys for whichever workspace is on screen, and Ctrl+K everywhere | Medium | Yes | `TOOLBOX_VERSION` 3, with an amendment (ADR-0045, 2026-12-02) | Done. |
| 7 | **1g** The application's File menu rows offered to every workspace | Medium | Yes: needs Noah's say first | Addition | Done. |
| 8 | **1h** Key answering moved into the registry | Medium to large | No | Probably an addition. Decide in its own pull request | Done. |
| 9 | **1i, part 1** Opening, saving and the ledger through the surface's `read`, `write` and `counts` | Large | No | `SURFACE_VERSION` stays 1 if only parts are added | Done. Stays 1. |
| 10 | **1i, part 2** New Project, Import, Save a Copy and the formatting choices asked of the surface | Medium | No | As above | Done. Stays 1. |

**Why this order:** the small key pieces come first because each removes some copied code, and
what is left shows how large 1h really is. 1f and 1g wait until 1b to 1e have settled which keys and
rows are shared. 1i is separate work on the surface contract. It could run alongside the key work
or before it. It is listed last because it is the largest, it touches saving (where a writer can
lose words), and ADR-0046's caution applies: until prose exists, add nothing to the contract
"for prose" beyond what opening, saving and counting need today.
