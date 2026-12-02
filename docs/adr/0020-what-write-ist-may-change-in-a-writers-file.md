# What Write-ist may change in a writer's file

> **The writer's words are theirs; the format is ours.**

That line settles a class of arguments and is the reason this ADR exists. Write-ist presents
rich text and stores plain text, so it is *constantly* transforming what the writer typed —
that is the application's whole job. What it may never do is alter the content of the work.
This ADR draws the line and makes it testable.

## The contract

1. **On first opening a file Write-ist has never seen**, it may apply the normalisations
   enumerated below, and nothing else, ever.
2. **Thereafter the file is ours.** Opening it and saving it without typing produces a
   byte-identical file on disk, forever.
3. **The import report** names every normalisation applied, once, at import. After that the
   application is silent and the writer writes.

> **Amended 2026-11-18.** The app no longer shows the import report: Noah decided the pop-up after
> an import was unnecessary. The normalisations still apply and the importer still counts them
> (`src/project/report.ts`), but the writer is not shown the list.

**Every count in the report is the number of occurrences changed** — 38 trailing spaces trimmed,
201 continuations added, 15 lines that gained a mark delimiter. Not the number of *findings* that
caused them: a mark running across four lines is one finding and four changed lines, and four is
the number the writer is told.

*Added 2026-09-18, from a defect.* The mark entry shipped counting spans, so a writer whose file
gained delimiters on fifteen lines was told "3". Nothing was wrong with the file and nothing in
the suite could see it, because no test asserted what the number meant. The convention is written
down here because it is invisible until two counts are compared and then obvious.

It follows that **a normalisation with nothing to report is absent, never zero** — already true of
the four text rules — and that a rule whose count cannot be taken is a rule that cannot honour
point 3. Blank-line placement is the live example: the change is made in the serialiser, after the
report has been assembled, so the count has to be taken by comparison rather than by the code that
does the placing.

### The enumerated normalisations

| | Why |
|---|---|
| CRLF and CR line endings to LF | One line-ending convention in the model; the corpus is LF and pinned against CRLF checkout |
| Runs of three or more newlines collapsed to two | Blank lines are not elements (ADR-0019); spacing is derived from adjacent element types — true only because no element spans a line, which [ADR-0019](0019-the-document-model-is-flat-typed-elements.md) fixes — so an extra blank has nowhere to live |
| Trailing whitespace trimmed | Invisible, and it defeats byte comparison |
| Mark nesting emitted in the declared order | Marks are a set (ADR-0019); one order must be chosen on the way out |
| Unicode normalised to **NFC** | Below |
| Missing `(CONT'D)` extensions added — **screenplay surface only** | Derived from the element sequence, so a file without them is stale rather than different — [ADR-0026](0026-contd-is-authored-not-paginated.md) |
| Blank lines are placed by the spacing table — added where it wants one, removed where it does not — **screenplay surface only** | Spacing is derived from the pair of element types either side of it ([ADR-0019](0019-the-document-model-is-flat-typed-elements.md)), so whatever blank lines the source had are not consulted. Below |
| A mark spanning several elements gains its own delimiter pair on each of them — **screenplay surface only** | A mark is read across elements and stored inside one ([ADR-0027](0027-a-mark-runs-from-its-opening-delimiter-to-the-next.md)), so each element writes its own pair — which is also the only spelling a strict Fountain reader renders |
| A file not in UTF-8 is read in the encoding it is actually in, and saved as UTF-8 | Every character is kept and only the bytes spelling them change, as with line endings. Windows-1252 decodes all 256 byte values to distinct characters, so nothing is lost; UTF-16 is recognised by its marker bytes rather than guessed |
| Leading whitespace dropped — **screenplay surface only** | Indentation is presentational: Fountain ignores it when deciding what an element is, and Write-ist displays by type. Below |

The eighth and ninth entries were added on purpose, 2026-09-18, in this file. The tenth was added 2026-10-30 and is argued below; an eleventh is the same
kind of decision, made the same way. New entries go at the **end** of the table: the prose here, and
ADR-0019 and ADR-0027, refer to entries by position, so a row inserted mid-table silently
re-points every reference below it.

