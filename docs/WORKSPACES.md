# Making a workspace

A guide for anyone building a new workspace in Write-ist, including someone who does not write
code for a living. It starts in plain words, walks through making a small one, and keeps the
full reference underneath for when you need it.

The rules behind it are [ADR-0045](adr/0045-every-workspace-is-given-one-versioned-toolbox.md)
(the toolbox, and its amendments: one place store, 2026-11-30; the Editor on the toolbox, and then
version 2 and one rule for keys, 2026-12-01; then version 3, global keys, and its 2026-12-02 additions) and
[ADR-0005](adr/0005-surfaces-are-engines-formats-are-manifests.md) (surfaces, formats and
workspaces, and its 2026-12-01 amendment: surfaces built by hand are welcome). Where this guide and the code disagree, the code is right and this guide is a bug.

**Contents**

1. [What a workspace is](#1-what-a-workspace-is)
2. [A walkthrough: a toy workspace from the template](#2-a-walkthrough-a-toy-workspace-from-the-template)
3. [The toolbox, call by call](#3-the-toolbox-call-by-call)
4. [Where the line is](#4-where-the-line-is)
5. [Planned — not built yet](#5-planned--not-built-yet)

## Summary for agents

A reading aid added for implementing agents; the guide below it is the reference, and where the
guide and the code disagree, the code is right.

- **What it describes:** how a workspace (a full screen on the workspace bar: today the Editor,
  Notes and Plan) is built on the **toolbox**, its only door into the application
  (`app/src/toolbox/index.ts`). Rules: ADR-0045 (the toolbox) and ADR-0005 (surfaces, formats,
  workspaces). A surface is not a kind of workspace; it is what the Editor hosts (ADR-0046).
- **Status:** a guide to what is built. `TOOLBOX_VERSION` **is 3**. §5 is **planned, not built**:
  "Nothing here should be described anywhere as built."
- **Rules to honour:**
  - A workspace imports `app/src/toolbox/index.ts` and nothing else of the application's; it
    touches only the files its manifest declares (`test/app/toolbox.test.ts` holds it to that).
  - Adding a workspace changes one line outside its folder: `WORKSPACES` in
    `app/src/workspaces/registry.ts`. Start from `app/src/workspaces/_template/`.
  - Every key is declared in the manifest and is the writer's to rebind; Ctrl+K, Ctrl+Z and Ctrl+Y
    are global and no table may declare them.
  - Never: reach past the toolbox; keep work outside declared files or places outside
    `toolbox.memory` (never `localStorage`); write over a file it could not read; show its own
    toasts (trouble goes through `toolbox.report`); use the browser's menus, `confirm()`, `alert()`
    or `title` tooltips; use a colour, size or spacing that is not a token (ADR-0030).
  - Versioning: adding is free; removing, renaming or changing a promise raises the version and
    is a dated amendment to ADR-0045. A call not in this guide is not part of the contract.
- **Where to look:** §2 (*A walkthrough*, the Snacks toy, including which tests change when a
  fourth workspace is added); §3 (*The toolbox, call by call*: `files`, `memory`, `spelling`,
  `pills`, hotkeys, `menus`, `names`, `jumpTo`, `dialogs`, `settings`, `details`, `window`, and
  *Things a workspace never does*); §4 (*Where the line is*: the toolbox's jobs, what each surface
  supplies, the surface contract); §5 (*Planned — not built yet*: prose as a surface, writer-built
  surfaces, runtime loading, install and signing). Prose's design is in [`PROSE.md`](PROSE.md).

---

## 1. What a workspace is

A **workspace** is one of the full screens a writer switches between with the bar at the top of
the window. Today there are three:

- **The Editor** — where the screenplay is written, on the paper. It is always on.
- **Notes** — plain-text notes in tabs, one `.md` file each in the project's `notes/` folder.
- **Plan** — cards on a grid, kept in the project's `plan.md`.

Only one is on screen at a time. The others stay open out of sight, so when the writer comes
back their place, selection and undo history are where they left them.

### The big idea: the toolbox

Write-ist already does the hard, boring, easy-to-get-wrong parts: saving safely, noticing when
another program changed a file, remembering where the writer was, spellcheck, the small pills
along the bottom, keyboard shortcuts, settings, its own menus, and "are you sure?" dialogs.

A workspace does **not** build any of those again. When it opens, it is handed one object, the
**toolbox**, and each of those jobs is a call on it. Saving a file is `toolbox.files.open(…)`.
Remembering the scroll position is `toolbox.memory.keep(…)`. A confirm is
`toolbox.dialogs.confirm(…)`. The toolbox is the workspace's only door into the rest of the
application.

### What a workspace can do today

- Keep its work in **its own files** in the project folder — the ones it names in its manifest,
  and no others — with safe saves, autosave and the save pill done for it.
- Remember **where the writer was** (a scroll, a caret, which tabs were open), kept in the
  application's own data, never in the project.
- Use the **same spellcheck dictionary** as the Editor.
- Say what the **pills** at the bottom say (a count, a goal), and put a pill of its own beside the
  workspace bar.
- Declare **keyboard shortcuts**, which then appear in Settings ▸ Hotkeys under its name — from
  Home too — where the writer may rebind every one of them.
- Open Write-ist's **own menus** and **confirm dialogs**, in its own words, and place the
  application's **File menu** (Save Project, Edit Project Details…, Settings…, Open Project…, Go Home).
- Answer the writer's **one Undo and Redo** from its own history, and be listed in **View ▸ Hotkeys**
  (Ctrl+K) whenever it is on screen.
- Declare **settings switches**, which the application draws for it in Settings, Edit Project
  Details and New Project Defaults.
- Read and edit the **project's details** (name, type, target page count).
- Get a **tab, an Alt key, and an on/off switch** per project, without anyone touching those
  screens.

### What a workspace can't do today

- **Reach past the toolbox.** It imports `app/src/toolbox/index.ts` and nothing else of the
  application's. A test holds the Editor, Notes, Plan and the template to that.
- **Touch files it did not declare** — not the manuscript, not another workspace's files. The
  toolbox refuses before the disk is asked.
- **Be installed by a writer.** A workspace is a folder in this repository, added to a list in
  code and built with the application. There is no loading from elsewhere, no install button, no
  signing and no permission sandbox yet (see [Planned](#5-planned--not-built-yet)).
- **Be a new surface.** A workspace sits beside the Editor; it does not replace the screenplay
  engine the Editor runs on. A surface is not a kind of workspace: it is what the Editor hosts,
  through the surface contract (ADR-0046; see [The surface contract](#the-surface-contract--what-a-surface-tells-the-editor)).

---

## 2. A walkthrough: a toy workspace from the template

We'll make **Snacks**: a toy workspace that keeps a list of snacks in a file called `snacks.md`.
It is a toy — not a feature anyone has asked for — chosen because it needs nothing but the
template already does. It uses an invented project; nothing here needs a real screenplay or the
test corpus.

This walkthrough was tried for real before it was written down: with these steps the type check
passes and the toolbox tests pass.

### Step 1 — Copy the template

Copy the folder `app/src/workspaces/_template/` to `app/src/workspaces/snacks/`. Inside the
copy:

- rename `template.ts` to `snacks.ts`;
- delete the copied `README.md` (it describes the template, not your workspace).

The template is a small, working workspace: a box of text kept in one file, saved by itself, its
scroll remembered, its length in the counts pill, a shortcut and a right-click menu of its own, and
a confirm before it is emptied. Every toolbox call in it has a comment saying what it does.

### Step 2 — Fill in the manifest

The **manifest** is the few lines at the top of `snacks.ts` that say what your workspace is. Change
the template's values to yours:

```ts
import { Cookie, Eraser } from "lucide";           // was FileText: pick any Lucide icon (ADR-0035)
// …
const FILE = "snacks.md";                          // was "scratch.md"

const KEYS = declareHotkeys({ id: "snacks", name: "Snacks" }, [ // the same id and name as below
  { id: "empty", label: "Empty Snacks", chord: { key: "e", mod: true } },
]);

export const snacksWorkspace: WorkspaceManifest = { // was templateWorkspace
  id: "snacks",       // lower case, never shown, never changed afterwards
  name: "Snacks",     // what the tab says
  key: "7",           // Alt+7 opens it. 1, 2 and 3 are the Editor, Notes and Plan
  icon: Cookie,
  files: [FILE],      // what in the project folder is yours; a name ending "/" is a folder
  hotkeys: KEYS,      // your keys, listed in Settings ▸ Hotkeys, every one rebindable
  mount,
};
```

Then, if you like, change the words the writer sees: the `noun` given to `files.open` ("your
snacks"), the counts pill (`` `${text.length} characters` ``), the menu item and the confirm's
wording. Those are all in the same file, each beside a comment.

**The `id` matters.** Your settings and the writer's places are kept under it. Changing it later
loses them, so pick it once.

### Step 3 — Add it to the list

Open `app/src/workspaces/registry.ts`. Import your manifest and add it to the end of `WORKSPACES`:

```ts
import { snacksWorkspace } from "./snacks/snacks.ts";

export const WORKSPACES: readonly WorkspaceManifest[] = [editorWorkspace, notesWorkspace, planWorkspace, snacksWorkspace];
```

That is the only line of the application outside your folder that changes. From it, your workspace
gets a tab with its icon, Alt+7, a row in the Hotkeys lists, its declared keys in Settings ▸
Hotkeys, an on/off switch in Edit Project Details and in New Project Defaults, and (if you declare
any) its settings drawn in the right places.

### Step 4 — Check it

1. **Ask the toolbox test to watch your folder.** `test/app/toolbox.test.ts` checks that a
   workspace imports nothing but the toolbox and uses only the grouped calls — but only for the
   folders it names. Add yours to its list:

   ```ts
   ...["notes", "plan", "_template", "snacks"].flatMap(…)
   ```

2. **Run `npm run typecheck` and `npm test`.** Expect some failures that are not bugs in your
   workspace: a few tests name the three workspaces there are today, and a fourth changes the
   answer. In the walkthrough these were nine tests in three files —
   `test/app/workspace-bar.test.ts` (the tabs, Alt+1 to Alt+3, stepping between tabs, which files
   are declared), `test/app/notes-and-plan.test.ts` (turning Notes or Plan off and on), and
   `test/app/keyboard-shortcuts-dialog.test.ts` (the Hotkeys dialog fitting one page, which now
   has one more row). Updating them is part of adding a workspace; say in the pull request which
   ones you changed and why. **Never change an expected value just to make it pass** — if a
   number moved and you cannot say why, one of the two is a bug.

3. **Open the app** (`npm run app`), open a project, and press Alt+7.

### Step 5 — Make it yours

Now change what `mount` draws. Keep these habits from the template:

- **Read before you write.** Read the file with `toolbox.files.read`, then `open` it. If it will
  not read, `report` it and stop: a file that would not read is never written over.
- **Say "changed" when the writer types** (`file.changed()`); the toolbox saves after a pause.
- **Say "moved" when the writer moves** (`toolbox.memory.moved(…)`), and `keep` on the way out.
- **Clean up in `unmount`:** the last save, the last place, every listener you added. See
  [Mounting and cleanup](#mounting-and-cleanup).
- **Style with tokens.** A stylesheet sits beside your file (`snacks.css`, imported at the top of
  `snacks.ts`), and every colour, size and space in it is a token from
  `app/src/style/tokens.css` (ADR-0030). `notes.css` is a good one to read.
- **Your own file format goes in `src/snacks/`**, if you have one, where a test can reach it
  without a window. It takes the toolbox's `files`, not the disk (see `src/notes/notes-folder.ts`
  and `src/plan/`).

### Taking it out again

Remove its line from `registry.ts` and delete its folder. Writers' `snacks.md` files are left
exactly where they are: nothing in Write-ist deletes a workspace's files when it goes.

---

## 3. The toolbox, call by call

This is the contract. A call that is not listed here is not part of it. Notes
(`app/src/workspaces/notes/notes.ts`) and the template are the worked examples; the types live in
`app/src/shell/workspace.ts` and the toolbox is built, one per workspace, in
`app/src/shell/toolbox.ts`.

### What you import — `app/src/toolbox/index.ts`

The one module a workspace imports from the application. It holds:

- **The contract:** `TOOLBOX_VERSION`, `Toolbox`, `WorkspaceManifest`, `MountedWorkspace`,
  `WorkspaceKeyTable`, `ListedHotkey`, `TakenKey`, `WorkspaceSetting`,
  `GoalPill`, `SaveState`, `DetailsRequest`, `SettingsRequest`, `NamesFile`, `JumpRange`.
- **What the calls take and answer:** `FileWork`, `OpenFile`, `FolderEntry`, `WorkspaceFiles`,
  `FileSaveState`, `WorkspaceFileRead`, `WorkspacePlace`, `ProjectDetails`, `Project`,
  `PlainSpellEngine`, `WordAt`, `ConfirmSpec`, `ContextMenu`, `ContextMenuSpec`, `MenuItem`,
  `MenuAside`, `MenuDivider`, `MenuEntry`, `MenuSpec`, `DropMenu`, `NamedThings`, `NamedKind`,
  `NamedEntry`, `NameEntry`, `ByHand`.
- **The small pieces every screen is drawn with:**
  - `element(tag, properties, …children)` — make an element, as every screen does;
  - `chordMatches(chord, event)`, `chordHint(chord)`, `chordsOverlap(one, other)`,
    `isCapturedKey(event)` — whether a key press is a chord, how a chord is written beside a menu
    item, whether two chords are the same key, and whether a text field has the keys;
  - `message(error)` — an error's own words, for the end of a sentence about the writer's file;
    `trouble(sentence)` — that sentence drawn in a dialog, under its fields;
  - `dropMenu(button, spec)` — a menu dropped under a button, as `toolbox.menus.drop` makes one;
  - `scrollWindow(list, className)` — a list with no scrollbar, its chevrons saying there is more.
- **The pieces every dialog is built from** (the Editor's eight are): `dialogAction` (a button,
  `[Enter] Lock >`), `dialogKeys` and `enterSubmits` (the arrows, Enter and Escape), `dialogSelect`
  (a drop-down), `dialogToggle` (a switch), `field` and `chevron` (a labelled field), `confirmDialog`
  (the confirm, with a body of your own), and the list cells Settings draws with: `cell`,
  `emptyLine`, `rowAction`, `onEnterWhileEditing`.
- **The one focus rule** (added 2026-12-02; `TOOLBOX_VERSION` stays 3): `dialogKeys` applies it, so a
  dialog built from these pieces has it already. When the dialog closes — its button, Escape, or a
  press on the backdrop — the keys go back where they were; Tab stays inside; a press outside the
  panel is Cancel, the same `cancel` Escape fires, unless the writer has typed in a field (then it
  does nothing). `dialogKeys(modal, rows, { outside: "stay" })` for a dialog a press outside must
  never close. `overlayFocus(veil, panel, cancel)` gives an overlay that is not a `<dialog>` the same
  rule; `cancelDialog(modal)` cancels as Escape does; `dialogFocus` is the rule on its own.
- **Your keys:** `declareHotkeys(workspace, keys)`, with `DeclaredHotkey` and `DeclaredHotkeys` —
  see [Hotkeys](#hotkeys--declared-in-the-manifest-every-one-rebindable). A surface's keys are made
  with `declareSurfaceHotkeys(surface, host, keys)`, at the surface's own level (added 2026-12-01,
  ADR-0046); only the Editor hosts surfaces, so a workspace never needs it.
- **The application's keys, read only:** `SAVE_KEY` (Ctrl+S, which you answer with the safe save),
  `isApplicationKey(chord)`, `workspaceRows()`, `PREVIOUS_WORKSPACE`, `NEXT_WORKSPACE` — what View ▸
  Hotkeys lists, if you draw a list of keys.

Icons come from `lucide` directly (ADR-0035).

### The manifest — `WorkspaceManifest`

```ts
export const notesWorkspace: WorkspaceManifest = {
  id: "notes",              // lower case, never shown, never changed
  name: "Notes",            // the tab's name
  key: "2",                 // Alt+2 opens it; pick one no one else has
  icon: StickyNote,         // a Lucide icon (ADR-0035)
  files: ["notes/", "notes.md"], // what in the project folder is yours; "/" means a folder
  mount,                    // draws it, given the toolbox
};
```

Optional:

- `alwaysOn: true` — shown in every project and never switched off. Only the Editor is.
- `showsProjectName: false` — hide the project's name pill at the bottom left while yours is on
  screen, if you need the room (Plan does).
- `showsPaperFade: false` — don't draw the paper's fades at the window's top and bottom edges
  while yours is on screen. They are for the Editor's paper; Notes and Plan turn them off.
- `settings: [...]` — switches of your own (see [Settings](#settings--toolboxsettings)).
- `hotkeys: KEYS` — the keys you answer yourself, every one the writer's to rebind, made with
  `declareHotkeys` (see [Hotkeys](#hotkeys--declared-in-the-manifest-every-one-rebindable)). Notes
  and Plan declare theirs this way; the Editor's command table is one written out by hand.
- `surfaceHotkeys: [...]` — the keys of the surfaces a workspace hosts, each table at the surface's
  own level of the registry (added 2026-12-01, ADR-0046). Only the Editor has any: the screenplay's
  Ctrl+1…7, listed in Settings ▸ Hotkeys under **Screenplay**.

A name in `files` may hold a `*`, standing for any name with something in its place (no `/`): the
Editor declares its open drafts as `"manuscript *.fountain"`.

Turning a workspace off for a project hides its tab and takes it down (saving first, as closing
does). Its declared files are **never touched**: turning it on again finds them as they were.

### Mounting and cleanup

```ts
function mount(into: HTMLElement, toolbox: Toolbox): MountedWorkspace { … }
```

`mount(into, toolbox)` is called **once**, the first time the writer chooses your tab. Draw into
`into`; everything you may use is in `toolbox`. Answer an object that says how the application
can talk to you:

| Answer       | Required | When it is called, and what to do |
| ------------ | -------- | --------------------------------- |
| `unmount()`  | yes      | The project is closing, or the writer turned you off. Do the last save, keep the place, and take away what you added. Answer `true` once your work is on disk; answer **`false` if the save failed** — you then stay up, with the trouble said, so the writer's words are never thrown away. |
| `hide()`     | no       | The writer chose another tab. You stay mounted, out of sight. Save what is waiting, keep the place, stop answering keys. |
| `show()`     | no       | Back on screen after `hide`. Take the keys again: the shell has taken them from the workspace that left, so focus your natural place (the paper, the note, the board). |
| `focus()`    | no       | Give the keys back, when one of the application's menus closes. |
| `selectAll()` | no      | Ctrl+A was pressed while the keys were in nothing that takes text (added 2026-12-03). Select your own words (the manuscript, the open note) and focus them. Without it, Ctrl+A does nothing on your screen; it never selects the whole window. A field, a box or an editable text keeps the webview's own Ctrl+A, so your writing area needs nothing for that. |
| `relocate(move)` | no   | The project is being renamed, which moves its folder. Run `move` at a moment you are not writing, and go on writing where it went. An open file does this for you: `file.relocate(move)`. Any workspace that writes files should have it. |

**Cleanup.** When you come down, the toolbox puts away what it can on its own: **a place still
waiting to be kept is dropped** (call `toolbox.memory.stop()` anyway, to say so). Your declared
keys stay listed in Settings: they are your manifest's, not your mount's. The rest is yours to undo in `unmount`:

- every `when…` call answers a function that stops listening — call it (the template calls
  `stopDetails()`);
- every event listener you added yourself — `removeEventListener` it;
- any timer of your own — clear it.

The order the template uses: `await file.leave()` (and answer `false` if it failed), then
`await keepPlace()`, then `toolbox.memory.stop()`, then remove listeners, then answer `true`.

### Who you are — `version`, `workspace`, `project`

```ts
toolbox.version;               // 2 (TOOLBOX_VERSION)
toolbox.workspace.id;          // "snacks" — your manifest's id
toolbox.workspace.name;        // "Snacks" — handy as a menu's label
toolbox.project.marker.name;   // which project is open
```

`project` is the project **as it is now**: a rename moves the folder while you stay up, so read it
when you need it rather than keeping a copy.

### Files — `toolbox.files`

Only the files and folders your manifest declares. Paths are inside the project's folder:
`"notes/Ideas.md"`. A path not declared — or not directly inside a declared folder — is refused
before the disk is touched.

```ts
toolbox.files.declared;                                      // your manifest's files, as declared
toolbox.files.allows("notes/Ideas.md");                      // true: may I touch this path?
await toolbox.files.exists("notes/Ideas.md");
const read = await toolbox.files.read("notes/Ideas.md");     // read.text; an absent file reads as ""; unreadable rejects
const file = toolbox.files.open("notes/Ideas.md", {
  noun: "your notes",                                        // in the writer's words, for trouble
  text: () => text,                                          // asked for at each save
  reload: (found) => { text = found; },                      // changed by another program while nothing was typed here
}, read);
const entries = await toolbox.files.list("notes");           // [{ name, isFolder }, …]; an absent folder is empty
await toolbox.files.makeFolder("notes");                     // a declared folder, if it is not there
await toolbox.files.create("notes/Untitled.md");             // only where nothing is (optional text second)
await toolbox.files.move("notes/Untitled.md", "notes/Ideas.md"); // never over another file
await toolbox.files.remove("notes/Ideas.md");                // one file in a declared folder, for good — ask first
```

**The disk, scoped** — for code written against the `Filesystem` port, as the Editor's manuscript
session is:

```ts
const disk = toolbox.files.disk(() => session?.project); // absolute paths, your declared files only
```

Every path must be one you declared, in the project; anything else is refused before the disk is
asked. The project's folder lists only what you declared, and nothing moves or removes a folder.
The optional argument is where the project is now as you see it — a save queued behind a rename
goes to the new folder — and is used only while it is the same project. Prefer `open`: `disk` is
for code that already does its own safe saving.

**An open file** (`OpenFile`) is where the saving lives:

```ts
file.changed();                    // the writer changed it: unsaved, and saved after a pause
file.unsaved();                    // true while there is something not yet on disk
await file.save();                 // save now; never rejects — trouble is reported, work stays unsaved
await file.leave();                // the last save, on leaving: true if it landed
await file.settled();              // wait for a save under way to finish; starts none
await file.moveTo("notes/Ferry.md"); // rename between saves, and go on saving there
file.relocate(move);               // a project rename, run between saves
file.file();                       // its path now
file.discard();                    // stop saving for good: the file is about to be deleted
```

`open` brings everything with it: the safe save (written whole or not at all), autosave after a
pause, on switching away and on leaving, quiet handling of a file changed by another program (a
copy is kept beside it), and the save pill at the bottom right. **A file that would not read is
never written over.** Line endings and a byte-order mark the file had are put back as they were.

### Place memory — `toolbox.memory`

Where the writer was — a caret, a scroll, which tabs were open — so leaving and coming back puts
them there. Kept in `workspace-places.txt` in the application's own data, under the project's id
and your workspace's id, **never in the project** (ADR-0009, ADR-0012). It is the **one place
store** for every workspace, the Editor's caret included (ADR-0045, amended 2026-11-30).

```ts
const place = await toolbox.memory.recall();                 // or recall("Ideas") for one item; never rejects
toolbox.memory.openedAt(place);                              // where it opened: not moving from it writes nothing
toolbox.memory.moved(() => ({ scroll: pad.scrollTop }));     // as the writer moves: kept once they rest (5 s)
await toolbox.memory.keep({ scroll: pad.scrollTop });        // on hide and unmount: now, and only if it moved
toolbox.memory.stop();                                       // coming down: drop a rest still waiting
await toolbox.memory.remember({ anchor: 14, head: 14, scroll: 340 }, "Ideas"); // now, whatever it is
await toolbox.memory.forget("Ideas", "Ferry");               // an item renamed (or, with no second name, forgotten)
```

- **A place** (`WorkspacePlace`) is a few named whole numbers and short texts:
  `{ scroll: 340, active: "Ideas" }`. What they mean is yours.
- **An item.** Every call takes an optional `item` last — a note's name, a draft's file — to keep
  one place for each thing in the workspace, beside the workspace's own.
- **The usual way** is `recall`, `openedAt`, `moved` and `keep`. The five-second wait and "write
  only a place that moved" are the toolbox's, the same for every workspace, so you keep no timer
  of your own. A later `moved` replaces the one waiting; `forget(item, newName)` carries a waiting
  one to the new name.
- `keep` **never rejects**: losing a place costs the writer a scroll, never a word. `remember`
  answers `false` if there is nowhere to keep it yet, and rejects (writing nothing) if the place
  file will not read.

The file is plain text, one line per place; its format is described at the top of
`src/project/workspace-places.ts`. The Editor's older `places.txt` is read (never written) until
its places have been carried across.

### Spellcheck — `toolbox.spelling`

The same dictionary the Editor uses, offline. A word added here is added everywhere.

```ts
if (toolbox.spelling.available) {
  const wrong = await toolbox.spelling.check(text);           // [{ word, start, end }, …]
  const unknown = await toolbox.spelling.misspelled(["nihgt", "night"]); // ["nihgt"]
  const fixes = await toolbox.spelling.suggest("nihgt");
  await toolbox.spelling.addWord("Quimby");                   // true if it was new
  await toolbox.spelling.removeWord("Quimby");                // an undone add: true if it was the writer's
  const stop = toolbox.spelling.whenChanged((word) => recheck(word)); // added or taken out, anywhere
}
```

**If you keep verdicts, listen** (added 2026-12-02): a word can be added or taken out in Settings ▸
Dictionary or in another workspace while yours is open, and `whenChanged` says which, so ask about
it again and redraw. Call what it answers when your workspace comes down.

When `available` is false there is no dictionary, and the other calls answer nothing. Show the
spellcheck pill while yours is on: `toolbox.pills.setSpellcheck(true)`.

### Pills — `toolbox.pills`

The small pills at the foot of the desk. The application draws them; you say what they say. Each
workspace's are its own, and the ones on screen are always the on-screen workspace's.

```ts
toolbox.pills.setStatus("w. 1,204");                         // the counts pill; "" hides it
toolbox.pills.setStatus("w. 12", { label: "Words in selection", holds: "w. 1,204" }); // not the usual line: says what it is, keeps the usual line's width
toolbox.pills.setGoal({ text: "312 / 500", kind: "words", state: "short" }); // or undefined to hide
toolbox.pills.setGoal({ text: "312 / 500", label: "Today's goal: 312 of 500 words", kind: "words", state: "short" }); // label: tooltip and spoken name
const stopGoals = toolbox.pills.whenGoalsAsked(() => openMyGoals()); // the counts or Goal pill was pressed
toolbox.pills.setSaved("unsaved");                           // only if you do not use files.open
toolbox.pills.setSpellcheck(true);                           // shown while your spellcheck is on
toolbox.pills.setBesideBar(myPill);                          // a pill of your own beside the workspace bar; undefined removes it
toolbox.pills.setDraft({ text: "1.1", locked: false, label: "Open draft, will lock as Draft 1.1" }); // or undefined
const stopDraft = toolbox.pills.whenDraftAsked(() => openMyDrafts()); // the draft pill was pressed
```

The draft pill (added 2026-12-03) sits directly above the project's name (a row up since 2026-12-04;
the Goal pill stays beside the name) and says which
draft is on the paper: a lock for a locked one, a question mark for an open one, then the bare name
(`1.1`). Your `label` is what a screen reader hears and the tooltip says, so say it in full. Only the Editor
fills it today; a workspace with no drafts leaves it hidden.

The pill beside the bar is yours to fill and dress; the application floats it just right of the
workspace bar, or a row lower on a narrow window, and shows it only while your workspace is on
screen.

### Hotkeys — declared in the manifest, every one rebindable

**One rule: every key you have is declared, and every declared key is the writer's to rebind**
(ADR-0045, amended 2026-12-01). There is no option to lock one — no `fixed`, no "rebindable" flag.
Declare your keys in your manifest with `declareHotkeys`, and answer them yourself, asking
`matches`:

```ts
const KEYS = declareHotkeys({ id: "plan", name: "Plan" }, [
  { id: "rename", label: "Rename Card", chord: { key: "F2" } },
  { id: "delete", label: "Delete Card", chord: { key: "Delete", alsoKeys: ["Backspace"] } },
]);
// in the manifest:  hotkeys: KEYS,

// keys heard wherever focus is: through the registry, only while you are on screen,
// never under a dialog (the toolbox survey, 1h). Answer whether you used the press.
const stop = toolbox.keys.answer((event) => {
  if (KEYS.matches("rename", event)) { rename(); return true; }
  // Save is the application's key, not yours to declare: answer it with the safe save.
  if (chordMatches(SAVE_KEY, event)) { void file.save(); return true; }
  // Undo and Redo are the application's one key each; the steps are your own history.
  const history = undoOrRedo(event);
  if (history === "undo") { undo(); return true; }
  if (history === "redo") { redo(); return true; }
  return history === "taken-away";   // the writer moved Undo: Ctrl+Z does nothing here
});
// beside a menu item, the key it has now (the writer's own, if they changed it):
{ label: "Rename", hint: () => KEYS.hint("rename"), act: rename }
```

Keys only your focused writing area hears (a text box's own keys) you may answer on that element,
as Notes answers in its editing view and the template on its text box. Never listen to the window
yourself: `toolbox.keys.answer` is the one way, and a test holds every workspace to it.

`mod` is Ctrl (Cmd on a Mac). Each key is listed in Settings ▸ Hotkeys under your workspace's name
(**Plan**, then `Rename Card`), **from Home too**, before any project is open. The writer may give any of them other keys, or none;
theirs are kept in `settings.json` under `<your id>-<key id>` (`plan-rename`), and `matches`,
`chordsOf` and `hint` answer with them from then on. An id is lower case letters, digits and `-`.
Declaring an application key (Escape, Ctrl+S, Alt+Left, Alt+Right) or a global key (Ctrl+K,
Ctrl+Z, Ctrl+Y) throws when the table is made: it is not yours.

**A writing area?** Say so — `declareHotkeys(workspace, keys, { textEditing: true })` — and the
text-editing keys (Cut, Copy, Paste, Select All, `TEXT_EDITING_KEYS`) are listed under you in
Settings, greyed and locked, and none of your commands may be given one. Notes does. For its
right-click menu, `clipboardItems`, `spellingItems`, `spellcheckItem` (Ctrl+;, `SPELLCHECK_KEY`)
and `undoItems` build the same items the Editor's has; what each does stays yours. This is how Notes and Plan declare theirs; the Editor's command table is a
`WorkspaceKeyTable` written out by hand, because its keys also make its menus.

A key you need only for a while — while a panel is open, say — is still declared: answer it only
while you need it. There is no way to add a key at runtime (`toolbox.hotkeys.add` was retired in
version 2).

**The global keys: the application's, one key each for every workspace, the writer's to rebind
once** (ADR-0045, amended 2026-12-02): **Hotkeys** (Ctrl+K), **Undo** (Ctrl+Z) and **Redo**
(Ctrl+Y; Undo's key with Shift redoes too). Listed under **Everywhere** in Settings ▸ Hotkeys. The
application answers Ctrl+K itself, wherever focus is; you answer Undo and Redo from your own history,
asking `undoOrRedo`. No workspace or surface may declare or shadow one: a writer's key for your
command that a global key has is quietly left out.

**The fixed set: the only keys no writer may change.** They are the application's, never a
workspace's:

- **the application's own keys**, the same on every screen: Escape (Home), Ctrl+S (Save), the
  tabs' Alt keys, Alt+Left and Alt+Right, and F11 (Full Screen);
- **the text-editing keys** of every workspace that says it has a writing area (Notes);
- **the Editor's typing keys** (`TYPING_KEYS`): Enter and Ctrl+Enter, Tab and Shift+Tab, Backspace
  and Delete (and with Ctrl), Bold, Italic, Underline, Cut, Copy, Paste, Select All, the Menu key
  and Shift+F10, and the menus' Alt+F, Alt+E and Alt+V. An Editor command whose key is one of
  these (Save Project, Home, the clipboard) is fixed by that, never by a flag.

**Nothing is hidden.** Settings ▸ Hotkeys lists **every** key, each under a heading: **Everywhere**
(the application's own keys, locked, and the global keys), then each workspace's (its declared keys,
then its locked ones), then each surface's. A fixed key's row is greyed — its name
and chips muted — with a small Lucide `Lock` where the + would be, and nothing in it can be pressed
or edited. Every value is a design token (ADR-0030, ADR-0035).

**Who may have a key, and who wins** (ADR-0045, amended 2026-12-01):

- **The application owns the one list of keys.** The fixed set, checking for clashes, rebinding,
  keeping the writer's keys in `settings.json`, and the list in Settings ▸ Hotkeys are all the
  application's, in `app/src/shell/hotkeys.ts`, and so is hearing the window's keys
  (`toolbox.keys.answer`) and **View ▸ Hotkeys** (Ctrl+K): a glance, read from the registry, at the
  keys of the workspace on screen, its surfaces' and Everywhere's, titled for it ("Hotkeys: Plan"),
  with "All Hotkeys in Settings" at its foot. `toolbox.keys.showHotkeys()` opens or closes it.
- **Everyone else only declares.** The application, the Editor and each workspace say what their
  commands are called, their own keys, and whose they are; none of them keeps a list of its own.
- **A surface's keys are a level of their own** (ADR-0046, amended 2026-12-01). The surface the
  Editor hosts declares its commands' keys — the screenplay's Ctrl+1…7 — with
  `declareSurfaceHotkeys`, and the Editor's manifest lists that table as `surfaceHotkeys`; they are
  not rows of the Editor's own table. Settings ▸ Hotkeys lists them after the Editor's keys under
  the surface's name (**Screenplay**), every one the writer's to rebind, kept in `settings.json`
  under the ids they always had (`element-action`). They answer only while the Editor is on screen,
  so they clash only with the Editor's keys and the application's. The Editor still answers them,
  shows their hints and offers their items, as it does its own.
- **The application's keys are never shadowed.** No workspace may declare one, and Settings will
  not give one to any other command.
- **A workspace's key wins only while that workspace is on screen.** Two workspaces may each have
  the same key — the Editor's Spellcheck and Notes' are both Ctrl+; — because only one of them is
  ever on screen. A key clashes only with an application key or another key of the same workspace.
- **Clashes are said quietly.** Settings ▸ Hotkeys refuses a clashing key and says whose it is in a
  line under the command (`Ctrl + K is already used by Hotkeys.`; a key under another heading is
  named with it, `Spellcheck (Editor)`). Never a toast, never a dialog.
- **A small core is the application's alone:** the safe save and its moments (`toolbox.files`),
  the application's keys above, and Settings itself (never listed, never given a key by a
  workspace). No workspace or surface overrides them.

### Menus — `toolbox.menus`

Write-ist draws its own menus; the system's never appear (ADR-0034).

```ts
const menu = toolbox.menus.open({
  label: "Notes",
  items: [{ label: "Delete", icon: Trash2, act: remove }],
  x, y,
  restoreFocus: () => view.focus(),
});
```

Items can have an `icon`, a key `hint` (use `chordHint`), a tick (`checked: () => boolean`), be
greyed (`unavailable`), have a small second action at their end (`aside`, as Notes' delete does),
and be split by `{ divider: true }`. `open` answers the menu, with `close()` and `isOpen()`.

A menu dropped under a button of yours, with an access key held with Alt, as the Editor's File,
Edit and View rows do:

```ts
const file = toolbox.menus.drop(button, { label: "File", access: "f", items });
file.dispose();                                    // when you come down
```

**The application's File menu** (ADR-0045, amended 2026-12-02 and 2026-12-03): Save Project, Edit
Project Details…, Settings…, Open Project… and Go Home, the rows the Editor's File menu has, on a
"File [Alt + F]" button. Say how you save, and place it — Notes and Plan put it just right of the workspace bar:

```ts
const file = toolbox.menus.fileMenu({ save, into, closed: () => focus() });
toolbox.pills.setBesideBar(file.anchor);
file.dispose();                                    // when you come down
```

A drop menu answers its Alt key only while its button is on screen.

A picker of your own (Plan's colour palette) calls `toolbox.menus.claim(it)` when it opens and
`toolbox.menus.release(it)` when it closes, so only one menu is ever open.

### Named things — `toolbox.names`

The lists of names the manuscript uses — the Editor's characters and locations — kept by the
toolbox so any workspace can read them (ADR-0046). The kinds are declared by whoever fills the
lists; nothing is assumed of a name's shape.

```ts
const lists = toolbox.names.lists();               // the project's lists now, or undefined
lists?.list("character");                          // ["EDWARD", "SANDRA"]
lists?.startingWith("location", "kit");            // the offer by prefix: ["KITCHEN"]
```

A workspace that fills lists declares its kinds, with their headings in the names file, and shares
the lists it keeps (`NamedThings`, `src/names/named-things.ts`):

```ts
const file = toolbox.names.open([{ id: "creature", heading: "creatures", removedHeading: "removed creatures" }]);
const byHand = await file.read();                  // what the writer added and removed; unreadable rejects
await file.write(byHand);                          // names.txt, whole or not at all
const stop = toolbox.names.share(() => myLists);   // these are the project's lists now
```

### *Jump to* — `toolbox.jumpTo`

The ranges a writer jumps between, in order — the screenplay's scenes — each one's text, where it
starts and where its heading ends, for any workspace to read (ADR-0046).

```ts
toolbox.jumpTo.list();                             // [{ text: "INT. KITCHEN - DAY", start, end }, …]
const stop = toolbox.jumpTo.fill(() => ranges());  // whoever has them; read only when asked
```

### Dialogs — `toolbox.dialogs`

The application's "are you sure?", in your own words.

```ts
toolbox.dialogs.confirm({
  label: "Delete Note",
  question: `Delete "Ideas"?`,
  lines: ["This permanently deletes the note from your project's notes folder. It cannot be recovered."],
  confirm: "Delete",
  alarm: true,          // red, warning sign, and Cancel under the writer's hand — for what cannot be undone
  failed: "“Ideas” could not be deleted, so it is still in your notes.",
  act: async () => { await toolbox.files.remove("notes/Ideas.md"); return undefined; },
  closed: () => focus(),
});
```

`act` answers `undefined` when done (the dialog closes) or a sentence for the writer when it could
not be done (the dialog stays, showing the sentence). Never use the browser's `confirm()` or
`alert()`.

### Settings — `toolbox.settings`

Declare switches in the manifest; the application draws them, in its own style, under your
workspace's name, and keeps them in the files it already keeps settings in.

```ts
settings: [
  { id: "wrap", label: "Wrap long lines", place: "app", default: true },        // Settings ▸ General
  { id: "guides", label: "Show guides", place: "project", default: false },    // Edit Project Details, and New Project Defaults
],
```

```ts
const wrap = await toolbox.settings.read("wrap");           // kept, or its default
const stop = toolbox.settings.whenChanged(() => redraw());
toolbox.settings.open({ into, closed: () => focus() });     // open the whole Settings dialog
toolbox.settings.open({ into, closed, opensAt: "Hotkeys" });  // …at Settings ▸ Hotkeys
```

`place: "app"` is kept in `settings.json`; `place: "project"` is kept in the project's
`details.md` as a line like `Setting snacks.guides: yes`. Switches only, today. Notes and Plan have
no settings yet; the test-only Sketch workspace (`test/support/sketch-workspace.ts`) uses them.
Reading an id you did not declare rejects.

### Project details — `toolbox.details`

The open project's name, type, target page count and workspaces (Edit Project Details).

```ts
const { targetPages } = await toolbox.details.read();       // never rejects: unreadable reads as the defaults
const stopAsked = toolbox.details.whenAsked(() =>           // the writer clicked the project's name pill
  toolbox.details.edit({ into, carryOut: (move) => file.relocate(move), closed: focus }));
const stopChanged = toolbox.details.whenChanged((details) => grid.resize(details.targetPages));
```

### The window — `toolbox.window`

```ts
const stopAway = toolbox.window.whenSwitchedAway(() => void file.save()); // the writer went to another program
const stopBack = toolbox.window.whenSwitchedBack(() => refresh());
```

### Everything else

```ts
toolbox.report("Write-ist could not read the note “Ideas”, so nothing has been changed."); // trouble, in the writer's words
toolbox.leave.toHome();                    // close the project (saving it) and go Home
toolbox.leave.toProjects();                // …or to the list of projects
toolbox.ledger();                          // the writer's days (ADR-0017), or undefined while launch opens it
await toolbox.chooseCopyLocation("Paper Boats.fountain"); // a save dialog: the chosen path, or undefined
await toolbox.choosePdfLocation("Paper Boats.pdf");       // the same, for a PDF
await toolbox.writeChosen(path, bytes);                   // write once to the place just chosen; any other is refused
```

`report` puts the trouble over your workspace; don't draw pop-ups or toasts of your own. Both
`leave` calls close the project first, and stay put if saving fails.

### The earlier calls — retired in version 2

Until 2026-12-01 the toolbox also carried the calls the Editor had before it existed:
`filesystem` (the whole disk), `places`, `workspacePlaces`, and the flat `setStatus`, `setGoal`,
`setSaved`, `setSpellcheck`, `whenSwitchedAway`, `whenSwitchedBack`, `whenGoalsAsked`,
`whenDetailsAsked`, `whenDetailsChanged`, `editProjectDetails` and `openSettings`. Once the Editor
had moved onto the groups nothing used them, and they were retired: `TOOLBOX_VERSION` became 2
(ADR-0045, amended 2026-12-01). Each flat one has its grouped call above; the whole disk and every
workspace's places are reached only through `files` and `memory`, scoped to you. The toolbox test
fails if a workspace names any of them.

### Things a workspace never does

- Reach past the toolbox into the rest of the application.
- Keep the writer's work anywhere but its declared files, or the writer's place anywhere but
  `toolbox.memory` (never `localStorage`).
- Write over a file it could not read.
- Show its own pop-up messages or toasts. Trouble goes through `toolbox.report`; small fixes are
  made quietly.
- Use the browser's own menus, `confirm()` or `alert()`, or `title` tooltips.
- Put a colour, size or spacing in code or CSS that is not a token from
  `app/src/style/tokens.css` (ADR-0030).

### `TOOLBOX_VERSION` — the toolbox is a promise

The toolbox has a version: `TOOLBOX_VERSION`, also `toolbox.version`. **It is 3.** The rule
(ADR-0045):

1. **Adding is free.** A new call, a new group, a new optional field, a new kind of setting: no
   version change. Say so in the pull request.
2. **Removing or renaming a call, or changing what one promises** (what it answers, when it
   rejects, what it may touch) raises the version and needs a dated amendment to ADR-0045. Nothing
   is removed casually: a workspace someone else wrote will be relying on it.
3. **This guide and the template move with it.** Every call is listed here with an example, and
   the template uses the common ones. A call that is not in this guide is not part of the
   contract.

The four `memory` calls added on 2026-11-30 (`openedAt`, `moved`, `keep`, `stop`), and the Editor's
additions of 2026-12-01, were additions, so the version stayed 1. Version 2 (2026-12-01) removed
the earlier calls and `hotkeys.add` with them: every key a workspace has is declared, and every
declared key is the writer's to rebind; Ctrl+S joined the application's keys. Version 3
(2026-12-02) made Ctrl+K, Ctrl+Z and Ctrl+Y the application's global keys, which no table may
declare; its other changes (`toolbox.keys`, `menus.fileMenu`, `textEditing`, the shared menu
items) were additions.

---

## 4. Where the line is

A new job will keep turning up — a new kind of file, a new way of marking text, a new export. The
question each time is: **does it belong to the toolbox, or to the surface or workspace that needs
it?**

**The test: would a second surface or workspace want it?** If yes, it is a job, and the toolbox
owns it, so the second one gets it for free and behaves the same. If it is only about one format's
details, it stays with that surface.

### The toolbox owns the jobs

These are the same whatever is being written:

| Job | What the toolbox owns | Built today? |
| --- | --- | --- |
| **Saving** | The safe save, autosave and its moments, outside changes, the save pill, never writing over a file that will not read. | **Yes** — `toolbox.files`. The Editor saves its manuscript through `files.disk`, scoped to the files it declares. |
| **Places** | Where the writer was; the five-second rest; writing only a place that moved; one store. | **Yes** — `toolbox.memory`, for every workspace including the Editor. |
| **Named things** | The name lists (the character list, the location list): keeping them, what the writer added or removed by hand, autocomplete from them. | **Yes** — `toolbox.names`, for any workspace (ADR-0046). The Editor declares the two kinds and feeds them; reading a cue or a heading is still the screenplay's. |
| ***Jump to*** | The list of ranges a writer jumps between (the screenplay's scenes): each one's text and where it starts, for any workspace or tool to read. | **Yes** — `toolbox.jumpTo` (ADR-0046). The Editor fills it from the scene headings and draws the panel and Previous/Next. |
| **Comments** | How a comment behaves: anchored to a span, held once on the document, resolving keeps the words, never in a count, a page or an export. | **No.** Comments live in the document model (`src/comments.ts`) and the Editor. |
| **The export flow** | The Export As dialog, choosing where it goes, and the safety rules — never over the project's manuscript, a draft or `drafts.md`; written whole or not at all. | **Partly.** `chooseCopyLocation`, `choosePdfLocation` and `writeChosen` are toolbox calls; the dialog and the flow are the Editor's. |

### Each surface supplies its format details

These are about one format, and stay with its surface:

- **Comment syntax.** Fountain writes a comment as `[[c:a1 remark]]…[[/c:a1]]`; prose as
  `<!--c:a1 remark-->…<!--/c:a1-->`. The behaviour is shared; the delimiters are the surface's.
- **Character and location detection.** Knowing that a line in capitals is a character cue, or
  that `INT. KITCHEN – NIGHT` names a location, is the screenplay surface's
  (`src/screenplay/names.ts`, reached as the surface's `names.lineAt`). A prose surface would find
  names its own way.
- **Its own export formats.** The screenplay's PDF and clean Fountain copy are its rows
  (`src/project/export-formats.ts`, reached as the surface's `exports.formats`); a prose surface
  would bring its own.
- **What a place is.** The toolbox keeps a place but does not know what a caret in a screenplay
  is: the Editor asks the surface (`caretPlace`, from `src/screenplay/caret-place.ts`) and hands
  the toolbox a few numbers.

The place store is the worked example of this line: the toolbox owns the waiting, the comparing and
the file; the surface supplies what the numbers mean.

### The surface contract — what a surface tells the Editor

Built 2026-12-01 ([ADR-0046](adr/0046-one-editor-hosts-every-surface-through-a-surface-contract.md),
PR 3). A surface — the screenplay engine, one day the prose engine — is **not** a workspace of its
own. There is one Editor, and it hosts whichever surface the project's format names. The Editor, on
the toolbox like every workspace, owns the jobs every surface shares: the paper, typing, undo,
find, zoom, saving, the writer's place, comments' cards and the *Jump to* panel. The surface
supplies its format's details through a written list, the **surface contract** (`Surface`,
`src/surface.ts`), with its own version, `SURFACE_VERSION` (1), kept by the same rule as
`TOOLBOX_VERSION`: adding a part is free; removing or renaming one, or changing what it promises,
raises the number and is a dated amendment to ADR-0046.

What a surface fills in, grouped as the Editor uses it:

- **Who it is:** `id`, `name` (Settings ▸ Hotkeys' heading for its keys), the project `formats` it
  runs, its manuscript's `file`, and the `version` it was written against.
- **Reading and writing:** `read` (bytes to a manuscript) and `write` (back, byte for byte).
- **The project's files** (added 2026-12-02): `project` — opening a manuscript as it is, bringing a
  file in with its normalisations (Import, and a manuscript changed elsewhere), a new project's
  manuscript, the title an import is named by, the ledger's words and pages, the files Import and
  Save a Copy offer, and the formatting choices Settings ▸ New Project Defaults draws under the
  surface's name. The project layer (`src/project/`) reads no format of its own; the safe save
  itself stays the application's (ADR-0008).
- **Elements and keys:** `editing` (the state a writer types into, with its Tab and Enter, and the
  manuscript out of it), `elements` (the side panel's types, the Tab order, the type the caret is
  in, setting a type, the marks), and `commands` — its own commands, such as Ctrl+1…7, Make Dual
  Dialogue and Remove Page Break, whose keys are declared at the surface's level (above).
- **Styling and pagination:** `paper` — its default formatting, the paper's attributes, node views,
  the layout and where pages break, the seams' contents (`(MORE)`, `(CONT'D)`), and where a click
  inside something it draws its own way lands.
- **Counts:** `counts` — words, the counts pill's words, the caret's page, the printed pages.
- **Named things:** `names` — its kinds (each with the title its list's menu item and dialog use,
  and `listed: false` for a kind with no list in the Edit menu, such as the screenplay's whole scene
  headings), and the reader: what a line names. The lists themselves are the toolbox's (`toolbox.names`).
- ***Jump to*:** `jumpTo` — which elements start a range, and the panel's title ("Scenes"). The
  list is the toolbox's (`toolbox.jumpTo`).
- **Comments and marks:** `comments` — its delimiters and how a comment is kept in the document.
  The cards are the Editor's.
- **Export:** `exports` — its formats, and the page range's words. The Export As flow is the Editor's.
- **Spellcheck, find, caret place and paste:** `spellcheck` (which text is checked; the dictionary
  is the toolbox's), `find`, `caretPlace`, `paste`.
- **Search commands, optional (built 2026-12-05):** `search.commands` — a prefix, a label, the
  named kind its first words name (if any), and how it finds: one entry a command. The screenplay's
  are `ac:`, `di:`, `sc:` and `by:`; the Editor adds its own `pg:` and `cm:` for every surface and
  draws the hint (ADR-0046, amended 2026-12-05). An addition: `SURFACE_VERSION` stays 1.
- **Extra hooks, optional:** `hooks` — today the title page, a dialog of the surface's own. A hook
  adds to a general job and never replaces one.

Where it lives: the contract is `src/surface.ts`; the screenplay's windowless half is
`src/screenplay/surface.ts`, and its window code (the title page dialogs) is
`app/src/surfaces/screenplay/`, held to the toolbox's public module as a workspace is. The short
list of surfaces, and `surfaceFor(format)`, is `app/src/surfaces/index.ts` — beside the workspace
registry and never in the shell, which still must not contain the word `"screenplay"` (ADR-0005).
The Editor's folder may read that list and nothing else of the application's but the toolbox; it
and the manuscript session (`src/project/manuscript-session.ts`, which takes the surface as a port)
import nothing of `src/screenplay` (`test/app/surface-contract.test.ts`). Opening, saving, the ledger, New
Project, Import and Save a Copy (`src/project/`) import nothing of it either
(`test/project/surface-project.test.ts`).

---

## 5. Planned — not built yet

> **None of this section exists yet.** It records the direction, so that work in this area
> heads the same way. Nothing here is a promise of a date, and nothing here should be described
> anywhere as built.

### Prose is built as a surface the Editor hosts, as the proof

The prose surface is not in the app yet (only its file model, in `src/prose/`). When it is built,
it fills in the surface contract, and reaches the application only through the Editor and the
toolbox. If it cannot fill a part of the contract, or needs something the toolbox lacks, that is a
gap — which is exactly how we find out whether the contract and the toolbox are complete.

One gap is already known (2026-12-05). A novel is one file per chapter, shown as one long scroll
([ADR-0047](adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md)), so the prose surface will probably need the contract and the
manuscript session to learn a work made of many files. That is a known future amendment to
ADR-0046, not made yet. The prose design, and its open questions, are in [`PROSE.md`](PROSE.md).

### Eventually, writers can build their own surface types

The far end of the road: a writer (or someone they trust, or their own coding agent) makes a
surface of their own, by hand: it fills in the surface contract (ADR-0046), and keeps inside the
same boundaries a workspace keeps: the toolbox, the line between toolbox and surface, and what it
declares it needs.

ADR-0005, amended 2026-12-01, decided this: a surface built by hand is welcome, and Write-ist is
open source and should play nicely with being taken apart and forked. What stays off the table is
a **built-in tool for making surfaces** inside Write-ist. Today a hand-built surface still means
changing the source (or a fork of it). The surface contract and one finished surface to copy (the
screenplay, `src/screenplay/surface.ts` and `app/src/surfaces/screenplay/`) exist since
2026-12-01; a surface is still added in code, to the list in `app/src/surfaces/index.ts`.

### Someday: community surfaces and workspaces

Perhaps, one day, surfaces and workspaces made and looked after by other people, gathered in
something like Obsidian's community plugins. **Nothing of this is built, and it is not a plan.**
How such work would be checked for trust and safety is **not designed** and is left for a decision
of its own (ADR-0005, amended 2026-12-01). It would also need everything in the next sections:
permissions, runtime loading, install and signing.

### Lessons from Obsidian

Obsidian is the nearest example of a writing app that other people extend. What to copy, and what
not to:

- **Copy: the core jobs live in the app.** Obsidian's plugins call the app for files, settings and
  commands instead of each doing its own. That is the toolbox.
- **Copy: a wide, official set of calls.** Generous enough that a builder never needs to reach
  around it. A reach-around is a sign a call is missing.
- **Copy: versioning.** A builder must know which calls they can rely on. That is
  `TOOLBOX_VERSION` and its rule.
- **Copy: cleanup on unload.** Everything a plugin added is taken away when it is turned off.
  Our `unmount`, and the place rest the toolbox drops itself, are the start of this.
- **Don't copy: no permissions.** An Obsidian plugin can do anything the app can. In Write-ist,
  **each workspace will declare what it needs through Tauri capabilities** — today there is one
  capability file for the whole window (`src-tauri/capabilities/default.json`), and a manifest's
  `files` is the first such declaration. And **workspaces made by someone else stay off until the
  writer opts in.**

### Runtime loading, install and signing are not built

Today a workspace is a folder in this repository, added to a list in code and built with the
application. Still to come, each its own decision (ADR-0045, *Not yet*):

- **Runtime loading** — reading workspaces from somewhere other than the source, at launch.
- **A permission sandbox** — a workspace from elsewhere runs where it can reach nothing but its
  toolbox. Today only a test stops a workspace in this repository importing past it.
- **Install and signing** — how a writer adds one, knows who made it, and takes it out cleanly.

None of these should change a call. A workspace written against version 3 should run in each.
