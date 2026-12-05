# Write-ist

A fully local writing application. A project is created as a *format* (a Feature, say, or one day
a Novel) and opens onto an editing *surface* tuned to it, with planning *workspaces*
alongside.

This file is a glossary and nothing else. Decisions live in [`docs/adr/`](docs/adr/).

## Language

### The work

**Project**:
A single work the user creates and opens, together with everything known about it. One
format, one surface, one or more drafts.
_Avoid_: document, file

**Draft**:
A numbered state of the work. A draft is either **open** — written in, and not yet locked — or
locked. Several may be open at once: the trunk's, and one on each branch; the writer writes in
one of them at a time and moves between them from the Draft Tree. Work continues into an open
draft rather than reopening a locked one, so a locked draft is only ever read — never restored
over live work. A draft's name is simple, and the Draft Tree, not the name, shows where it came
from. A name is a draft number on the trunk (1, 2, 3), optionally a revision of it, `.1` to `.99`
(1.1, 1.99); then, on a branch, letters, counted without end as a spreadsheet counts its
columns (a … z, aa … az, ba … zz, aaa); then optionally a revision on the branch, `.1` to `.99`:
`1`, `1.99`, `2a`, `2a.1`, `1.1a`, `2aa`, `2aaa.1`. The number with its revision is the *base*
the letters are on, and each base has its own letters. Names sort as a person counts them: 1.9
before 1.10, 2z before 2aa. An older project's `2a-2` still reads, but no hyphen is minted now
(ADR-0002, amended 2026-11-26 and, last, 2026-11-29).
_Avoid_: snapshot, version, pass, copy, Draft as the name of a workspace (that is the Editor)

**Open draft**:
A draft that is written in and has not been locked: the trunk's (`manuscript.fountain`) or a
branch's (`manuscript 2a.fountain`). It stays open until the writer locks it, and locking does
not close it — the locked copy is taken aside and the writer goes on in the same open draft.
Before its first lock it is called by the name that lock will give it (Draft 1, Draft 2b). The
**draft pill** at the foot of the desk, directly above the project's name (since 2026-12-04), names the draft on the paper: a locked one with a lock, an
open one with a question mark and the name its next lock takes by default — the bare name, `1.1`,
with the full words (*Open draft, will lock as Draft 1.1*) for a screen reader and the tooltip
(ADR-0002, amended 2026-12-03).
_Avoid_: in-progress draft (one of several now), working copy, current draft

**Trunk**:
The line of plain-numbered drafts, 1, 2, 3, and its open draft. Every project has one.
Writer-facing words say "Draft 3", never "trunk".
_Avoid_: main, mainline, master

**Branch**:
A line of drafts departing from a locked draft, named for the base that draft sits on and the
next free letters — 2a from 2, then 2b from 2, 2a or 2a.1 alike; after 2z, 2aa; 1.1a from 1.1 and
1.1b from 1.1a — with its own open draft and revisions (2a.1, up to 2a.99). Its New Draft is the
next free letters too: 2a, 2a.1, then 2b, still on the same branch and the same open draft, never
2a-2 or 3a. Which draft a branch came from is kept in `drafts.md` (*Branched from:*), and what a
branch's new draft follows (*Follows:*); an older branch with neither is read from its name.
Made by *Branch from here* on a locked draft; making one never locks or disturbs any other open draft. Writer-facing
words say "Draft 2a", never "branch".
_Avoid_: fork, copy, alternate

**Lock**:
Declaring a draft finished. Locking is permanent and archival: a copy of the open draft's
manuscript, comments and all, is taken aside under its name and never changes again; the rest
of the sidecar is project-level and does not freeze (ADR-0014). At the moment of locking — never
at the start of a draft — the writer says what this lock is: a *revision* (1.1 after 1) or a new
*draft* (2 after 1.1; 2b after 2a.1 on a branch). The first lock on a line has only one name, so
nothing is asked, and after a .99 there is no revision, so only New Draft is offered. Locking
is the only thing that mints a number.
_Avoid_: publish, finalise, freeze, commit, save