**Three of the ten change what a reader sees**, and all three are screenplay-only. The
`(CONT'D)` entry is argued above. The seventh costs a writer the tight-run effect — three lines of
action with no blank between them become three paragraphs — and was admitted on measurement:
exactly one genuine instance across 2,104 action blocks in three produced screenplays. ADR-0019
records the count and the alternative that was rejected.

> **Amended 2026-11-03 (ADR-0038).** The seventh entry no longer applies to action → action or to
> centered → centered. Two such lines with no blank line between them are a *squished gap* and are
> written back with none; a blank line between them is the default gap and is kept. The entry stands
> for every other pair. Counts below are as measured when it was written.

### The seventh entry, stated in both directions

*Amended 2026-09-18.* This entry used to read *"a run of action lines with no blank between them
gains one between each"* — true, and only half of what the rule does. Write-ist does not add or
remove blank lines. **It places them**, from the pair of element types either side, and what the
source happened to have there is never consulted. Adding and removing are the same rule seen from
either end, depending on what the writer started with.

Which rows can take a blank line away is worth stating, because it is not all of them:

| Pair | A blank between them is | Why |
|---|---|---|
| Centered → Centered | **removed** | Two title cards with a blank between them become one card |
| Lyrics → Lyrics | **removed** | Both stay lyrics across a blank, since `~` forces them |
| Dialogue → Dialogue | never removed — **it cannot arise** | A blank line *ends a speech* in Fountain, so the line after it is action, and an action following dialogue is spaced by the ordinary rule |

Measured 2026-09-18: the first two remove a blank, the third keeps it, and a blank between two
action lines is kept.

**This needs no agonising, and the first line of this ADR is why.** *The writer's words are theirs;
the format is ours.* Where a blank line falls between two title cards is format. Nothing the writer
said is lost, no word count moves, and no reader of the finished script can tell. It is recorded
here because the register has to be complete, not because it is a cost.

**The list governs the first import, not every save.** Once the file is ours, point 2 makes it
byte-stable, so spacing never moves again — there is nothing to report during live writing because
nothing changes. Serialisation simply places blank lines where the table says, every time, and
gets the same answer every time.

**The eighth is the only one that changes what a reader sees for the better**, and it is the
reason it was admitted. A mark the writer opened on one line and closed several lines later
renders as literal asterisks in any tool reading Fountain strictly; written back a pair per
element it renders as the italics the writer meant, everywhere. Measured at 15 elements and
**+24 bytes in *Big Fish*, zero in the other four manuscripts** — and the only one that makes the
file more correct rather than merely more uniform.
[ADR-0027](0027-a-mark-runs-from-its-opening-delimiter-to-the-next.md) carries the argument.

**The sixth is different in kind from the first five, and that difference is the reason this
paragraph exists.** The others are invisible hygiene: line endings, whitespace, mark order,
encoding. Nothing a reader sees changes. Adding a `(CONT'D)` puts **visible words into the
script** and moves the word count. It was admitted anyway, because `(CONT'D)` is not authored —
it is fully determined by the element sequence, so a script missing one is not expressing a
preference, it is simply out of date, and every screenwriting application maintains it. The
evidence that decided it is that *Big Fish*, a reference production draft, marks 98
continuations and misses about 20. Even a careful writer does not keep this straight by hand.

It was the first entry scoped to one surface, and there are now three — the sixth, seventh and
eighth, all screenplay-only. Prose has no character cues; and because a prose paragraph is one
element holding its own line wraps ([ADR-0019](0019-the-document-model-is-flat-typed-elements.md)),
neither the blank-line rule nor the mark-delimiter rule has anything to reach there. A blank line
in Markdown is syntax rather than spacing, so prose has no spacing table to derive anything from.

*(Corrected 2026-09-18: this sentence read "the only entry scoped to one surface" while the table
above already scoped the seventh to the screenplay surface too. The table was right.)*

## The tenth entry: leading whitespace is dropped (issue #15)

*Decided 2026-10-30, by the owner, closing issue #15.* Leading whitespace in an imported
screenplay is dropped, and Write-ist saves in its own normal format. The issue had been deferred
with a working default of *preserve*; this reverses it.

**The reasons, in the owner's terms.** Writers indent in a plain text editor for one purpose, to
make Fountain look like a screenplay. Write-ist already shows it as one, so the indentation has
done its job before the file is opened. The product of the work is a PDF and not the Fountain
bytes. And import makes a copy into the bundle: the writer's original file is never altered, so nothing is lost that they cannot
go back to.

