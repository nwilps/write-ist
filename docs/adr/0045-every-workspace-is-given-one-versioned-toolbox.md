# Every workspace is given one versioned toolbox

**A workspace reaches the application through one object, the toolbox, handed to it when it is
mounted. Every system the application already has — files, the writer's place, spellcheck, the
pills, hotkeys, settings, menus and dialogs — is a call on it, and a workspace imports nothing else
of the application's. The toolbox is a public contract with a version: a call may be added at any
time; a call is removed or renamed, or its promise changed, only by a dated amendment here.**

**Status: built, 2026-11-25 (Noah's request, after PR #164). Version 1; version 2 since
2026-12-01 (amended below: the earlier calls retired, and one rule for keys); version 3 since
2026-12-02 (global keys, one Undo, Ctrl+K everywhere, the File rows).** This is the seed of a
framework for workspaces made by someone other than the people who made Write-ist — a doorway, not
a plugin system. See *Not yet* below.

## Summary for agents

A reading aid added for implementing agents; the text below it is the record and wins.

- **Decides:** a workspace reaches the application through one object, the **toolbox**, handed to
  it in `mount(into, toolbox)`, and imports nothing else of the application's but the public module
  `app/src/toolbox/index.ts`. The toolbox is a public contract with a version.
- **Status:** built 2026-11-25. `TOOLBOX_VERSION` is **3** (2 since 2026-12-01, 3 since
  2026-12-02); *What it decides* still reads "1", as written then. Notes, Plan, the Editor and the
  template all use only the toolbox, and `test/app/toolbox.test.ts` holds them to it.
- **The groups of calls:** `files` (only the declared files; the safe save), `memory` (the
  writer's place, one store, `workspace-places.txt` in app data), `spelling`, `pills`, `hotkeys`,
  `menus`, `dialogs`, `settings` (declared switches, drawn by the application), `details`,
  `window`, and, added later, `names`, `jumpTo`, `keys`, `writeChosen`, `files.disk`.
- **The versioning rule:** adding is free; removing or renaming a call, or changing its promise,
  raises `TOOLBOX_VERSION` and is a dated amendment here. `docs/WORKSPACES.md` and
  `app/src/workspaces/_template/` move with it.
- **The rule for keys (version 2 and 3):** every key a workspace has is declared
  (`declareHotkeys`) and is the writer's to rebind; no "locked" flag. Fixed, never rebindable: the
  application's own keys (Escape, Ctrl+S, the tabs' Alt keys, Alt+Left/Right, F11) and the typing and
  text-editing keys. Ctrl+K, Ctrl+Z and Ctrl+Y are **global** (Hotkeys, one Undo, one Redo),
  rebindable once for every workspace. The registry answers the window's keys once
  (`answerWindowKey`). `hotkeys.add` and the earlier calls are **retired**.
- **App-only:** the safe save and its moments, the application's keys, and Settings itself.
- **Not built (*Not yet*):** runtime loading, a permission sandbox, install and signing. Short of
  the rule: Ctrl+K on Home lists only Everywhere's keys; the safe save, the ledger and opening a
  project still read Fountain directly (survey 1i).
- **Where to look:** *What it decides* (each call); *The versioning rule*; *Not yet*; then the dated
  amendments at the end, in order: 2026-11-30 (one place store), 2026-12-01 (the Editor on the
  toolbox), 2026-12-01 (version 2, *One rule for keys*), 2026-12-02 (version 3), 2026-12-02 (leaving
  while on screen; one focus rule), 2026-12-03 (the draft pill; Ctrl+A), 2026-12-04 (the draft pill
  above the name), 2026-12-05 (F11 joins the fixed set).

## The forcing reason

Noah wants future workspaces — eventually other people's — to use what the application already
does, wholesale: its spellcheck, its file handling, its pills, its hotkeys, where its settings go,
its menus and its dialogs. Getting a workspace in should be as near to a simple tool call as it
can be.

ADR-0005 made the first half of that true: the shell hosts whatever is in the registry and knows
nothing of it. PR #164 then put Notes and Plan through that doorway, and a review of it found that
the doorway only ran one way. The shell knew nothing of the workspaces, but the workspaces reached
past it into the application:

- the Hotkeys list named Editor, Notes and Plan by hand (`[["Editor", "1"], ["Notes", "2"],
  ["Plan", "3"]]` in the Editor's command table), so a fourth workspace meant editing it;
- deleting a note was a filesystem call, a Tauri command and a Rust check all written for notes
  alone (`removeNote`, `remove_note`, `remove_note_within`, which allowed only a `.md` file in a
  folder named `notes`), so the next workspace that deletes anything would need a fourth;
- the registry handed Notes the dictionary (`notesManifest({ spellEngine })`), so the list of
  workspaces was also wiring;
- Notes' delete confirm was a Notes-named function in the application's dialog file
  (`showDeleteNote`), and Notes and Plan imported the menu, the dialog, the key helpers and the
  disk from wherever they lived;
- the tests asserted the registry was exactly Editor, Notes and Plan.

Each is small. Together they are the v1 failure ADR-0005 was written against, in the other
direction: every workspace becoming a little surgery in the application. And none of it was
written down anywhere a newcomer would find it.

## What it decides

- **One object, one version.** `mount(into, toolbox)`. The toolbox (`Toolbox`,
  `app/src/shell/workspace.ts`) carries `version` (`TOOLBOX_VERSION`, 1) and `workspace` (its own
  id and name), and the calls below. The shell builds one per workspace
  (`app/src/shell/toolbox.ts`), scoped to it.

- **The calls, grouped by what they are for.** Each wraps a system that already existed; none is
  new machinery.
  - `files` — the files and folders the manifest declares, and nothing else
    (`src/project/workspace-files.ts`): `read`, `open` (the safe save — temp, flush, rename —
    autosave at ADR-0028's moments, outside changes handled quietly per ADR-0031, and the save
    pill), `list`, `makeFolder`, `create` (only where nothing is), `move` (never over another
    file), `remove` (one file in a declared folder, for good). Paths are inside the project; a path
    not declared is refused before the disk is asked. A file that will not read is never written
    over (ADR-0008).
  - `memory` — `recall`, `remember`, `forget`: the writer's place (caret, scroll, tabs), kept in
    `workspace-places.txt` in app data under the project's id and the workspace's, never in the
    project (ADR-0009, ADR-0012). *(Amended 2026-11-30, below: `openedAt`, `moved`, `keep` and
    `stop` added, and it is the one place store, the Editor's caret included.)*
  - `spelling` — the Editor's dictionary (ADR-0032): `check`, `misspelled`, `suggest`, `addWord`,
    and `available`. A word added anywhere is added everywhere.
  - `pills` — `setStatus`, `setGoal`, `whenGoalsAsked`, `setSaved`, `setSpellcheck`, and
    `setBesideBar` (added 2026-11-29): a pill of the workspace's own just right of the workspace
    bar, which the shell places and shows only while that workspace is on screen.
  - `hotkeys` — `add({ id, label, chord, act })`: listed in View ▸ Hotkeys and Settings ▸ Hotkeys
    under the workspace's name, answered while it is on screen and no dialog is open. A key someone
    already has — a tab's Alt key, Escape, the Editor's commands, the menus' access keys, another
    workspace's — or a bare letter, or Ctrl+Alt with a character, is refused **quietly**: `add`
    answers `undefined`. No toast, no message (`app/src/shell/hotkeys.ts`).
  - `menus` — `open` (Write-ist's own menu, ADR-0034), `claim` and `release` (for a picker of the
    workspace's own, so one menu is open at a time).
  - `dialogs` — `confirm({ label, question, lines, confirm, alarm, act, failed, closed })`: the
    application's confirm in the workspace's own words, the alarm colour and Cancel-first focus of
    Exile when `alarm` is set. Never the system's `confirm()` or `alert()`.
  - `settings` — `read(id)`, `whenChanged`, `open`: the workspace's own settings (below).
  - `details` — `read`, `edit`, `whenAsked`, `whenChanged`: the open project's details.
  - `window` — `whenSwitchedAway`, `whenSwitchedBack`.
  - And, as before: `project`, `report`, `leave`, `ledger`, `chooseCopyLocation`,
    `choosePdfLocation`.

- **The calls the context had before are kept, as version 1** (`EarlierCalls`): `filesystem`,
  `places`, `workspacePlaces`, and the flat `setStatus`, `setSaved`, `whenDetailsAsked` and the
  rest. The Editor still uses them — its manuscript needs the whole disk — and moving it is not this
  change's. **A new workspace uses the groups, never these**; `test/app/toolbox.test.ts` holds Notes,
  Plan, the template and the test-only workspace to that. Retiring them, once the Editor has moved,
  is an amendment here.

- **A workspace's settings are declared, not drawn.** The manifest's `settings` lists switches
  (`WorkspaceSetting`: `id`, `label`, `place`, `default`; `src/settings/workspace-settings.ts`).
  The application draws them in its own places, in its own manner, under the workspace's name, and
  keeps them in the files that already keep settings — no new store:
  - `place: "app"` — Settings ▸ General; `settings.json`, `workspaceSettings`.
  - `place: "project"` — Edit Project Details, kept in the project's `details.md` as a line
    `Setting <workspace>.<id>: yes` (ADR-0025, amended); and Settings ▸ New Project Defaults, per
    project type, which New Project writes into the new `details.md`.
  A value never set is the default; values are put right quietly; a value for a workspace this
  version does not offer is kept. Switches only, today; another kind is an addition. Neither Notes
  nor Plan has a setting yet, so no screen changed — the hook is there, and the test-only workspace
  uses all three places.

- **The registry is a plain list of manifests.** Nothing is handed to a workspace through it.

- **The Hotkeys lists read the registry.** A workspace tab's row (`Notes [Alt + 2]`) comes from its
  manifest's `name` and `key`, placed where the hand-written rows were; a workspace not in the list
  has no row. Alt+Left and Alt+Right stay in the command table: they belong to no workspace.

- **Deleting is generic, and as narrow as it was** (ADR-0044, amended). `Filesystem.removeWorkspaceFile(path,
  folder)` and the Tauri command `remove_workspace_file` replace `removeNote` and `remove_note`.
  `folders::remove_file_within` takes the folder's name from the workspace's declaration rather
  than the word `notes`, and checks everything the old one did: inside the projects folder, inside
  a real project (a real `project.md`), directly inside a real folder (not a link) of exactly that
  name, only a real file (not a link, not a folder, not hidden), a plain absolute path with no `..`,
  nothing replaced. The toolbox only asks it for a file directly inside a folder the manifest
  declares. What changed is that the Rust no longer insists on `.md`: a workspace's files are its
  own business, and the folder is the boundary.

- **Shared pieces are the toolbox's.** The confirm (`app/src/screens/confirm-dialog.ts`, which
  Delete Project and Exile are now built on too), the menu, and the small helpers a surface is drawn
  with (`element`, `chordHint`, `chordMatches`, `isCapturedKey`, `message`) are imported from the
  toolbox's public module, `app/src/toolbox/index.ts`.

- **Notes and Plan use only the toolbox.** Their behaviour is unchanged. Notes declares the old
  single `notes.md` among its files, beside `notes/`, because bringing it into the folder once is a
  move of its own file; nothing else reads `files` for anything but scoping and leaving a
  workspace's work alone when it is turned off.

## The versioning rule

The toolbox is a public contract, and is treated as one:

1. **Adding is free.** A new call, a new group, a new optional field in what a call takes, a new
   kind of setting: no version change, no amendment needed (say so in the pull request).
2. **Removing or renaming a call, or changing what one promises** (what it answers, when it
   rejects, what it may touch) raises `TOOLBOX_VERSION` and is a **dated amendment to this ADR**
   saying what changed and why. Nothing is removed casually: a workspace someone else wrote will
   be relying on it.
3. **The guide and the template move with it.** `docs/WORKSPACES.md` lists every call with an
   example; `app/src/workspaces/_template/` uses them. A call that is not in the guide is not part
   of the contract.

## Not yet

This is a doorway in code. A workspace is still a folder in this repository, added to a list in
code and built with the application. Still to come, each its own decision:

- **Runtime loading.** Reading workspaces from somewhere other than the source — a folder in app
  data, a package — at launch.
- **A permission sandbox.** Today scoping is by the toolbox's calls; a workspace written in this
  repository could still import past them, and only a test stops it. A workspace from elsewhere
  must not be able to: it would run where it can reach nothing but its toolbox, and declare what it
  needs (`files` is the first such declaration).
- **Install and signing.** How a writer adds one, how they know who made it, and how one is taken
  out cleanly.

None of these changes a call. A workspace written against version 1 should run in each.

## Consequences

- Adding a workspace is a folder (copied from `_template/`) and one line in the registry. The
  shell, the Hotkeys lists, Settings, Edit Project Details and New Project Defaults follow.
- The Editor is the one workspace still on the earlier calls. Moving it is the obvious next step
  and needs nothing new in the toolbox except, perhaps, a scoped way to the manuscript.
- A workspace can no longer reach the manuscript, the marker or another workspace's files through
  `files`, and a test fails if Notes, Plan or the template reach past the toolbox at all.
- `test/app/toolbox.test.ts` is the proof: Notes and Plan unplugged, the application still works;
  a test-only workspace plugged in, every call works end to end.

## Amended 2026-11-30: one place store, owned by the toolbox (Noah, YUG-11)

Until now the writer's place was kept twice. The Editor's caret in each draft went to `places.txt`
(`src/project/places.ts`); Notes' and Plan's places went to `workspace-places.txt`
(`src/project/workspace-places.ts`), a copy of the first made on 22 November. Each of the three
workspaces also carried its own copy of the same job: wait five seconds after the writer stops,
compare the place with the last one written, and write only if it moved. The architecture review
of 30 November (candidate 4) named this the next step for the toolbox.

What changes:

- **One store.** `workspace-places.txt` is the only file places are written to, for every
  workspace. The Editor's caret is the Editor's place, kept under its manifest id, **one item for
  each draft's file** — `"manuscript.fountain"`, `"manuscript 2a.fountain"`, `"drafts/1.fountain"` —
  so each draft keeps its own place, as ADR-0002 (amended 2026-11-29) decided. Still app data,
  never the bundle (ADR-0009, ADR-0012); still never written over when it will not read
  (ADR-0008 rule 3).
- **The older file is read, never written.** While `workspace-places.txt` holds no line of the
  Editor's, `places.txt` is read as the Editor's places (its trunk line as `"manuscript.fountain"`),
  so no writer loses their place; the first place kept afterwards carries them all across. It is
  never written and never removed. One consequence of a single file: if it will not read, every
  workspace opens at the top, the Editor included, where before only one of the two would have.
- **The waiting and the comparing are the toolbox's.** `memory` gains four calls — added, so no
  version change (the versioning rule, 1):
  - `openedAt(place, item?)` — where the workspace or an item opened; until the writer moves from
    it, nothing is written, so a draft only looked at is given no place of its own.
  - `moved(where, item?)` — the writer moved; once they rest five seconds, `where()` is kept. A
    later move replaces the one waiting; a rename (`forget(item, movedTo)`) carries it to the new
    name.
  - `keep(place, item?)` — keep now (switching away, closing an item, leaving), only if it moved;
    drops the rest waiting for the same item; never rejects.
  - `stop()` — drop a rest still waiting; the workspace is coming down. Taking the toolbox away
    does it too.
  Notes, Plan and the Editor use them, and none keeps a timer of its own any more.
- **The surface supplies the format details.** The toolbox does not know what a caret in a
  screenplay is. The Editor works out its place (`caretPlaceOf`) and reads one back
  (`caretPlaceFrom`, `src/screenplay/caret-place.ts`), and says which draft's file is the item.
- **`places` stays, as version 1.** It is one of the earlier calls, and removing it would raise the
  version. It is now a view onto the same store under the Editor's id (`editorPlacesIn`,
  `src/project/places.ts`), so anything that called it reads and writes the same places. Nothing
  in Write-ist calls it. It retires with the other earlier calls, in one amendment and one version
  change, once the Editor no longer needs `filesystem`.

`TOOLBOX_VERSION` stays 1: no call was removed or renamed, and no call's promise changed.
`test/app/toolbox.test.ts` holds the Editor to `memory` and to no timer of its own, and drives the
four calls end to end.

## Amended 2026-12-01: the Editor on the toolbox, and what it added (Noah, YUG-13)

ADR-0046's PR 2 moved the Editor wholly onto the toolbox: it uses the grouped calls and imports
nothing of the application's but `app/src/toolbox/index.ts`, and `test/app/toolbox.test.ts` now
holds its folder to that, as it holds Notes, Plan and the template. Moving it needed these
**additions**, each free under the versioning rule (1):

- **`names`** — the name lists, as the toolbox's named things (`src/names/named-things.ts`):
  `open(kinds)` for the names file, its headings declared by the caller; `share` and `lists`, so
  any workspace reads the project's lists. The kinds are declared by whoever fills them; the
  Editor declares character and location. `names.txt` keeps its place and its bytes.
- **`jumpTo`** — the ranges a writer jumps between (the screenplay's scenes), in order, each one's
  text and where it starts: `fill` by whoever has them, `list` for anyone.
- **Rebindable keys** — a manifest may declare `hotkeys`, a `WorkspaceKeyTable`: keys the
  workspace answers itself and the writer may rebind in Settings ▸ Hotkeys, kept under its ids in
  `settings.json` and refused to every other workspace's `hotkeys.add`. ADR-0046 expected an
  option on `hotkeys.add`; it is declared instead because Settings lists the Editor's commands
  from Home, before any project is open and before any toolbox exists, as it always has.
- **`writeChosen(path, bytes)`** — write once to a place `chooseCopyLocation` or
  `choosePdfLocation` has just answered through the same toolbox; any other path is refused. Export
  As and Save a Copy write through it.
- **`files.disk(here?)`** — the `Filesystem` port held to the declared files, for code written
  against the port (the Editor's manuscript session, drafts and goals); and a declared name may
  hold a `*` (`manuscript *.fountain`, the Editor's open drafts).
- **`menus.drop`** (a menu under a button, as the Editor's File, Edit and View rows) and
  **`spelling.removeWord`** (an undone Add to Dictionary).
- **In the public module**: the pieces every dialog is built from (`dialogAction`, `dialogKeys`,
  `dialogSelect`, `dialogToggle`, `field`, `chevron`, `trouble`, `confirmDialog`, the Settings
  cells), `dropMenu`, `scrollWindow`, the application's list of keys (read only), and
  `wholeToolbox` — a context made of the earlier calls alone, read as a whole toolbox, which the
  Editor reads its toolbox through until the earlier calls retire.

**The earlier calls are not retired here.** `filesystem`, `places`, `workspacePlaces` and the flat
calls are still part of version 1, and nothing in Write-ist uses them. Retiring them is the next
amendment, and version 2 (ADR-0046). `TOOLBOX_VERSION` stays 1: nothing was removed or renamed,
and no call's promise changed.

## Amended 2026-12-01: version 2 — the earlier calls retire, and one rule for keys (Noah, YUG-14)

ADR-0046 (decision 3) had the earlier calls retire straight after its PR 2, which moved the Editor
onto the toolbox. That is done here, and `TOOLBOX_VERSION` is **2**. Because a version change is
the moment the contract is written down again, the rule for keys is written down with it.

### What went, and why

- **The earlier calls** (`EarlierCalls`): `filesystem`, `places`, `workspacePlaces`, and the flat
  `setStatus`, `setGoal`, `setSaved`, `setSpellcheck`, `whenSwitchedAway`, `whenSwitchedBack`,
  `whenGoalsAsked`, `whenDetailsAsked`, `whenDetailsChanged`, `editProjectDetails` and
  `openSettings`. Nothing in Write-ist used them since PR #172. Each flat one had a grouped call
  doing the same; `filesystem` and `workspacePlaces` reached the whole disk and every workspace's
  places, which is exactly what `files` and `memory` exist to stop. A workspace written later could
  only have used them to reach past its scope. The shell still hands the toolbox those systems
  (`ShellCalls`, `app/src/shell/toolbox.ts`), but they are no longer on the toolbox, so no
  workspace can see them.
- **`places`'s module** (`src/project/places.ts`, the view onto the one store under the Editor's
  id): it existed only for the call. The older `places.txt` is still read, never written, as the
  2026-11-30 amendment says.
- **`WorkspaceContext`**, the toolbox's name before it was one, and **`wholeToolbox`**, which read
  a context made of the earlier calls alone as a whole toolbox for the tests that mount the Editor
  on its own. Those tests now build a real toolbox (`test/support/toolbox.ts`).
- **`hotkeys.add`** (and `WorkspaceHotkey`): a key added while a workspace was up, listed but
  locked. Under the rule below every key a workspace has is declared and rebindable, so there is
  nothing left for it to do; its one user, the Editor's Ctrl+M, is now a row in the command table.

### One rule for keys

**Every key a workspace has is declared, and every declared key is the writer's to rebind** (Noah,
2026-12-01). There is no per-command "rebindable" or "locked" option for whoever builds a
workspace: no `fixed` on `declareHotkeys`, none on the Editor's command table. A manifest's
`hotkeys` (added 2026-12-01 for the Editor's command table) is how every workspace declares its
keys: `declareHotkeys(workspace, keys)`, in the public module, makes the table from a list of names
and keys. Notes declares Spellcheck and Right-Click Menu; Plan declares Undo, Redo, Right-Click
Menu, Open Card, Rename Card and Delete Card. They are listed in Settings ▸ Hotkeys from Home too,
rebindable there, and kept in `settings.json` under `<workspace>-<key>` as the Editor's are.

**The only keys no writer may change are the application's small fixed set:**

- **the application's own keys**, the same everywhere: Escape (Home), Ctrl+S (Save), the tabs'
  Alt keys, Alt+Left and Alt+Right, and F11 (Full Screen; amended 2026-12-05, below); and
- **the Editor's typing keys** (`TYPING_KEYS`, `app/src/workspaces/editor/commands.ts`): Enter and
  Ctrl+Enter (New Element), Tab (and Shift+Tab), Backspace and Delete (and with Ctrl), Bold, Italic,
  Underline, Cut, Copy, Paste, Select All, the Menu key and Shift+F10, and the menus' Alt+F, Alt+E
  and Alt+V.

A command is fixed **by its key belonging to that set**, never by a flag: Save Project (Ctrl+S),
Home (Escape) and the clipboard's four. Keys that were locked only because a workspace said so are
the writer's now: Plan's Undo and Redo, and the Editor's Undo and Redo, which the Editor now answers
itself before the screenplay surface's keymap would (both run the session's undo; Ctrl+Shift+Z still
redoes). Save is not a workspace's to declare: a declared key on an application key is refused when
the table is made, and Notes and Plan answer Ctrl+S with the application's `SAVE_KEY`. The clipboard
stays fixed because it is the webview's own: Ctrl+V reads the clipboard through the native paste,
which a key re-routed to the menu's path could be refused.

**Nothing is hidden.** Settings ▸ Hotkeys lists **every** key: the application's own first, then
each workspace's declared keys, then the Editor's typing keys. The fixed ones are drawn greyed —
their names and chips in `--colour-muted`, a thin `--colour-border` edge — with a small Lucide
`Lock` icon (`--colour-faint`, `--size-icon-large`, in a `--size-chip` square) where the + would be,
and nothing in the row can be pressed. Every value is a design token (ADR-0030, ADR-0035). No
toasts, no native dialogs, no `title` tooltip.

**`toolbox.hotkeys.add` is retired** with the earlier calls. Its one user was the Editor's Add
Comment (Ctrl+M), which is now a row in the Editor's command table: declared, answered by the Editor
wherever focus is and not under a dialog, and rebindable. A Ctrl+M rebound from Home is now known to
Settings, so the gap where another Editor command could take Ctrl+M unseen is closed. Nothing else
needed `add`: a key "for a while" is a declared key a workspace answers only while it needs it.
`WorkspaceHotkey`, `addedGroups` and `keysOf` go with it, and View ▸ Hotkeys lists Add Comment under
Writing.

**Who owns what:**

- **The application owns the one registry of keys** (`app/src/shell/hotkeys.ts`): the fixed set,
  the clash checks, rebinding, keeping the writer's keys, and the list Settings ▸ Hotkeys shows.
- **The application, the Editor and each workspace only declare commands**: a name, its own keys,
  and whose they are (`scope`, the workspace's id; none for the application's).
- **Surfaces will declare theirs through the surface contract** (ADR-0046, PR 3). Not built: today
  the screenplay's keys are rows in the Editor's command table and its typing keys. *(Built the same
  day: a surface's keys are a level of their own in the registry — `declareSurfaceHotkeys`, the
  manifest's `surfaceHotkeys`, listed in Settings ▸ Hotkeys under the surface's name. Both are
  additions, so `TOOLBOX_VERSION` stays 2. ADR-0046, amended 2026-12-01.)*

**Who wins:**

- **The application's keys are never shadowed.** No workspace may declare one, and Settings gives
  none to any other command. Ctrl+S joins this list here; until now only each workspace's own
  table locked it.
- **A workspace's key wins only while that workspace is on screen.** So a key clashes only with an
  application key or another key of the same workspace; the Editor's Spellcheck and Notes' are
  both Ctrl+;.
- **Clashes are said quietly**: in Settings, a line under the command saying whose the key is. No
  toast, no system dialog.
- **A small core is the application's alone**: the safe save and its moments (`files`), the
  application's keys above, and Settings itself. No workspace or surface overrides them.

**Where the code is short of the rule, said plainly:**

- **Dispatch.** A declared key is answered by its workspace, which asks the registry `matches`.
  Moving dispatch into the registry would change when and where each key is heard (Notes answers in
  its editing view, Plan on its grid), so it is left for when a reason comes.
- **View ▸ Hotkeys (Ctrl+K)** is the Editor's glance at its own keys: it does not list Notes' or
  Plan's, which are listed in Settings.
- **Notes' own text keys** (its editing view's undo and clipboard) are its editing view's, like the
  Editor's typing keys, but are not yet rows in Settings: the fixed set names only the Editor's.

`docs/WORKSPACES.md` and `app/src/workspaces/_template/` move with this (rule 3): the guide lists
`declareHotkeys`, the rule above, and the retired calls (`hotkeys.add` among them) as history; the
template declares its key. `test/app/toolbox.test.ts` checks the version is 2 and that no toolbox
carries a retired call; `test/app/hotkey-tables.test.ts` and `test/app/settings-dialog.test.ts` hold
the rule — every key listed, the fixed set locked with its lock, every declared key rebindable — and
`test/app/editor-declared-keys.test.ts` checks Ctrl+M through the mounted Editor.

## Amended 2026-12-02: version 3 — global keys, one Undo, Ctrl+K everywhere, the File rows (Noah, YUG-16)

The toolbox survey (`docs/TOOLBOX-SURVEY.md`) sorted what was still outside the toolbox. Its steps
1a–1h are built here, in one pull request. Most are additions; one changes what a call refuses, so
**`TOOLBOX_VERSION` is 3.**

### What changes a promise (the version)

**Ctrl+K, Ctrl+Z and Ctrl+Y are the application's global keys** — Hotkeys, Undo and Redo
(`GLOBAL_KEYS`, `app/src/shell/hotkeys.ts`). `declareHotkeys` and `declareSurfaceHotkeys` refuse
them when a table is made, as they refuse Escape and Ctrl+S. Until now a workspace could declare
Ctrl+K (the Editor's alone) or Ctrl+Z (Plan's own Undo). That is a changed promise under the
versioning rule, so the version is raised.

**A global key is the writer's to rebind once, for every workspace**, under Everywhere in Settings ▸
Hotkeys, and no workspace or surface may shadow it: a writer's key for a workspace's command that
a global key now has is quietly left out (the command keeps its other keys, or its own), and
Settings refuses a new one in its usual line ("Ctrl + K is already used by Hotkeys.").

### Noah's decisions

- **One Undo and one Redo** (survey 1e). One key each, set once, for every workspace. What one step
  is stays each workspace's own history — the paper's, a note's, the grid's. Each answers them by
  asking `undoOrRedo`, which keeps the Shift rule (Ctrl+Shift+Z redoes) in one place. Kept under
  the ids the Editor's always were (`undo`, `redo`); a writer's key for Plan's old Undo or Redo is
  carried over unless they had one for the Editor's, which wins (`settings.ts`, `MOVED_KEY_IDS`).
  Notes' Undo and Redo, a fixed keymap until now, are rebindable with them.
- **Ctrl+K everywhere, and contextual** (survey 1f). The application answers it wherever focus is,
  in every workspace and on Home. View ▸ Hotkeys is the application's now
  (`app/src/screens/hotkeys-dialog.ts`) and reads the one registry (`glanceAt`): the keys of the
  workspace on screen, its surfaces', and Everywhere's, titled for the workspace ("Hotkeys: Plan"),
  with "All Hotkeys in Settings" opening Settings ▸ Hotkeys. No list is kept by hand.
- **Spellcheck stays on Ctrl+;**, in the Editor and in Notes. Notes' Spellcheck was never on Ctrl+K
  by default; a Ctrl+K seen there was a writer's (or a test's) rebind, which is now quietly left out.
- **The application's File rows in every workspace** (survey 1g). Save Project, Open Project, Edit
  Project Details…, Settings… and Home are one list (`FILE_ROWS`); the Editor writes them as rows of
  its table, and `toolbox.menus.fileMenu` hands any other workspace a "File [Alt + F]" menu of them,
  which Notes and Plan place beside the workspace bar. Settings is reachable without going Home.

### Additions (no version change on their own)

- **The spelling group and the clipboard's items** (1c, 1d): `spellingItems`, `spellcheckItem`,
  `SPELLCHECK_KEY`, `clipboardItems`, `TEXT_EDITING_KEYS` and `undoItems`, in the public module.
- **`declareHotkeys(…, { textEditing: true })`** (1d): a workspace with a writing area has the
  text-editing keys (Cut, Copy, Paste, Select All) listed under it, greyed and locked, and none of
  its commands may be given one. Notes says so. This closes the 2026-12-01 gap "Notes' own text
  keys are not yet rows in Settings".
- **`toolbox.keys`**: `showHotkeys()` (1f) and `answer(act)` (1h). **`toolbox.menus.fileMenu`** (1g).
  **`SettingsRequest.opensAt`** (`"Hotkeys"`). **`WorkspaceKeyTable.glance`**, a drawing View ▸
  Hotkeys shows after a table's rows (the screenplay's Tab order).
- **Headings for every key** in Settings ▸ Hotkeys: Everywhere (the application's own keys, locked,
  and the global keys), then each workspace's, then each surface's. Rows are named plainly under
  their heading ("Spellcheck", not "Spellcheck (Notes)"); a clash with another heading's key names
  it ("already used by Spellcheck (Editor)").

### Dispatch, done (1h)

The 2026-12-01 amendment left dispatch "for when a reason comes". 1a–1g gave the reason: each
workspace still listened to the window and made the same checks. **The registry now answers the
window's keys once** (`answerWindowKey`, through the shell): not under a dialog, not for a key
Settings is recording, not for an application key, and only for the workspace on screen. A
workspace hands it an answer with `toolbox.keys.answer`; a press it used is kept from the rest of the window. The
Editor's window keys and Plan's keys go through it, and no workspace listens to the window itself
(a test holds that). Keys only a focused writing area hears — a note's, the paper's own — are still
answered there, which is where they belong. The many `dialog[open]` checks before an action opens
a dialog of its own (Search, Goals, the delete confirm) are each about that action, not about
hearing a key, and stay.

### Where the code is short of the rule, said plainly

- **On Home, Ctrl+K** lists only Everywhere's keys; Home's letters are drawn on Home itself.
- **The safe save, the ledger and opening a project** still read Fountain directly: survey steps
  9–10 (1i), a separate pull request.

`docs/WORKSPACES.md`, the template and `docs/TOOLBOX-SURVEY.md` move with this.
`test/app/toolbox-survey.test.ts` holds each step; `test/app/toolbox.test.ts` checks the version is 3.

## Amended 2026-12-02: a workspace is told it is leaving while it is still on screen

The shell hid a workspace's host and then called its `hide`. WebKit lays nothing out inside a
hidden element, so a scroll read in `hide` was 0: Notes kept 0 as the note's scroll, and reopening
a project — or only switching back to Notes — brought the caret back and not the scroll. `hide` is
now called first, with the workspace still laid out, and the host hidden after. A workspace should
still keep the scroll it tracks rather than trust a read made while hidden (Notes and the Editor
both do). `toolbox.spelling.whenChanged` is added (no version change): the dictionary says when a
word is added or taken out anywhere, so a pass that keeps verdicts can ask again.

**And it keeps its layout while it is out of sight** (same day). The shell hid a workspace with
`display: none`, which throws away the layout of everything in it; coming back to the Editor on a
long manuscript laid out every line and every seam again, at once — 96 ms to the first frame in
Chrome on an invented 1,700-element script, 406 ms at a quarter of the speed. A hidden workspace now
takes no room, is not drawn, reached or restyled (`content-visibility: hidden`, height 0), and keeps
its layout: 30 ms and 75 ms. The `hidden` attribute still says which workspaces are out of sight.
A workspace going out of sight lets go of the window's selection if it holds it: left in the hidden
Editor, it made the browser lay the whole hidden script out again when Notes took focus, and
switching *to* Notes went from 95 to 120 ms at a quarter of the speed. Let go, it is 35 ms. The
caret is the workspace's own and comes back with its focus.

## Amended 2026-12-02: one focus rule, and a press outside is Cancel (keyboard and dialog feel)

**One rule for where the keys go** (`app/src/screens/dialog-focus.ts`), applied by `dialogKeys`, so
every dialog built from the toolbox's pieces has it without asking:

- **The keys go back where they were** when a dialog, Search, a drop menu or View ▸ Hotkeys closes —
  however it closed: its own button, Escape, or a press outside. The paper's caret if the writer was
  writing; otherwise the control that opened it. A dialog that sends the keys somewhere on purpose
  (the paper of a draft just moved to) is left alone, and a place that has gone is not focused.
- **Tab stays inside** a dialog, and Shift+Tab wraps round, as `dialogKeys` already did; Search,
  which is not a `<dialog>`, now keeps Tab too.
- **A press on the backdrop is Cancel**, through the same `cancel` Escape fires: a dialog that
  refuses Escape (busy with the disk) refuses this too. A drag that starts in the panel and ends
  outside it is not a press. **Once the writer has typed into a field, a press outside does
  nothing**, so typed words are never thrown away by a stray click; Escape and Cancel still work.
  `dialogKeys(…, { outside: "stay" })` is for a dialog a press outside must never close (none uses
  it yet).
- **A workspace switch leaves the keys with the workspace arriving.** The shell takes them from the
  workspace leaving, so the arriving one's `show` (paper, note, board) takes them with no click;
  Home's lit row has them on arrival.

**Added to the public module:** `dialogFocus`, `overlayFocus`, `cancelDialog` and the type
`OutsidePress`. Additions only: **`TOOLBOX_VERSION` stays 3.**

**And two rows in the Editor's command table:** **Scroll Down** (Ctrl+Down) and **Scroll Up**
(Ctrl+Up) move the paper one line, and bring the caret onto the nearest line in sight when it would
otherwise be left under a fade. Only the caret moves; the words do not. They are ordinary rows, so
they are listed in Settings ▸ Hotkeys and View ▸ Hotkeys and can be given other keys.
Ctrl+Shift+Up and Ctrl+Shift+Down stay the webview's selection keys (`Command.notWithShift`).

**Replaced, 2026-12-05 (polish pass 2, YUG-22):** Scroll Down and Scroll Up are gone. In their
place, **Down Five Lines** (Ctrl+Down) and **Up Five Lines** (Ctrl+Up) move the caret five lines,
exactly where five presses of Down or Up would put it — a wrapped line counts as a line, and the
paper follows the caret as it does for Down (`app/src/screens/caret-lines.ts`). Notes has them
too, for a note's text. Both are declared keys, rebindable, under new ids (`five-lines-down`,
`five-lines-up`), and with Shift they are still the webview's selection keys. The toolbox gains
`FIVE_LINES_DOWN`, `FIVE_LINES_UP` and the move itself (`moveViewCaretLines`, `moveCaretLines`,
`webviewCaret`, `CARET_LINES`): additions only, so **`TOOLBOX_VERSION` stays 3.**