**Undo/redo**:
A session-level stack of edits the writer can walk backwards and forwards. It is not durable
and not history: closing the project ends it. Distinct from a draft, which is durable and
deliberate, and from autosave, which is neither. **Add to Dictionary** is a step in it too, in
order with the typing around it, though it changes no text: undoing it takes back the word and
any name it put on a list.
_Avoid_: history, versions, rollback

**Autosave**:
Writing the open draft being written in to disk without the writer asking — a couple of seconds after they
stop typing, when they switch away, and when they close the project. Autosave preserves the
present; it never creates a draft and never appears in history. It never writes over a file that
something else has changed since Write-ist last touched it: if the writer has typed too, it keeps
both (ADR-0028).
_Avoid_: save, checkpoint, snapshot, backup

**Import**:
Bringing a script Write-ist has never seen into a new project, from the Import dialog on Open
Project. The script is copied into a new bundle with the name the writer typed, or, left blank, named
for its title page's Title, or for its file when there is none, and saved at once, with the enumerated normalisations of ADR-0020 applied; the file it came from is never touched. Opening a
project Write-ist already holds is not an import.
_Avoid_: open (that is a project Write-ist already holds), convert, load

**Chain**:
The sequence of locked drafts leading to the open draft being written in — 1, 2 and 2a are on
it while 2a's open draft is being written, leaving 3 and 4 set aside. Membership is computed
from where work is happening now, never stored on a draft, so moving to another open draft, or
branching from a different locked draft, redraws the chain without renaming or rewriting
anything.
_Avoid_: line (that is a line of text, and pagination needs the word), branch (that is one
line of drafts, not the run to the one being written), mainline, path, history

**Set aside**:
A locked draft that is not on the chain of the open draft being written in. Being set aside is
a relationship to present work, not a verdict on the draft and not a permanent state — moving
to an open draft whose chain runs through it makes it current, and sets aside whatever chain
was running before.
_Avoid_: superseded, abandoned, deprecated, obsolete, dead

**Revision**:
A locked draft that continues the same draft number — 1.1 after 1, 2b.1 after 2b — up to .99,
after which only a new draft can follow. A revision is what the
writer chooses when the changes since the last lock were not large enough to be a new draft.
That judgement is the writer's, never the app's.
_Avoid_: minor version, patch, point release

**Manuscript**:
The authored text of a draft — the thing the writer types into, and the only artifact that
survives the app disappearing. Plain text. A screenplay's is one file; a novel's will be its
chapter files and their **chapter order list** ([ADR-0047](docs/adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md)).
_Avoid_: script, copy, body

**Dual dialogue**:
Two touching speeches set side by side. The second speech's character cue carries a `^` in the
file; on the paper the `^` is never shown and the speeches are drawn in two columns
([ADR-0037](docs/adr/0037-dual-dialogue-is-two-columns-drawn-from-the-flat-sequence.md)). A
speech is a cue and the parentheticals and dialogue directly after it.
_Avoid_: split dialogue, simultaneous dialogue

**Sidecar**:
Everything in a bundle that is not the work itself: comments, notes, plan cards, log entries,
project metadata. Most of it sits in its own files; a comment is the exception, stored inline
in the manuscript file so that it cannot come adrift from the text it is about. The writer's own words in it come back as readable documents if the app is
gone; the app's bookkeeping around them is plain structured text. Only the part of it that
*anchors* into a manuscript freezes when a draft locks; the rest is project-level and there
is one of it per project.
_Avoid_: metadata, database, index