That puts it on the format side of the first line of this ADR. Fountain ignores leading
whitespace when deciding what an element is, so no element changes type, no word moves and no
count changes. It is the most visible-in-the-bytes of the invisible-in-the-script entries — it
touches 31 lines of the acceptance corpus (every parenthetical) and 7 of *Brick & Steel* — and
the import report names it, as it names every other.

- **Screenplay only.** On the prose surface indentation is authored: a verse line block keeps
  it literally ([ADR-0023](0023-the-prose-surfaces-vocabulary-and-syntax.md)), and the parser there
  is untouched.
- **The title page is the exception that proves the rule.** A continuation line *must* be
  indented for Fountain to tell it from a new `Key:`, so there the indentation is syntax, not
  presentation. The model keeps the continuation's text without it, and the serialiser writes
  one tab in front, which is what both fixtures already use. A continuation already indented by
  exactly one tab is therefore unchanged and not counted.
- **Counted per line changed**, like every entry: the lines whose indentation was removed, plus
  any title-page continuation that was not indented by exactly one tab.
- **The model carries no indent.** The `indent` field on an element is gone, not left empty:
  an attribute that is always the empty string is a claim the code does not keep.
- **The round-trip gate is unaffected for files Write-ist wrote.** Nothing it writes has leading
  whitespace outside the title page, so reopening and saving is byte-identical (point 2 of the
  contract). Only a file edited outside Write-ist to add indentation after the fact is read
  differently, and that is an outside change like any other
  ([ADR-0031](0031-outside-changes-are-handled-quietly.md)).
- **Measured:** *Brick & Steel* 3,017 → 2,886 bytes imported (was 2,901): seven element lines,
  15 bytes dropped; the five tab-indented title-page lines are unchanged. *Big Fish*: no change,
  its three indented lines are title-page tabs. The corpus's 31 four-space parentheticals are
  124 bytes, so 172,451 becomes 172,327 — computed from the count in issue #15, not measured, as
  the corpus is not in the repository.

## Unicode: NFC, and never NFKC

`é` can be stored as one character or as `e` plus a combining accent. The two are *canonically
equivalent* — identical in meaning and appearance — so converting between them is squarely on
the format side of the line above.

The forcing reason is not tidiness, it is search. Declining to normalise does not leave the
file alone; it leaves it **mixed**. The acceptance corpus is NFC today (one `é`, precomposed,
at line 3520), but macOS input methods commonly produce the decomposed form, so a writer
typing on a Mac introduces the other spelling of the same word. Find then fails on one of them
with nothing on screen to explain why. Normalising prevents a user-visible bug; refusing to
normalise causes one.

- **NFC only. Never NFKC or NFKD.** The compatibility forms rewrite `ﬁ` to `fi`, `½` to `1/2`
  and full-width to half-width. Those change the writer's characters and are excluded by name,
  because the function is one keystroke away from the right one.
- **Applied at import *and* at input.** Normalising only on the way in lets the platform
  reintroduce the other form on every keystroke. Everything entering the model is normalised,
  from any source, so every file Write-ist writes is uniformly NFC.

## The acceptance test this replaces

ADR-0004 makes round-trip *the* acceptance test. The gate at `nwilps/write-ist-ng@3812312`
is weaker than that ADR's words in two ways the Phase 2 review found: **it never writes a
file**, so it compares two in-memory strings and cannot see an encoding-level difference, and
it reports `b.length` — JavaScript characters, not bytes — which is the whole of the
170,679 / 170,682 confusion.

> **Built, 2026-09-16.** The gate lives in `test/screenplay/` and the pipeline in
> `src/screenplay/`, with bytes at both ends — `importScreenplay` takes a `Uint8Array` and
> `exportScreenplay` returns one, so neither can repeat the character-count mistake below. The
> corpus numbers it pins are in [ADR-0004](0004-fountain-is-the-source-of-truth.md): 170,682 on
> disk, 170,642 after the four text normalisations, 172,451 after all of them. The eighth entry
> added 2026-09-18 does not move that figure: the corpus has no mark spanning more than one
> element, so there is nothing for it to re-spell.

