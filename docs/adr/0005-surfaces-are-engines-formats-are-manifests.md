# Surfaces are engines, formats are manifests

A **surface** is an editing engine: one element vocabulary, one set of layout rules.
Surfaces are expensive and deliberately few — screenplay and prose. A **format** is what the
user picks at New Project: a label naming a surface, plus defaults. Formats are data.

Adding a format is a config entry. Adding a surface is real work. Keeping the two apart is
what makes the format list (Feature, Episode and Short Film on the screenplay surface; Novel,
Short Story, Novella, Flash Fiction and Poem on the prose surface) cheap enough to be generous with.

*(List updated 2026-12-05 to what New Project offers, `FORMATS` and `COMING_FORMATS` in
`src/project/marker.ts`. When decided it read "feature, TV, novel, novella, short story, essay,
article"; essay and article are not in the New Project list. The prose formats are shown dimmed
until the prose surface exists: [ADR-0047](0047-a-novel-is-one-file-per-chapter-shown-as-one-scroll.md).)*

## Consequences

- **The element vocabulary belongs to the surface, never the format.** One element set per
  surface, no per-format lists to plumb through the editor.
- **Poetry is a prose format, not a surface.** If the prose surface preserves authored line
  breaks, poetry costs a flag rather than an engine. Song lyrics ride poetry — viable only
  because chord layers are out (ADR-0007).
- **Workspaces use the same shape.** The shell hosts them through a uniform registry; each
  declares itself — its name, its place in the workspace bar, which formats show it by
  default — and the shell hosts it without knowing what it is. This matters more than it
  first appears: the set of workspaces is deliberately open, and new ones will keep being
  invented after v2 ships. Get this right and a new workspace is a manifest; get it wrong
  and every workspace is surgery in the shell.

  > **Amended 2026-11-25 (ADR-0045).** The doorway runs both ways: a workspace is given one
  > versioned **toolbox** when it is mounted, and reaches the application through it and nothing
  > else — files, the writer's place, spellcheck, pills, hotkeys, settings, menus, dialogs. The
  > shell still knows nothing of any workspace, and now no list in the application names one by
  > hand either: the Hotkeys lists, Settings and Edit Project Details read the registry.
- **The testable form of that rule: the shell source must not contain the string
  `"screenplay"` anywhere.** A declared seam is not a seam. v1's own architecture document
  already said modes must never be hard-coded into the shell, and v1 still produced a
  3,535-line `Draft.tsx`. Stating the rule is what failed last time, so the rule needs a
  form a test can fail on. Once the shell knows one surface's name it knows all of them, and
  the registry becomes decoration.
- **Changing format within a surface is free** (short story to novel: a label and config
  swap). **Changing surface after creation is refused** — prose to screenplay is a real
  document conversion, and refusing it outright is a legitimate answer.
- **User-defined formats become nearly free** once formats are data. User-defined *surfaces*
  are not on the table and should never be. *(Superseded in part 2026-12-01, below: what stays
  off the table is a tool inside Write-ist for making surfaces. A writer building one by hand, or
  with their own coding agent, is welcome.)*
- Stage play is deferred rather than cheap: it looks adjacent to screenplay and is not.
  Different element vocabulary, different pagination, and Fountain does not cover it — so it
  needs a third engine, not a manifest.

## Amended 2026-12-01: what "user-defined surfaces" ruled out (Noah)

"User-defined *surfaces* are not on the table and should never be" said more than was meant. What
it was meant to rule out is a **built-in tool for making surfaces**: a screen in Write-ist where a
writer assembles an element vocabulary and layout rules and gets a new engine. That stays off the
table. A surface is real work — this ADR's first point — and a tool that pretended otherwise would
be a promise the application cannot keep.

What it was not meant to rule out, and what is welcome:

- **A writer building a surface by hand.** Someone comfortable with code — or pointing their own
  coding agent at the problem — may make a surface of their own, inside the application's
  boundaries: it reaches the application through the toolbox (ADR-0045), keeps to the line between
  what the toolbox owns and what a surface supplies, and declares what it needs (a manifest's
  `files` is the first such declaration). Nothing about this makes a surface cheaper; it says only
  that the door is not locked.
- **Being taken apart.** Write-ist is free and open source (MIT). It should play nicely with being
  hacked apart, reshaped and forked, and a decision that makes that harder needs a reason of its
  own.
- **Someday, community surfaces and workspaces.** Surfaces and workspaces made and looked after by
  other people, perhaps gathered in something like Obsidian's community plugins. This is direction,
  not a plan: nothing of it is built, and **how such work is checked for trust and safety is not
  designed**. It is left for its own decision, alongside runtime loading, a permission sandbox, and
  install and signing (ADR-0045, *Not yet*).

What does not change:

- Today a surface, like a workspace, is code in this repository, built with the application. There
  is no loading from elsewhere, so a hand-built surface means changing the source or a fork of it.
- The Editor's screenplay engine is not yet on the toolbox alone (ADR-0045, amended 2026-11-30),
  and the prose surface is not in the app. A surface built by hand today has no finished example to
  follow.
- The shell still must not contain the string `"screenplay"`; changing a project's surface after
  creation is still refused; stage play is still a third engine.
- This amendment does not decide whether a surface becomes a kind of workspace
  (`docs/WORKSPACES.md`, *Planned*). That stays direction only.
