# Write-ist

A fully local, offline writing application. See [`README.md`](README.md) for the shape of the
project and [`docs/PLANNING.md`](docs/PLANNING.md) for the v1 post-mortem. Open questions are
GitHub Issues, never a doc.

**Status: v2. Slice 1 is done (#37); Slice 2 (#86) is done.** A short summary —
`SETUP-CHECKLIST.md` Phase 5 is the detailed record, and wins where the two disagree.

- **Built:** the document model (**bytes on disk ↔ a flat sequence of typed elements**, both
  surfaces, with marks and comments, in `src/`) and the project layer above it (`src/project/`:
  bundle, marker, import, open, autosave, outside changes, the ledger). The Tauri app with Home
  and Open Project (rename, recoverable delete), the **Editor** on the paper in industry format,
  drawn as **separate sheets**; the title page off the paper, with Edit Title Page and View Title
  Page; File ▸ Export As (PDF, all pages or a range, and a clean Fountain copy); scenes (ranges), name and location lists,
  autocomplete; on-demand spellcheck; search; the bottom pills; writing goals. **Notes** (plain-text
  notes in tabs, one `.md` file each in `notes/`) and **Plan** (cards on a grid as long as the target page count,
  `plan.md`) as workspaces of their own, through the registry.
- **Slice 2 closed:** #92 (the caret at sheet seams) is done, checked in the real window on
  Linux/WebKitGTK; #103 no longer matches where Write-ist is now and a later test audit will cover it.
- **Also built:** drafts and locking — File ▸ Lock this Draft… and Draft Tree…, several open
  drafts, a locked draft read on the paper (ADR-0002, ADR-0025, amended 2026-11-26).
- **Not started:** the registry (the project-identity one, ADR-0015/0016; the workspace registry
  is built), the prose surface in the app, and the Log. Prose's design is in `docs/PROSE.md`.
  The paper's own right-click menu is the design; Write-ist adds no other right-click menus (#105).

Before proposing work, read `SETUP-CHECKLIST.md` Phase 5. The round-trip gate is the acceptance
test for anything touching `src/`: `npm test`.


## Branch and pull-request rules

- Every change goes through a pull request that Noah reviews and merges.
  Prefer feature branches; leave the default branch alone.
- **Agents never push to `main` and never merge into `main`.** Noah reviews and approves every
  pull request before it lands; an agent opens the pull request and stops there.
- **Every pull request adds a line to `CHANGELOG.md`, under "Unreleased"**: what changed, in plain
  English, for the writer. A release moves them under its version (`docs/RELEASING.md`, step 2).

## Working a ticket

The work is cut into slices. **Issue #37** was Slice 1 — the smallest Write-ist a screenplay can
be written in — and its tickets (**#38–#50**, plus **#55** and **#62**) are closed. Further
slices are charted with `/to-tickets` when their specs exist; open questions stay in GitHub
Issues (the early list is empty: **#15**, leading whitespace, was decided — it is normalised,
ADR-0020's tenth entry).

### What to read

**Read the ticket, its parent spec, and the decisions they cite — not the whole record.** There are
dozens of ADRs in `docs/adr`, numbered in order and some thousands of lines in all, and a ticket about keyboard shortcuts has no use for the one
about the ledger. The tickets cite what applies; follow the citations and stop there.

So, before starting:

1. **The ticket.** Its acceptance criteria are what "done" means.
2. **Its parent spec.** The spec's *Testing Decisions* govern how the work is checked.
3. **Every ADR the two of them name**, and no others.
4. **`GLOSSARY.md`** — the glossary, for the project's words. Short, and it stops a ticket being
   implemented in the wrong vocabulary.
5. **`docs/STANDARDS.md`** — the rules, each naming the bug that produced it. Also short; read it
   whole.
6. **`docs/CODE-MAP.md`** — what lives where in `app/src`, `src`, `test` and `src-tauri`.
7. **`docs/PROSE.md`**, for prose work only: the prose design hub. Read its Summary for agents first.

The biggest docs open with a **Summary for agents**: ADR-0002, ADR-0045, ADR-0046, ADR-0047, `docs/WORKSPACES.md`, `docs/PROSE.md`,
`docs/specs/slice-2.md`, `docs/TOOLBOX-SURVEY.md`, and the two largest in `docs/research/`. Read
the summary first; open the full sections it points to only as the work needs them.

Everything else — the rest of `docs/adr/`, `docs/PLANNING.md`, `docs/research/`,
`SETUP-CHECKLIST.md` — is reference. Open it when a question sends you there, not before.

### Working

- **Work in this folder, on a branch. Don't make a separate working copy.** One session runs at a
  time here, so a second copy buys nothing and costs a gigabyte and a fresh build of everything —
  builds in this folder are incremental.
- **A ticket starts only when everything in its "Blocked by" is closed.**
- **`npm test` runs everything.** The acceptance corpus is the writer's unpublished screenplay, read
  from `$WRITE_IST_CORPUS`. Its tests skip when it is absent, and **it is never committed.**
- **Assert what a result means, not only that the bytes survived.** Two defects here round-tripped
  perfectly while being wrong — a cue misread as action, and marks that stopped at the wrong place.
  Check the element census, not just the file.
- **Never edit an expected value to match what the code produced.** Say which number disagrees and
  why; one of the two is a bug.
- **Finish the ticket yourself: branch, commit, push, and open the pull request.** Reference the
  ticket so that merging closes it. No one is checking behind you ticket by ticket.
- **The ticket is not finished until the pull request shows your last commit.** The review pass
  happens *after* the pull request is opened, so its fixes need pushing too — `git status` saying
  *up to date with* the remote is the check, and `git log origin/main..HEAD` says what the remote
  has not got. A commit that was never pushed is invisible to CI, to the pull request and to
  whoever merges it, and the branch is deleted on merge — which is how #39's review fixes came to
  exist on one disk only (#60).
- **Leave this folder on `main`.** Once the pull request is open and pushed, `git switch main &&
  git pull`, and remove any worktree you made. The writer opens this folder too, and a folder
  sitting on a half-finished branch — or a `.claude/worktrees/` left behind from a session weeks
  gone — reads as something broken when it is not. Your branch survives on the remote; nothing is
  lost by putting the page back.
- **The pull request carries the numbers its acceptance criteria name** — byte counts, element
  counts, page counts, timings — measured, not asserted. That is what makes the next person's start
  clean.
- **CI runs the type check and the test suite on every pull request.** The corpus tests skip there,
  because the corpus is not in the repo: run those locally and put their numbers in the pull request
  too. A green CI plus those numbers is the hand-off.

## Start here — for work that proposes or decides

**This list is for deciding, not for implementing.** Writing an ADR, a spec or a ticket, changing
the glossary, or answering "should we…" means reading the whole record, because a decision can
contradict any part of it. Implementing a ticket does not: see *What to read* above.

In this order:

1. **`GLOSSARY.md`** — the glossary. Use its terms; don't drift to synonyms it tells you to avoid.
2. **`docs/adr/`** — the decisions, each with its forcing reason. The spine runs
   0003 (local-first) → 0004 (Fountain) → 0010 and 0011 (prose; 0047 supersedes 0010 in part:
   a novel is one file per chapter, shown as one scroll) → 0019 and 0020 (the
   document model, and what the app may change in a writer's file), with 0008 (sidecar
   integrity) explaining why v2 is a rewrite. 0019 onward are the most load-bearing
   for implementation; 0032 onward are the newest, made from Slice 2 on, and 0047 is the latest. A new workspace starts
   from 0045 and `docs/WORKSPACES.md`.
3. **`docs/STANDARDS.md`** — the rules, which are not decisions. Each one names the bug that
   produced it. Short; read it whole.
4. **`SETUP-CHECKLIST.md`** — where the work has got to, and the rule that the setup is
   timeboxed.
5. **`docs/PLANNING.md`** — the v1 post-mortem, and how to work on this project.
6. **`docs/research/`** — the evidence behind ADR-0010, ADR-0011 and ADR-0047, and the editor-shape
   spike that Phase 3 decides with.

The old feature catalog (a Claude.ai Artifact) is **retired** (Noah, 2026-11-17). Don't read it
or add to it: the repo — `GLOSSARY.md`, the ADRs and the issue tracker — is the only store.

## Agent skills

### Issue tracker

GitHub Issues on `nwilps/write-ist`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

`ready-for-agent` and `ready-for-human` are in use; `needs-triage`, `needs-info` and `wontfix`
are not. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
