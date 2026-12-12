# Code map

Where things live in `app/src`, `src`, `test` and `src-tauri`, one line each, read from the tree
and the files' own header comments on 2026-12-04. Each file's header says more; the ADRs named say
why. Where this map and the code disagree, the code is right and this map is a bug.

Words are [`GLOSSARY.md`](../GLOSSARY.md)'s. The rules are [`STANDARDS.md`](STANDARDS.md).

## The two halves

- **`src/`** — the document model and the project layer, with no window: bytes on disk ↔ a flat
  sequence of typed elements, and everything that reads, saves and derives from it. Tested in Node.
- **`app/src/`** — the Tauri app's window: the screens, the shell, the toolbox, the workspaces and
  the surfaces. It reaches the disk through `src/project/`.
- **`src-tauri/`** — the Rust side: the safe write, folder moves, the spellcheck engine.
- **`design/icon/`** — the source of the app icon in `src-tauri/icons/`, and how to rebuild or
  recolour it ([`README.md`](../design/icon/README.md)). Not app code.

## Entry points

| File | What it is |
| --- | --- |
| `app/src/main.ts` | Write-ist, starting up: Home, Open Project, and the shell once a project opens. |
| `app/src/shell/shell.ts` | The shell: the frame a project is worked in (workspace bar, the foot's pills). `mountShell`. |
| `app/src/shell/toolbox.ts` | Putting a workspace's toolbox together from what the shell hands over (ADR-0045). |
| `app/src/toolbox/index.ts` | The toolbox's public module: the one thing a workspace imports (ADR-0045, [`WORKSPACES.md`](WORKSPACES.md)). |
| `app/src/workspaces/registry.ts` | The workspaces the application offers (`WORKSPACES`; ADR-0005). |
| `src/surface.ts` | The surface contract: what a surface tells the Editor (ADR-0046). |
| `app/src/surfaces/index.ts` | The short list of surfaces the Editor hosts, beside the workspace registry, never in the shell. |

## `app/src/`

| Folder or file | Job |
| --- | --- |
| `shell/` | The frame and the application's one key registry: `shell.ts`, `toolbox.ts`, `hotkeys.ts` (the registry, ADR-0045), `workspace.ts` (what a workspace declares), `workspace-keys.ts` (Alt+N, Alt+Left/Right), `name-pill.ts`, `select-all.ts`. The shell must not know a surface by name (`test/app/shell-knows-nothing.test.ts`). |
| `toolbox/index.ts` | The toolbox's public module (above). |
| `workspaces/editor/` | The Editor workspace (ADR-0046): `editor.ts`, the command table `commands.ts`, `menus.ts`, `context-menu-items.ts`, `panels.ts`, `panel-fold.ts` (when a folded side column slides out), `panel-toggles.ts` (hiding the panels and the comments), the paper (`paper-*.ts`, `sheet-break.ts`, `margin-click.ts`, `caret-*.ts`), `scene-jump.ts`, `search-dialog.ts`, `search-commands.ts` (`pg:`, `cm:`, and the list Search reads), `autocomplete-draw.ts`, comment cards, drafts (`draft-*.ts`, `lock-dialog.ts`, `locked-pill.ts`), and its dialogs (export, goals, name lists, Tab order for View ▸ Hotkeys). |
| `workspaces/notes/` | Notes: plain-text notes in tabs, one `.md` file each in `notes/`. |
| `workspaces/plan/` | Plan: cards on a grid, kept in `plan.md`. |
| `workspaces/_template/` | The template a new workspace is copied from ([`WORKSPACES.md`](WORKSPACES.md) §2). |
| `surfaces/screenplay/` | The screenplay surface's windowed parts: `screenplay.ts` (the surface whole), the title page dialog and preview. |
| `screens/` | Screens before a project opens and the shared dialog pieces: `home.ts`, `open-project.ts`, `new-project.ts`, `import-project.ts`, `project-dialogs.ts`, `settings.ts`, `hotkeys-dialog.ts` (View ▸ Hotkeys), `confirm-dialog.ts`, `dialog-*.ts` (focus, keys, select, toggle, slider, action), `caret-lines.ts` (Up and Down Five Lines, for any ProseMirror writing area), `trouble.ts`. |
| `menus/` | Write-ist's own menus (ADR-0034): `drop-menu.ts` (File, Edit, View), `context-menu.ts` (right-click), `file-rows.ts` (the application's File rows), `shared-items.ts` (spelling and text-editing items), `native-menu.ts` (no system menu, anywhere). |
| `style/` | The CSS. `tokens.css` holds every colour, size and spacing (ADR-0030); one sheet per area (`editor.css`, `sheets.css`, `geometry.css`, `menus.css`, …). |
| `background/` | The animated ground behind every screen, and its looks (`looks/`). |
| `tauri-filesystem.ts`, `spell-tauri.ts` | The `Filesystem` and `SpellEngine` ports over Tauri. |
| `updates.ts` | Updates, only when the writer clicks Settings ▸ General ▸ About's buttons: the one store, over the `update_*` commands ([`RELEASING.md`](RELEASING.md)). |
| `key-log.ts` | The key timing log, a diagnostic off unless `WRITE_IST_KEY_LOG=1`. |

