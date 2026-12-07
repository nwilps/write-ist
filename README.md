# Write-ist

**A free, lightweight desktop app for writers. It runs on your machine, writes to your files, and reports to no one.**

Write-ist is for writers who want a calm, fast place to write that they actually own. No account,
no subscription, no cloud: none of the usual rentware. Your work is bare text sitting in a folder
on your disk, and it stays readable in any text editor for centuries from now, even if Write-ist disappears tomorrow.

Screenplay is the only format available right now. Other formats are coming. Write-ist is built and
tested on **Linux**. It also builds, passes its tests and launches on **Windows** and on **macOS**
(checked on Apple Silicon), though it has had far less use on both.

![The Write-ist home screen](docs/images/home.png)

![A screenplay open in the Write-ist editor](docs/images/editor.png)

*The editor, showing the public sample screenplay* Brick & Steel *by Stu Maschwitz.*

## Philosophy

Write-ist is the punk rock middle finger to our current cyberpunk tech overlords, who
use terms like "industry standard" to force us into tools that are out of date, poorly
maintained, slow, buggy, inflexible, grossly overpriced, and designed to squeeze every bit of
ownership away from their users, treating us more like data cattle than customers.

So, in plain terms:

- **It's free.** Not a trial, not freemium. Free.
- **It's open source**, under the MIT license. Read it, fork it, take it apart.
- **Your files are plain files you own.** A project is an ordinary folder, and a screenplay
  inside it is a [Fountain](https://fountain.io) text file. No proprietary format, no lock-in, no standard tax.
- **No account.** Nothing to sign up for, nothing to log in to, no profile kept on you.
- **No cloud.** Nothing you write leaves the machine (unless you want it to, any project folder can be saved in the cloud).
- **It runs gridless:** offline, all of it, all the time.

## Inventory

Everything below is in the app now.

**Writing**

- **A screenplay editor laid out in industry format.** You write directly on the paper: sheets
  set in Courier Prime with standard margins, scene headings, action, character cues, dialogue,
  parentheticals, transitions and dual dialogue all in their proper places. The paper is drawn
  as separate sheets with page numbers, and (MORE) / (CONT'D) where a speech runs onto the next
  page.
- **The keys you expect.** Enter and Tab move between element types, character cues capitalise
  themselves, (CONT'D) is added when a character keeps talking, and bold, italic, underline,
  undo/redo, cut, copy and paste all work.
- **It saves itself.** A couple of seconds after you stop typing, when you switch to another
  app, and when you close the project. If another program changes your script while it's open,
  Write-ist won't write over that change.
- **Autocomplete** for character cues and scene headings, from the names and locations already
  in your script.
- **Character and location lists**, built from your script. Once a name or location has been
  used a few times, autocomplete offers it and spellcheck knows it.
- **Spellcheck, on demand.** Off until you turn it on (View ▸ Spellcheck). Right-click a flagged
  word for suggestions or to add it to your dictionary. Adding a word in a character cue, or in a
  scene heading's location, also adds that name to the project's list. It runs entirely on your computer and phones nothing home.
- **Search** through the script, and jump to any match.
- **Hotkeys** (View ▸ Hotkeys, or Ctrl+K; ⌘K on a Mac): one page listing the keys that
  matter while writing. Press it again or Esc to put it away. On a Mac every key is a Mac's:
  see [On a Mac](#on-a-mac).
- **Page and word counts** along the bottom of the window, kept up to date as you type.
- **Writing goals.** A daily word goal with a streak, one-off sprints, and a thirty-day chart.

**Title page**

- **Edit Title Page** to fill in the title, credit, author, contact and the rest.
- **View Title Page** to preview it as it will print.

**Getting scripts in and out**

- **Import a Fountain file** from Open Project to start a project from a script you already
  have. Pick its type and file, and the project takes the file's name.
- **File ▸ Export As** puts every way out in one dialog:
  - **PDF**, laid out to industry format, with your title page in front. Export all pages or
    a range. A range keeps its printed page numbers, and the title page comes along when the
    range starts at page 1.
  - **Fountain**: a clean copy of the whole script to hand to someone else, with your private
    notes and cut material left out.
  - **Final Draft (.fdx)** is listed but cannot be exported yet: Export stays dimmed while it is
    chosen.

**The look**

- **A quiet animated background** behind every screen: Drift, from
  [Asciify](https://asciify.org/backgrounds?bg=drift), drawn in faint characters in the app's own
  dark colours. It drifts slowly and stirs a little where the pointer moves. The paper stays
  solid, so it never shows through what you are writing. Turn it off in Settings ▸ General ▸
  Appearance ▸ Background animation. The row under it, Background, picks the look: Drift,
  Capillary, Contour, Dune, Estuary, Etch, Field, Fluid, Mesh, Morph, Noise, Silk or Weave. Each is drawn just as quietly, and a new pick fades in at
  once. Background motion, under that, chooses Reactive (it
  follows the pointer anywhere in the window, the default) or Ambient (it moves on its own). It also stays off if your system is set to reduce motion,
  and it pauses while the window is hidden.

**Projects**

- A **Home** screen and an **Open Project** screen listing your projects.
- **Rename** or **delete** a project from its right-click menu on Open Project. You can also rename
  the project you have open, with File ▸ Rename Project or by right-clicking its name at the bottom
  left of the Editor. Deleting is recoverable: the project is moved to a `Graveyard` folder,
  never erased, and moving it back restores it.

## Use cases

- **Write a screenplay from scratch.** Create a project and start typing.
- **Bring in a script you already have.** Import a Fountain file and keep going.
- **Hand your script to someone else.** Use File ▸ Export As for a PDF of all or some of its
  pages, or a clean Fountain copy.

None of it needs a network.

## Build it yourself

There are **no packaged releases yet**, so for now Write-ist runs from source. At least you
know exactly what you are running.

You need, on every platform:

- a [Rust toolchain](https://www.rust-lang.org/tools/install)
- Node.js **22.22 or newer** (24 LTS is a safe choice) and npm. Older Node 22 releases decode
  Windows-1252 files wrongly, and the encoding tests catch it.

**On Linux**, also WebKitGTK 4.1 (on Debian or Ubuntu, `libwebkit2gtk-4.1-dev` and its
companions; the full list is in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

**On Windows**, also:

- the [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
  with the **Desktop development with C++** workload (Rust needs its linker), and
- WebView2, which Windows 10 and 11 already have.

From a fresh Windows machine, in PowerShell:

```
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

Then open a new terminal so the tools are on your `PATH`.

**On macOS** (Apple Silicon or Intel), also the Xcode Command Line Tools. Nothing else: Tauri
uses the system's own WebKit (WKWebView), so there is no WebKitGTK to install. From a fresh Mac,
in Terminal (Spotlight, ⌘ Space, "Terminal"):

```
xcode-select --install     # a dialog opens: click Install, and wait for it to finish
```

Then [Homebrew](https://brew.sh). Its installer asks for your Mac login password (nothing shows
while you type it) and ends by printing two or three "Next steps" lines that put `brew` on your
`PATH`; run them. Then:

```
brew install node@24 rustup
rustup default stable
```

`node@24` and `rustup` are keg-only, so put them on your `PATH` yourself, in `~/.zprofile`:

```
echo 'export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH"' >> ~/.zprofile
```

(`/opt/homebrew` is Apple Silicon's; on an Intel Mac it is `/usr/local`.) Open a new Terminal
window and check that `node --version` says v24 and `cargo --version` answers.

Then, from this folder:

```
npm install
npm run app          # build and launch Write-ist
```

To check your copy:

```
npm test             # the test suite
npm run typecheck    # the TypeScript type check
```

Some tests need a local corpus path (`$WRITE_IST_CORPUS`) and skip when it is absent.

## Using Write-ist on a TV

Write-ist works on a TV plugged into a Windows PC, for writing together from the couch.

- **Make the words big enough to read across the room.** Either raise Windows' own scale
  (Settings ▸ System ▸ Display ▸ Scale: 150% or more on a 1080p TV, 300% or more on a 4K
  one), or leave Windows alone and use Write-ist's **Settings ▸ Appearance ▸ Interface size**
  (100% to 200%), which grows only Write-ist. The two multiply.
- **F11 fills the screen**, with no title bar or frame. F11 again gives the window back.
  On Windows, Write-ist reopens the way you left it: full screen or not, and at the same size
  and place. Elsewhere it opens at its usual size; whether it should remember is still open.
- **When the Editor gets too narrow** for the paper and both side columns (under 1344 of
  Write-ist's pixels), the columns can fold to the screen's edges. A strip of each stays
  visible, with an icon on it. Move the pointer to that edge of the screen, or press Alt+F, to
  slide it out over the paper; it folds again a moment after the pointer moves away.
  **Settings ▸ Appearance ▸ Fold side panels** chooses when:
  - *When labels are cut off* (the default) folds them only once the panels' words would
    go past the edge (under 1268 pixels). So a 13-inch 1080p laptop at 150% (1280) keeps
    the usual desk.
  - *When they don't fit* folds them as soon as any of a column goes past the edge. Use
    this on the TV PC: settings are kept per computer, so the laptop is unaffected.
  - *Never* leaves the columns hanging past the edges, as before.
- **On the TV itself,** turn off overscan so the edges aren't cut off. The setting is called
  *Just Scan*, *Screen Fit*, *Fit to Screen* or *1:1* depending on the brand. If the TV has a
  *PC* or *Game* mode, use it for sharper text and less lag.

## On a Mac

**Which Macs.** Apple Silicon or Intel, on macOS 11 or later with Safari 16.4 or later. Write-ist
draws its window with Safari's engine. macOS 13.3 and later already have it; on macOS 11 and 12,
install the latest Safari from System Preferences ▸ Software Update first. On a Mac that is too
old, Write-ist opens a window that says what to update, rather than an empty one.

**The keys are a Mac's.** Every shortcut is on ⌘, and every hint shows the Mac's symbols (⌘K,
⇧⌘Z, ⌥⌘↩). Control and Option keep the jobs macOS gives them in any text field: ⌃A, ⌃E, ⌃K
and the rest move and delete as usual, Option types accents (⌥E then E is é), and ⌥← / ⌥→ move
a word. Where a PC uses Ctrl or Alt for something else, the Mac has:

| | On a Mac | Elsewhere |
| --- | --- | --- |
| Hotkeys page | ⌘K | Ctrl+K |
| Search | ⌘F (⌥↩ too) | Alt+Enter (Ctrl+F too) |
| Redo | ⇧⌘Z | Ctrl+Y |
| Add Comment | ⇧⌘M (⌘M minimizes the window) | Ctrl+M |
| Start / end of the script | ⌘↑ / ⌘↓ | Ctrl+Home / Ctrl+End |
| Up / down five lines | ⌥⌘↑ / ⌥⌘↓ | Ctrl+↑ / Ctrl+↓ |
| Previous / next scene | ⇧⌘, / ⇧⌘. | Ctrl+< / Ctrl+> |
| Script, Notes, Plan | ⌃1, ⌃2, ⌃3 | Alt+1, Alt+2, Alt+3 |
| Next / previous workspace | ⌃Tab / ⌃⇧Tab | Alt+→ / Alt+← |
| File, Edit, View menus | ⌃⌥F, ⌃⌥E, ⌃⌥V | Alt+F, Alt+E, Alt+V |
| Settings | ⌘, (also in the Write-ist menu) | |
| Close the project | ⌘W (from Home, it quits) | |
| Full Screen | ⌃⌘F, as in the View menu | F11 |
| Quit | ⌘Q, which saves first | |

**Documents.** The first time Write-ist opens, macOS asks whether it may use your Documents
folder, where your projects live (`~/Documents/write-ist`). If you answer Don't Allow, Home says
so; allow it later in System Settings ▸ Privacy & Security ▸ Files & Folders.

**One app for every Mac.** Write-ist for a Mac is universal: one app with both Apple Silicon and
Intel code, and macOS runs the right one. It opens 1344 wide, room for the paper and both side
columns on a 13-inch MacBook; on a smaller screen macOS fits it to the screen.

**Checked on:** macOS 27 on Apple Silicon, and as Intel code under Rosetta; in virtual machines,
macOS 12.7.6 as shipped (the window says to update Safari) and with Safari 17.6 (it runs),
macOS 13.7.4 with Safari 16.6, and macOS 14.8.7 with Safari 17.6. GitHub builds the universal
app and launches it on every pull request on macOS 15 and 26, each on Apple Silicon and Intel.

**Known gaps.** Quitting from the Dock, or logging out, saves what autosave has saved, which is
everything but the last couple of seconds of typing; ⌘Q and the close button save it all.
Function keys need Fn on a Mac keyboard.

## Early days

Write-ist is unfinished. It is early, it is being worked on, and things may change without notice. If you're
curious how it's going, [`SETUP-CHECKLIST.md`](SETUP-CHECKLIST.md) and the
[GitHub issues](https://github.com/nwilps/write-ist/issues) show where it is. The design
decisions behind the app, each with its reasons, are in [`docs/adr/`](docs/adr/). How a release
is made, and how updates work, is [`docs/RELEASING.md`](docs/RELEASING.md).

## License

[MIT](LICENSE) © Noah Wilps