**Comment**:
Something the writer says about a place in the manuscript, anchored to the span it was left
on and shown beside the text as a floating card. Its remark is stored inside the opening
delimiter, so the remark and the span it is about are one construct and deleting the span
takes the remark with it. Its text is stored inline in the manuscript
file, delimited in band and matched by id — but it is not part of the work: it is stripped
before pagination, before word and page counts, and before export, and the writer never sees
its syntax. A comment anchors, so it belongs to one draft and freezes with it. *Resolving* a
comment deletes it and keeps the words it was about (ADR-0018, amended 2026-11-25).
*Hiding* the comments (View ▸ Comments, 2026-12-05) takes every card and connector line off the
screen at once and changes nothing else: the tint on each comment's words stays, to show where the
comments are, the comments stay in the file, and the counts are as they were (ADR-0046, amended
2026-12-05, and its note of the same day).
_Avoid_: note (that anchors to nothing), annotation, highlight, work marker

**Search command**:
A short prefix and a colon typed at the start of Search's box, so the rest is searched one way
only: `pg: 23` goes to page 23, `ac:` searches action lines, `di:` dialogue, `sc:` scene headings,
`by: NAME` the dialogue one character speaks, `cm:` the comments' remarks. `pg:` and `cm:` are the
Editor's, for every surface; the rest are the screenplay surface's. Anything else, colons included,
is searched as plain words (ADR-0046, amended 2026-12-05). `ch:` is kept for prose's chapters
([`docs/PROSE.md`](docs/PROSE.md)).
_Avoid_: filter, operator, slash command

**Bundle**:
The on-disk form of a project — a folder holding the manuscript and its sidecar, rather
than a single file. (For a novel the manuscript is many chapter files, [ADR-0047](docs/adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md).) Everything in a bundle is text; it never holds images or other binary
files.
_Avoid_: package, archive, container

**Project id**:
The identifier a bundle carries for itself, minted when the project is created and never
changed. It says *which* project a bundle is; it never says where the bundle lives, and a
bundle never records its own location. Duplicating a project in the app mints a fresh one, so
the copy is a new project from that moment.
_Avoid_: project identity, uuid, key, path

**Graveyard**:
Where deleted projects go: the folder `Graveyard` inside the default location
(`~/Documents/write-ist/`). Deleting a project moves its bundle there whole and unchanged, and
the writer brings it back with Recover in Settings ▸ Graveyard (or by moving the folder back out).
It is not a project and is never listed as one, and no project may take its name (ADR-0044).
**Exile**, in Settings ▸ Graveyard, is the one permanent delete: it erases a single project in the
Graveyard after a confirm. The ledger keeps that project's days (ADR-0017). The names come from
Magic: The Gathering.
A `Deleted Projects` folder, the Graveyard's former name, is moved into it.
_Avoid_: Deleted Projects, deleted folder, trash, bin, recycle bin, archive (nothing here is
emptied or packed)

**Registry**:
The record Write-ist keeps outside every bundle, holding pointers to the bundles the writer
has moved out of the default location. It never holds any of the writer's work, so losing it
costs some re-pointing and never a word. The writer never sees or manages it; they
occasionally re-point a project they moved. The ledger and the app's preferences sit outside
every bundle too, each in its own file; neither is part of the registry.
_Avoid_: database, store, cache, index (that is the project-level index, inside a bundle)

**Ledger**:
The append-only record of what the writer produced each day — words and pages per project, and
how long each session lasted, dated by the writer's local **Day ends at**. It sits outside every bundle and spans all of them, because it
is a record of the writer's days rather than a property of any one work, and it outlives a
project that is deleted. It holds no work: losing it costs a chart, never a word.
_Avoid_: log (that is the Log workspace), history, metrics (that is the view of it), analytics,
event log

### The editing model

**Surface**:
An editing engine: one element vocabulary, one set of layout rules. Expensive and
deliberately few — screenplay and prose.
_Avoid_: editor, mode, view, engine

**Format**:
What the user picks at New Project — a label plus defaults, running on a surface. Feature,
Episode and Short Film are the screenplay formats. Novel, Short Story, Novella, Flash Fiction and
Poem are the prose formats, shown dimmed at New Project until the prose surface exists
(`FORMATS` and `COMING_FORMATS`, `src/project/marker.ts`). Formats set defaults, never
restrictions.
_Avoid_: project type, template, genre, document type
(The New Project dialog's field is labelled *Project type*, in the home design's words, ADR-0042. The word stays out of code and prose.)