## Amended 2026-12-03: the draft pill (pre-MVP polish)

Additions only, so `TOOLBOX_VERSION` stays 3:

- `pills.setDraft(pill | undefined)` and `pills.whenDraftAsked(act)`: the draft pill at the foot,
  between the project's name and the Goal pill (ADR-0002, amended 2026-12-03). The shell draws it —
  a lock or a question mark, and the text the workspace gives (the bare name, `1.1`) — and hides it
  while the workspace says none. The `label` is its screen reader's words and its tooltip.
- `pills.setStatus(text, aside?)`: the optional `aside` (`StatusAside`, `src/status-aside.ts`) says
  the line is not the usual one — a selection's words in the total's place (ADR-0046, amended
  2026-12-03) — with what it is (`label`, the pill's screen-reader words and tooltip) and the usual
  line (`holds`), whose width the pill keeps so nothing beside it moves. A call without it is the
  same call as before.
- **The File rows, tidied** (Noah: *"reorder, rename, and prettify some"*): Save Project; Edit
  Project Details…; Settings… (still a group of its own); then the two ways out together, **Open
  Project…** and **Go Home** — renamed so every row starts with a verb but Settings…, and an
  ellipsis marks each row that asks for more before it acts. The ids are unchanged, so a writer's
  keys for them are kept; no command was removed. The Editor's own File, Edit and View items were
  tidied the same way (`commands.ts`): *Show Draft Tree…*, *Edit Character List…*, *Edit Location
  List…*, *View Title Page…*, *Show Hotkeys…*; Edit holds the script's things together, then Goals;
  View puts the zoom first. Labels only — `TOOLBOX_VERSION` stays 3.

## Amended 2026-12-03: Ctrl+A off a field selects the workspace's words, never the window (pre-MVP polish)

Noah, after trying #180: with the keys off the paper — after a click on empty chrome, say — Ctrl+A
selected everything in the window, the bar, the pills and the menus' words, on a locked draft as on
an open one. Select All stays where it was, **one of the application's fixed keys**
(`TEXT_EDITING_KEYS`): the webview's own, listed greyed and locked, never the writer's to rebind,
so no table declares it and the one-registry rule is unchanged. What changed is what the window
does with it when nothing that takes text has the keys (`app/src/shell/select-all.ts`, heard once
for the whole window, on the way down):

- **A field, a box or anything editable keeps the webview's own Ctrl+A** — the paper, a note, the
  title field, the search boxes, Settings' fields, every dialog's fields. So does a key Settings is
  recording, and a word being composed (an IME).
- **Anywhere else the window's select-all is refused**, and the workspace on screen is asked to
  select its own words, through an optional `MountedWorkspace.selectAll()` (an addition, so
  `TOOLBOX_VERSION` stays 3): the Editor selects the manuscript on the paper, a locked draft's
  included (a selection writes nothing), and Notes the open note. Each puts the keys on those words,
  as Ctrl+A there would have left them, and the counts pill says the selection's words.
- **Plan, Home, and a dialog whose keys are not in a field do nothing**, quietly: Plan has no words
  to select, Home and the dialogs are not writing.

A held Ctrl+A selects once. `test/app/select-all.test.ts` holds all of it.

## Amended 2026-12-04: the draft pill is drawn a row above the name

Where the shell draws the draft pill changed, not the calls: it is now directly above the project's
name, the Goal pill beside the name in the row below (ADR-0002, amended 2026-12-04). `setDraft` and
`whenDraftAsked` are as they were, so `TOOLBOX_VERSION` stays 3 and `SURFACE_VERSION` stays 1.

## Amended 2026-12-05: F11, Full Screen, joins the fixed set (the TV prototype)

The TV prototype (AlexmJoh's `tv-prototype` branch) adds **F11, Full Screen** to the application's
own keys: the window fills the screen and F11 gives it back, on every screen, so no workspace may
declare it and no writer may rebind it (`FULL_SCREEN_KEY`, `app/src/shell/hotkeys.ts`). View ▸
Hotkeys does not list it: its row would run the glance past the first window's 820px. No call
changed, so `TOOLBOX_VERSION` stays 3 and `SURFACE_VERSION` stays 1.