**The gate moves into this repo and writes a real file.** It asserts *fidelity* on first
import — source in, enumerated normalisations applied, bytes compared — and *idempotence*
thereafter, on a file the application itself wrote. A fixture in NFD is added, which must come
back NFC, so the Unicode rule has a test that can fail; `docs/STANDARDS.md` already holds that
a rule with no failing test is a preference.

## Considered options

- **Preserve leading whitespace** (the interim default, built first). Rejected 2026-10-30: it
  made indentation a property carried on every element only so it could be written back, and left
  two semantically identical files byte-different forever, to protect a layout aid the application
  has already made redundant.

- **Change nothing, ever.** The cleanest promise and it fails on the first real file: the
  acceptance corpus contains two stray double-blank lines that a model without blank-line
  elements cannot hold. Write-ist would have to refuse to open the manuscript it was built for.
- **Compare meaning rather than bytes** — parse both sides and compare models. Rejected: it is
  blind to exactly the class of defect ADR-0008 exists for, where the file on disk stops saying
  what the application thinks it says.
- **Buffer-first, which preserves unrecognised text for free.** The one genuine advantage of
  the design ADR-0019 rejected: text that is never parsed cannot be lost. Answered by the
  parser rules below rather than by reopening the model.

## Consequences

- **The parser's guess may be wrong about the element. It may never be wrong about the bytes.**
  This is the rule that makes model-first safe. Fountain has no unparseable text — its spec
  makes Action the catch-all, so any paragraph matching nothing else *is* action — which means
  a misread line is a visible, one-second fix for the writer, while a silently re-spaced line
  is invisible. Guessing is permitted; mutating is not.
- **A passthrough element exists on the prose surface and not on the screenplay surface.**
  ADR-0011 has Write-ist specifying its own *subset* of Pandoc Markdown, so Markdown outside
  that subset genuinely exists — tables, definition lists, raw HTML. Such a construct is kept as an
  exact, untouched copy of its own text and written back byte-for-byte. ADR-0008 rule 4 is the
  governing precedent: report and keep, never discard silently. Fountain needs no such
  mechanism, and giving it one would be a second path for a case that cannot occur.
- **Forced element markers are emitted only where the text would otherwise parse as something
  else**, and every marker already in a file is preserved untouched. The acceptance corpus is
  maximally forced — `!` on every action line, `.` on every heading — so it stays that way
  while new lines are written clean, and the file becomes mixed. That is accepted: the
  alternatives are rewriting the writer's file wholesale or making every file Write-ist touches
  louder than a stranger needs it to be, and ADR-0003 says a stranger has to be able to read it.
- **Smart quotes are format, and therefore ours — but they are *visible* format, and therefore
  a setting.** Off by default on the screenplay surface, on by default on the prose surface,
  and switchable on both. This is the one place the principle at the top of this file meets
  something the writer will actually see happen as they type, which is why it gets a control
  when Unicode normalisation does not.
- **Pagination never writes to the manuscript.** Recorded in full in ADR-0024; it belongs to
  this contract, because `(MORE)` and `CONT'D` are the largest body of text the application
  could be tempted to insert into a writer's file.

> **Amended 2026-12-02 (pre-MVP trust fixes).** *Capitals are the editor's, and cycling a line's
> type never changes the writing.* A scene heading, cue or transition is still capitals in the text —
> what is saved is what is shown, and the file is unchanged — but the writer's own casing is now kept
> on the element while the line is one of those types (`casing`, `src/screenplay/maintenance.ts`), and
> given back when it leaves them: `Mary makes toast.` tabbed to a cue reads `MARY MAKES TOAST.`, and
> tabbed on to action reads `Mary makes toast.` again. The casing lives while the project is open and
> is never written anywhere; a line that comes off the disk in capitals stays in them. Before this, a
> line tabbed through a cue stayed in capitals for good — the editor changing the writer's words,
> which the line at the top of this file forbids.
>
> *A cue with no speech directly under it is written forced* (`@MARY`). One typed and saved before its
> dialogue reopened as action. This is the "forced only where it would otherwise parse as something
> else" rule above, applied to a case the serialiser had missed; a cue read from a file always has its
> speech below it or its `@` already, so no file's bytes move.