**Manifest**:
The data that declares a format or a workspace to the shell — what it is called, what it
runs on or where it sits in the workspace bar, and what it defaults to. A manifest is data, never a branch in code.
_Avoid_: config, schema, descriptor, definition

**Element**:
A unit of the manuscript that a surface recognises — scene heading, action, character,
dialogue. The element vocabulary belongs to the surface, never to the format. Elements form
a flat sequence and never contain one another; everything that looks like nesting — a scene,
a chapter, a part — is a *range* computed from the sequence.

**This is narrower than the screenwriting sense of the word, and the two are easy to confuse.**
In Final Draft and in ordinary talk, a speech of four lines is *one* Dialogue element. Here it is
**four** elements, because no element spans more than one line (ADR-0019) — they are written back
without blank lines between them because the spacing table says so, not because they are one
thing. Say **speech** for the screenwriting sense; it is the run of dialogue under one character
cue, and it is a range over elements like a scene is.
_Avoid_: node, block, token, line; element for a whole speech (say speech)

**Mark**:
Inline formatting carried on a span of text — italic, bold, underline, small caps. Marks are
a *set*, not a tree: two marks over the same characters have no order, so the order they are
written in is chosen by the serialiser rather than remembered from the file. A mark is **read**
across elements — an opening delimiter finds its partner on a later line, and every element
between them carries the mark — but it is **stored and written inside one element**, which is why
a run of italic dialogue is written back with a delimiter pair on each of its lines. Anything
carrying an id is exempt, which is why a comment may nest and cross and bold may not.
_Avoid_: style, formatting, span, decoration

**Synopsis**:
A line the writer authors summarising the scene that follows, stored in the manuscript on
Fountain's standard `=`. Authored, unlike everything else the scene list shows, which is
derived from the text.
_Avoid_: summary, logline, description, note

**Tag**:
One open `name: value` line the writer may put on a scene, carrying whatever single axis
that writer has adopted — storyline, POV, status. Deliberately not a schema: writers adopt
one axis wholesale, and different writers adopt different ones.
_Avoid_: field, property, attribute, label, category

**Name list**:
The **character list** or the **location list** of a project (Edit ▸ Character List, Location
List): every character a cue names and every place a scene heading names, **from its first
use**, plus any the writer added by hand, minus any they removed. Autocomplete offers what is on
it. **Remove** deletes a name from its list; the uses already in the script never put it back,
but typing it as a new cue or heading does, as soon as the caret leaves the line (no counting). What was added and removed by hand is the one piece
of the lists that is stored (`names.txt` in the bundle). The lists are kept by the toolbox
(`toolbox.names`), so any workspace can read them; the Editor feeds them (ADR-0046). The lists
have nothing to do with spellcheck or the dictionary. A **whole scene heading** is never on the
location list. Autocomplete shows at most three choices, the first lit.
_Avoid_: confirmed name, approved name, known name, hidden name

**Whole scene heading**:
A scene heading that is a heading in its own right and names no place: standalone (no `INT.` or
`EXT.`), and either ending with a colon (`LATER:`, `MONTAGE:`) or only a time of day (`LATER`).
`LATER` and `LATER:` are the same. It is a scene in *Jump to*, it is not on the location list, and
autocomplete offers it whole at the start of a heading. It has no list in the Edit menu
(ADR-0046, amended 2026-12-02).
_Avoid_: transition heading, standalone location, slug

**Boneyard**:
Text the writer has taken out of the screenplay without deleting it, wrapped in Fountain's
`/* */`. It is in the file and absent from everything computed off the manuscript — the page
count, the word count, the export. Shown collapsed, expandable in place.
_Avoid_: comment (that is a remark *about* text), cut, omitted, deleted

**Passthrough**:
A block of Pandoc Markdown outside the subset Write-ist specifies, kept as an exact copy of
its own text and written back unchanged. It exists on the prose surface only: Fountain has
no unrecognisable text, because anything matching nothing else is action.
_Avoid_: unknown, raw, unparsed, fallback