## `src/`

| Folder or file | Job |
| --- | --- |
| `surface.ts` | The surface contract (ADR-0046). |
| `comments.ts`, `marks.ts` | Comments stored inline (ADR-0018); inline marks over an element's text. |
| `decode.ts`, `normalise.ts` | Bytes to text in any encoding; the normalisations allowed on first open (ADR-0020). |
| `search-commands.ts` | Search commands: a prefix and a colon at the start of Search's box, and names read longest-first (ADR-0046). |
| `status-aside.ts`, `preferences.ts`, `instant.ts`, `message.ts` | What the counts pill is told besides its line; the tunable values; a clock; how a caught thing is said. |
| `screenplay/` | The screenplay surface without a window: Fountain `parse.ts` / `serialise.ts` / `import.ts`, `document.ts` and `schema.ts` (ADR-0019, ADR-0024), `element-keys.ts` (Enter and Tab), `paginate.ts`, `layout.ts`, `sheets.ts`, `geometry.ts`, `continuations.ts`, `names.ts`, `autocomplete.ts`, `spellcheck.ts`, `search.ts`, `counts.ts`, `pdf-pages.ts`, `fountain-copy.ts`, title page, dual dialogue, `project-files.ts`, and `surface.ts` (the surface as the contract has it). |
| `editing/` | Editing jobs the Editor owns for any surface: undo grouping, off-paper undo, key repeat and timing, document attributes. |
| `project/` | The project layer: `bundle.ts`, `marker.ts` (`project.md`), `create.ts`, `open.ts`, `import.ts`, `save.ts`, `safe-save.ts`, `autosave.ts` (ADR-0028), `manuscript-session.ts`, `drafts.ts`, `draft-desk.ts`, `ledger.ts` (ADR-0017), `names-file.ts`, `export-formats.ts`, `export-pdf.ts`, `copy.ts`, `rename.ts`, `delete.ts`, `recover.ts`, `exile.ts`, `workspace-files.ts` (`toolbox.files`), `workspace-places.ts`, `filesystem.ts`. |
| `names/` | Named things: lists of names a manuscript uses, of whatever kinds a surface declares. |
| `goals/` | Writing goals (ADR-0040): `goals.md`, the day, history, sprints, the live tracker. |
| `notes/` | Notes without a window: the `notes/` folder, a note open for writing, tabs, plain text. |
| `plan/` | Plan without a window: `plan.md`, the session, open cards, the grid outline, structure sheets. |
| `prose/` | The prose file model only (ADR-0011; ADR-0047, which supersedes ADR-0010 in part): document, parse, serialise, import, marks. **Not in the app.** See [`PROSE.md`](PROSE.md). |
| `pdf/` | `render.ts`: pages of positioned text in, PDF bytes out. |
| `spelling/` | `plain.ts`: spellcheck for plain text (ADR-0032). |
| `settings/` | The writer's settings file, and the settings a workspace contributes. |

## `src-tauri/`

| Path | Job |
| --- | --- |
| `src-tauri/src/lib.rs` | Write-ist's shell on the Rust side, including `commit_write` (temp, flush, rename). |
| `src-tauri/src/folders.rs` | Moving a project's folder: rename, and delete as a move. |
| `src-tauri/src/spelling.rs`, `src-tauri/dictionaries/` | The spellcheck engine and the dictionaries that ship with the app (ADR-0032). |
| `src-tauri/src/key_log.rs` | The key timing log. |
| `src-tauri/src/updates.rs` | The one updater state and the four `update_*` commands; reaches the network only when Check for Updates or Update Write-ist is clicked. Each copy's `Route`: replaced by the plugin, a `.deb` through `pkexec dpkg -i` (never the plugin's own password fallback), or by hand. |
| `capabilities/`, `tauri.conf.json` | What the window may do; no network scope (the offline rule). The updater's endpoint and public key. |
| `tauri.linux.conf.json`, `tauri.macos.conf.json`, `tauri.windows.conf.json` | Each platform's changes to `tauri.conf.json`: on Linux no window frame; on a Mac a 1344-wide first window, where the paper and both side columns fit, macOS 11 as the oldest, and an `.app` and `.dmg`; on Windows the NSIS installer, for the one user. |
| `tauri.release.conf.json` | Added by the release workflow only: makes the signed updater files (needs the signing key). |
| `.github/workflows/release.yml` | Builds a draft release for a `v*` tag ([`RELEASING.md`](RELEASING.md)). |
| `scripts/appimage-wayland.sh` | Run by the release on Linux: the AppImage's GTK hook chooses native Wayland or X11 instead of forcing X11, and the built AppImage is checked for it ([`RELEASING.md`](RELEASING.md), "The AppImage on Wayland"; `test/release/`). |

