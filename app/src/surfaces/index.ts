/**
 * **The surfaces the Editor hosts** (ADR-0046): a short list, kept beside the
 * workspace registry and never in the shell, which still must not know one
 * (ADR-0005, `test/app/shell-knows-nothing.test.ts`).
 *
 * A surface is not a workspace. There is one Editor, and it hosts whichever
 * surface the project's format names, through the surface contract
 * (`src/surface.ts`). Surfaces are expensive and few (ADR-0005): adding one
 * is a folder of its own here, filling in the contract, and one line below.
 * Every format a project can have today is the screenplay's, so the Editor
 * always picks it.
 */
import type { HostedSurface } from "../../../src/project/manuscript-session.ts";
import { declareSurfaceHotkeys, type DeclaredHotkeys } from "../toolbox/index.ts";
import { screenplay } from "./screenplay/screenplay.ts";

export type { HostedSurface } from "../../../src/project/manuscript-session.ts";

/** The surfaces, the first the one a format no surface names falls back to. */
export const SURFACES: readonly HostedSurface[] = [screenplay];

/** The surface a project's format runs on (`project.md`'s `Format`). */
export function surfaceFor(format: string): HostedSurface {
  return SURFACES.find((surface) => surface.formats.includes(format)) ?? SURFACES[0]!;
}

/**
 * The surface a piece of the Editor is drawn for when it is not told which:
 * the first. With one surface that is every project's; a piece the Editor
 * mounts is always told.
 */
export const FIRST_SURFACE: HostedSurface = SURFACES[0]!;

/** The workspace that hosts every surface: the Editor (`editorWorkspace.id`). */
const HOST = { id: "editor" };

const declared = new WeakMap<HostedSurface, DeclaredHotkeys>();

/**
 * **A surface's own keys** (ADR-0046, amended 2026-12-01), declared at the
 * surface's level of the application's one registry of keys: each of its
 * commands that has a key, under the surface's name in Settings ▸ Hotkeys,
 * every one the writer's to rebind. The same table every time it is asked,
 * so the writer's keys handed to it are the ones the Editor reads.
 */
export function hotkeysOf(surface: HostedSurface): DeclaredHotkeys {
  let table = declared.get(surface);
  if (table === undefined) {
    table = declareSurfaceHotkeys(
      surface,
      HOST,
      surface.commands.flatMap((command) => (command.chord === undefined ? [] : [{ id: command.id, label: command.label, chord: command.chord }])),
    );
    declared.set(surface, table);
  }
  return table;
}