**Extension**:
A qualifier written on a character cue, in parentheses, saying something about how the line is
delivered or that the speaker has not changed — `(V.O.)`, `(O.S.)`, `(CONT'D)`. It is part of
the **element**, not a separate one, and specifically not a *parenthetical*: `EDWARD (V.O.)
(CONT'D)` is one cue carrying two extensions. The distinction is the easiest mis-parse in
Fountain, because on the page they look identical.

Extensions divide, and the divide decides who may write them. `(V.O.)` and `(O.S.)` are
**authored** — whether a line is voice-over or off-screen is a judgement only the writer can
make, and the app never adds or removes one. `(CONT'D)` is **derived**: it follows entirely
from the element sequence, so the app maintains it and a writer who does not want it turns the
behaviour off rather than deleting instances.
_Avoid_: parenthetical (that is its own element, on its own line), modifier, qualifier, tag

**Scene**:
Screenplay-surface vocabulary: the range from one scene heading to the next. A scene is a
range of elements, not a single element — so anchoring to one means anchoring to a span.
A continuous dramatic beat that crosses locations is several scenes, because each new
location needs its own heading. Prose has no scenes: a novel's structure is parts and
chapters.
_Avoid_: slug, slugline (those name the heading, not the range), beat unqualified

**Speech**:
Screenplay-surface vocabulary: a character cue and everything under it until the next blank
line — the dialogue and parentheticals one character says in one go. Like a scene, it is a
*range* over elements rather than an element, which is the distinction the **Element** entry
warns about: a four-line speech is four elements. It is the one range Fountain marks in the
file rather than leaving to be computed, because a blank line ends it, and it is therefore
where a mark's lookahead stops ([ADR-0027](docs/adr/0027-a-mark-runs-from-its-opening-delimiter-to-the-next.md)).
_Avoid_: dialogue (that is one element inside a speech), block, paragraph, line

**Chapter**:
Prose-surface vocabulary: the range from one chapter heading to the next. Chapters, grouped
into optional parts, are the whole of a prose manuscript's structure. In a novel each chapter is
also its own file, shown with the others as one long scroll ([ADR-0047](docs/adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md);
[`docs/PROSE.md`](docs/PROSE.md)).
_Avoid_: section, scene

**Chapter order list**:
The plain-text file that says in what order a novel's chapter files are read. It is part of the
manuscript, not the sidecar: written as safely as the chapters and locked with them. Moving or
inserting a chapter changes one line of it; a chapter's file name never changes
([ADR-0047](docs/adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md)). Its exact syntax is not decided.
_Avoid_: manifest (that declares a format or a workspace), table of contents (that is what the
writer sees), index

**Scene break**:
A typographic mark inside a prose chapter signalling a jump in time or place. It is a real
element of the manuscript, so it survives print and export, but it is not a boundary of
anything: prose has no scenes.
_Avoid_: scene divider, section break

**Page**:
A unit of paginated output, computed from the manuscript by our own pagination engine, for
the screen and the export alike. Always a fact, never authored, and never read back off what
the screen happens to have drawn. For screenplay it is semantic — roughly one minute of
screen time — so a page count is a claim about the work, not a display detail.
_Avoid_: sheet, leaf, screen

**Paper**:
The visual sheet in the editor on which the writer types the screenplay — its shape, size,
color and margins, and where text sits on it. It is how the manuscript looks, not a measure of
it: a **Page** is the counted fact, the Paper is the surface the writer sees.
For prose the paper will look like a printed book's, not an industry-format sheet
([ADR-0047](docs/adr/0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md)).
_Avoid_: canvas, sheet, page (that is the counted unit)

**Context menu**:
The menu that opens where the writer right-clicks the paper (or at the caret, from the Menu key). It
is Write-ist's own, drawn from the same list as File, Edit and View, and its items are the command
table's entries that carry a `context` (ADR-0039). The webview's own right-click menu is never shown on
the paper. On the Open Project screen a project row has one too — Edit Project Details and Delete
Project, for the row right-clicked (ADR-0044). The project name pill in the Editor has none: a click on
it opens Edit Project Details.
_Avoid_: popup