## `test/`

Vitest; `npm test` runs everything. Folders mirror `src/` (`screenplay/`, `project/`, `notes/`,
`plan/`, `goals/`, `prose/`, `pdf/`, `names/`, `settings/`); `app/` drives the window's code in a
DOM; `editor/` drives editing on the document; `fixtures/` holds the public scripts (*Big Fish*,
*Brick & Steel*, a prose manuscript).

`support/` holds the helpers: `corpus.ts` (the acceptance corpus from `$WRITE_IST_CORPUS`, never
committed), `files.ts` (fixtures and output), `node-filesystem.ts` (the `Filesystem` port over
`node:fs`), `toolbox.ts` (a workspace on a real toolbox, no shell), `sketch-workspace.ts` (a
workspace only the tests have), `spell-engine.ts` (a stand-in for the Rust dictionary),
`memory.ts`, `editor-positions.ts`, `byte-diff.ts`, `line-diff.ts`, `colour.ts`, `spacing.ts`,
`indentation.ts`, `unwatched.ts`.

## Where do I look for…

`editor/` below is `app/src/workspaces/editor/`; a bare file name is in the folder named just
before it.

| X | Start at |
| --- | --- |
| A hotkey | The command table that declares it (`app/src/workspaces/editor/commands.ts`, or the workspace's manifest); the registry `app/src/shell/hotkeys.ts`; a surface's keys in `Surface.commands`. [`WORKSPACES.md`](WORKSPACES.md) §3, *Hotkeys*. |
| A pill | Drawn by `app/src/shell/shell.ts`, told through `toolbox.pills`; counts in `src/screenplay/counts.ts`; `name-pill.ts`, `draft-pill.ts`, `locked-pill.ts`. |
| A dialog | Editor dialogs in `app/src/workspaces/editor/*-dialog.ts`; the title page in `app/src/surfaces/screenplay/`; Home's in `app/src/screens/`; the frame and focus rule in `screens/dialog-*.ts`. |
| A menu | `app/src/workspaces/editor/menus.ts` and `context-menu-items.ts`, drawn by `app/src/menus/`. |
| Saving | `src/project/save.ts`, `safe-save.ts`, `autosave.ts`; `commit_write` in `src-tauri/src/lib.rs`; workspaces go through `toolbox.files` (`src/project/workspace-files.ts`). |
| The ledger | `src/project/ledger.ts` (ADR-0017). |
| Releases and updates | [`RELEASING.md`](RELEASING.md); `.github/workflows/release.yml`; `src-tauri/src/updates.rs`; `app/src/updates.ts`; Settings ▸ General ▸ About in `app/src/screens/settings.ts`. |
| Name lists and autocomplete | `src/screenplay/names.ts`, `names-sync.ts`, `autocomplete.ts`; `src/names/named-things.ts`; `editor/autocomplete-draw.ts`, `name-list-dialog.ts`. |
| Pagination and sheets | `src/screenplay/paginate.ts`, `layout.ts`, `sheets.ts`, `geometry.ts` (ADR-0033); `editor/sheet-break.ts`; `editor/seam-caret.ts` (Up and Down across a sheet seam). |
| The paper scrolling for the caret | `editor/caret-margin.ts`: the room kept round the caret (seven lines clear of the fade), the runway below the manuscript's last line, never scrolling by a whole number of lines, and painting the paper again after the caret scrolls it (ghost carets); `editor/caret-centre.ts`: jumps that centre the caret's line. |
| Export | `editor/export-dialog.ts`; `src/project/export-formats.ts`, `export-pdf.ts`, `copy.ts`; `src/screenplay/pdf-pages.ts`, `fountain-copy.ts`; `src/pdf/render.ts`. |
| Spellcheck | `src/screenplay/spellcheck.ts`, `spelling.ts`; `src/spelling/plain.ts`; `app/src/spell-tauri.ts`; `src-tauri/src/spelling.rs` (ADR-0032). |
| Drafts and locking | `src/project/drafts.ts`, `draft-desk.ts`; `editor/draft-tree-dialog.ts`, `lock-dialog.ts`. |
| *Jump to* (scenes) | `src/screenplay/ranges.ts`; `editor/scene-jump.ts`, `panels.ts`; `toolbox.jumpTo`. |
| Search | `src/screenplay/search.ts` (and the screenplay's search commands); `src/search-commands.ts`; `editor/search-dialog.ts`, `search-commands.ts`. |
| A colour, size or spacing | `app/src/style/tokens.css` only (ADR-0030; `test/app/no-styling-literals.test.ts`). |
| Prose (novels, chapters) | Not in the app. The file model is `src/prose/`; the design, what is decided and what is open, is [`PROSE.md`](PROSE.md) (ADR-0047). |