**Spacing table**:
The one table of how many blank lines the paper and the PDF leave between two adjacent elements,
keyed by the pair of element types (the one above, the one below), with whether the writer may
squish the gap. It is presentation, and lives beside the horizontal geometry (`geometry.ts`).
The Fountain file's own blank-line rule is separate: however many lines the table leaves, the
file writes one blank line (ADR-0038).
_Avoid_: blank-line table (that is the file's rule, ADR-0019), line spacing, margins

**Gap**:
The space between two adjacent elements on the paper, in blank lines. It is not a line and not an
element: the writer cannot select it. Its default is the spacing table's.
_Avoid_: blank line (a line in the file), empty paragraph, spacer

**Squished gap**:
A gap taken down to nothing by the writer, where the spacing table allows it (action then action,
centered then centered). Held as a flag on the lower element; in the file it is two lines with no
blank line between them. Backspace at the start of the lower element makes one, and Enter at the
end of the upper element restores the default gap.
_Avoid_: tight run (the file's look of it), merged, collapsed

**Target**:
A page number the writer authors on a plan card, stating where they intend something to
land. A target is an intention; a page is a fact. Comparing the two is the point of the Plan
workspace, which is why they never share a word.
_Avoid_: planned page, estimated page, goal (a **Daily goal** is a number of words a day, set per project
and kept by the app — a target is a page the writer places by hand)

**Shell**:
The application frame that hosts the workspaces and the workspace bar without knowing what
any workspace is. The surface runs inside the Editor workspace.
_Avoid_: app, chrome, frame, layout

**Workspace**:
A full screen the writer switches to, one at a time. The Editor, where the open drafts are
written, is a workspace like any other. Notes, Plan, Log, Outline and Characters
are candidates rather than a fixed set: the set is open, and new workspaces are added as
they prove useful. Each declares itself to the shell through a manifest, and is given a
*toolbox*.
_Avoid_: panel, pane, tab, tool, sidebar, view

**Toolbox**:
The one versioned object a workspace is given when it is mounted, through which it reaches
everything the application already does — its own files, the writer's place, spellcheck, the
pills, hotkeys, settings, menus and dialogs, the name lists and the *Jump to* list — and nothing
else (ADR-0045, ADR-0046). Every workspace, the Editor included, uses it alone. A public contract: calls
are added freely and removed or renamed only by a dated amendment. `docs/WORKSPACES.md` is the guide.
_Avoid_: API, SDK, context, plugin host, services

**Writer's place**:
Where the writer was in a workspace of a project — the caret in each draft, the open notes and
each note's caret and scroll, the Plan's scroll — so leaving and coming back puts them there.
Kept in app data, never in the project, and never the writer's work: losing it costs a scroll,
never a word. Kept only after the writer rests or leaves, and only when it moved.
_Avoid_: cursor position, session state, bookmark

**Place store**:
The one file every workspace's places are kept in, `workspace-places.txt`, reached only through
the toolbox's place memory (`toolbox.memory`), each workspace scoped to its own (ADR-0045, amended
2026-11-30). The Editor's older `places.txt` is read until its places are carried over, and never
written.
_Avoid_: places file, cache, second store

**Editor**:
The workspace the open drafts are written in, and a locked one read, running the project's
surface. A workspace like any other, not a frame around the others.
_Avoid_: Draft, draft view, writing mode

**Manuscript session**:
A project's manuscript open for writing, with no window: it holds the editing state and works out
everything drawn from it (layout, seams between sheets, name lists, counts), and it decides
saving, leaving and changes to the name lists. The Editor draws what it says. Not the *editing session*
in `src/project/save.ts`, which is only the save routine's memory of the disk and sits inside it.
_Avoid_: controller, store

**Draft desk**:
What decides which draft is on the paper — an open draft written in, or a locked one read with the
open one waiting — and every move between them: reading a locked draft, moving to another open
draft, branching, locking. It has no window; the Editor is its paper. A move that fails leaves the
writer where they were, and the project opens there next time.
_Avoid_: draft manager, draft switcher, draft controller

**Safe save**:
The one routine every file the writer writes in is saved by — the open draft and each workspace's
own files alike: read the file first, load a change made elsewhere or keep both, then replace the
file whole, never over one it could not read (ADR-0008, ADR-0028, ADR-0031). Each kind of file
says only what it holds.
_Avoid_: save engine, writer, persistence, second save routine

**Workspace bar**:
The floating bar at the top of the screen listing the workspaces a project shows, in order.
A format sets the default selection; the writer can add or remove any workspace the app
offers. It is persistent: workspaces stay in it as standing options rather than being opened and closed
like tabs. The writer reaches a workspace from the bar, by its keybinding, or by stepping
left and right through the bar's order.
_Avoid_: tab bar, toolbar, dock, menu

### The planning workspaces

**Plan card**:
Something the writer intends to happen, placed on the Plan grid at a target and given a
target length. A card exists only in Plan: it names no part of the manuscript, and nothing
in the manuscript creates one.
_Avoid_: scene card, beat card, index card, tile

**Lane**:
One of the rows a plan card sits in. Lanes keep cards from overlapping; which lane a card
is in carries no meaning.
_Avoid_: row, track, swimlane

**Structure sheet**:
A named set of structure beats — Save the Cat, the Hero's Journey — held as fractions of the
whole, so a sheet keeps its shape at any length.
_Avoid_: template, framework, paradigm

**Structure beat**:
One position on a structure sheet: a moment at a single fraction, or a span between two.
Always said in full; a bare "beat" names nothing here.
_Avoid_: beat unqualified, plot point

**Band**:
A group of structure beats belonging to one frame of thinking. Sheets stack band by band,
so one sheet's beats are never fragmented by another's.
_Avoid_: row, group, layer

**Push**:
A named stretch of days in the Log that tasks are worked against, reporting the pace needed
to clear them. A deadline is a push with nothing in it yet.
_Avoid_: milestone, deadline (that is a push, not a second thing), goal unqualified (say **Daily goal**
for the words-a-day figure), sprint (a **Sprint** is a one-time word target with no days in it; a push is
days of tasks, and the two share nothing but a word the Log's author reached for first)

### Writing goals

Three words for the figures the writer sets to keep themselves writing (ADR-0040). They are about
*words*, never pages, and they are the app's pacing — not the Log's. They do not share a word with the
planning workspaces' **Push** or **Target**, which is why those entries tell you to say *Daily goal* and
*Sprint* here.

**Words written**:
Words added minus words cut, over a day or over a sprint, and never shown below zero. Only what the
writer changes counts: opening a project, loading a version another program wrote, and moving text
(a cut and the same words pasted back) add nothing. It is held signed underneath — cutting 40 words and
pasting them elsewhere is −40 and then 0 — and clamped to zero where it is read.
_Avoid_: word count (that is the manuscript's total, in the counts pill), productivity, output

**Daily goal**:
A number of words to write each day, set **per project** and stored in that project's `goals.md`, so it
travels with the script. The writer chooses which weekdays count, any subset of Monday to Sunday, all
seven to begin with, and may turn the goal off. A day that does not count neither breaks a streak nor
extends one. The Goal pill shows it as `320 / 500` for as long as it is active, met or not, and past
it as `620 / 500`; its tooltip and spoken name say *Today's goal: 320 of 500 words* (2026-12-03: the
word "today" came off the pill to free room in the row).
_Avoid_: target (that is a plan card's page), quota, push (that is the Log's), objective

**Streak**:
The run of consecutive counted days on which the daily goal was met, counted back from today. Today,
until it is over, can only help: a counted day not yet met is in progress, not missed. It is read from the
goal the project has now, so changing the goal changes the history's reading. The best streak is the
longest such run on record.
_Avoid_: chain (that is the run of locked drafts), run, combo

**Sprint**:
A one-time word target the writer sets on the spot — at least 50, offered at 500 — and counted in words
written from the moment it starts. No timer and no history: reaching its target ends it, the writer may
end it sooner, and it is gone when the project closes. While one runs it takes the Goal pill's place,
as `210 / 500` in orange (`--colour-goal-sprint`), the tooltip and spoken name saying *Sprint: 210 of
500 words* (2026-12-03: the word "sprint" came off the pill; the colour tells it from the day's goal).
_Avoid_: push (that is days of tasks in the Log), challenge, session, timer

**Day ends at**:
Where one of the writer's days stops and the next begins, in their own time zone — midnight until the
app has a setting for it. It is the app's, one for every project, and it is the one day the app knows:
the goals and the ledger both date by it. Old ledger lines dated in UTC are kept as written (ADR-0041).
_Avoid_: rollover, reset time, midnight (it is only midnight by default)

### Integrity

**Anchor**:
A reference from sidecar data to a place in the manuscript. An anchor must exist on both
sides, or be derivable from the manuscript's content — an identifier held only by the
sidecar is not an anchor. Anchors are scoped to a draft: the same anchor in two drafts
refers to two different places. In v2 exactly one thing anchors: a comment. Everything else
is either derived from the manuscript or stored inside it.
_Avoid_: link, reference, pointer, id

**Element identity**:
The handle the editor holds on an element while the project is open, so that it can redraw
incrementally and hold a comment card still while text above it changes. It is created on
parse, it dies when the project closes, and it is never written to a file. It is not an
*anchor* and the two must not be confused.
_Avoid_: id, element id, node id, key

**Round-trip**:
Parsing a manuscript into elements and serialising it back, with the result identical to
what was read — compared as *bytes on disk*, not as characters in memory. The acceptance test
for any document model. It holds in two strengths: on a file Write-ist has never seen, the
result equals the source after an enumerated list of normalisations and nothing else; on a
file Write-ist itself wrote, the result is identical, always.
_Avoid_: parse cycle, reparse, import/export

### The prior work

Three names for three things that already exist, all of them finished and none of them edited any
more. They are read as references, never as code to carry forward.

**v1**:
The shipped application, built in Tauri and React, that produced a complete feature screenplay. It
is the bar v2 has to clear and the reason v2 exists: its parse and serialise engine was not good
enough, its editor was slow and locked to single lines, and it had no undo. **Reference it for the
shape and flow of the screens around the editor — its home screen and its open-project screen — and
never for how it edits.**
_Avoid_: the old app, legacy, the first version

**Spike**:
The editor experiment in `nwilps/write-ist-ng`, under `spike/`. Built to answer one technical
question — model-first or buffer-first — and it answered it, at 3,457 blocks, with the corpus
round-tripping ([ADR-0019](docs/adr/0019-the-document-model-is-flat-typed-elements.md)). Its output
is knowledge, not code. **It is the reference for the page itself** — the manuscript surface the
writer types on, centred on its dark ground — and for the palette
([ADR-0030](docs/adr/0030-look-is-data-two-typefaces-and-no-styling-value-in-code.md)).
_Avoid_: prototype (that is the next entry), experiment, proof of concept

**Prototype**:
The mockups in the same repository, `plan.html` — built to see what the application should feel
like rather than to answer a technical question, and reviewed in
`docs/reviews/2026-09-11-prototype-review.md`. It holds Plan, the Log and a Draft mockup, and with
them the application's furniture: a workspace bar of numbered tabs, panels, an inspector.
**It is the reference for everything outside the page** — v1 elevated, which is the direction
chosen.
_Avoid_: spike (that is the entry above), mockup when the Plan and Log ones are meant

**The line between them is the edge of the page.** The spike drew the page; the prototype drew the
application around it. An Editor built from both takes its manuscript surface from one and its
furniture from the other, which is why a reference names which.

Both live in one repository, which is why a reference names the path rather than the nickname. A
session told to "follow the prototype" for the Editor could reasonably open the Plan mockup and copy
the wrong thing.
