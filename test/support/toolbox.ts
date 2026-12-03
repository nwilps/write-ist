/**
 * **A workspace mounted on a real toolbox, with no shell around it**: for the
 * tests that put the Editor on screen alone. The toolbox is built as the shell
 * builds one (`buildToolbox`), from shell calls that do nothing unless a test
 * hands in its own; taking the workspace down puts the toolbox away too, its
 * hotkeys with it. Until version 2 these tests handed the Editor the earlier
 * flat calls and the Editor made a toolbox of them (`wholeToolbox`, retired with
 * them: ADR-0045, amended 2026-12-01).
 */
import { isCapturedKey } from "../../app/src/screens/shortcuts.ts";
import { buildToolbox, type ShellCalls } from "../../app/src/shell/toolbox.ts";
import type { MountedWorkspace, Toolbox, WorkspaceManifest } from "../../app/src/shell/workspace.ts";

/** What a test says of the shell: the project and the disk, and any call it watches. */
export type TestShell = Pick<ShellCalls, "project" | "filesystem"> & {
  readonly [K in Exclude<keyof ShellCalls, "project" | "filesystem" | "pills" | "keys">]?: ShellCalls[K];
} & { readonly pills?: Partial<ShellCalls["pills"]>; readonly keys?: Partial<ShellCalls["keys"]> };

const quiet = (): (() => void) => () => {};

/**
 * The window's keys for a workspace with no shell around it, answered as the
 * shell answers them (`answerWindowKey`): on the way down, never for a key
 * Settings is recording, never under a dialog.
 */
function answerAlone(act: (event: KeyboardEvent) => boolean): () => void {
  const heard = (event: KeyboardEvent): void => {
    if (isCapturedKey(event)) return;
    if (document.querySelector("dialog[open]") !== null) return;
    if (!act(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("keydown", heard, true);
  return () => window.removeEventListener("keydown", heard, true);
}

/** Shell calls that do nothing, but for the ones a test hands in. */
export function testShell(given: TestShell): ShellCalls {
  return {
    get project() {
      return given.project;
    },
    filesystem: given.filesystem,
    report: given.report ?? (() => {}),
    pills: {
      setStatus: () => {},
      setGoal: () => {},
      whenGoalsAsked: quiet,
      setDraft: () => {},
      whenDraftAsked: quiet,
      setSaved: () => {},
      setSpellcheck: () => {},
      setBesideBar: () => {},
      ...given.pills,
    },
    details: given.details ?? { edit: () => {}, whenAsked: quiet, whenChanged: quiet },
    openSettings: given.openSettings ?? (() => {}),
    keys: { showHotkeys: () => {}, answer: (act) => answerAlone(act), ...given.keys },
    askDetails: given.askDetails ?? (() => {}),
    window: given.window ?? { whenSwitchedAway: quiet, whenSwitchedBack: quiet },
    leave: given.leave ?? { toProjects: () => {}, toHome: () => {} },
    ledger: given.ledger ?? (() => undefined),
    workspacePlaces: given.workspacePlaces ?? (() => undefined),
    chooseCopyLocation: given.chooseCopyLocation ?? (async () => undefined),
    choosePdfLocation: given.choosePdfLocation ?? (async () => undefined),
  };
}

/**
 * Mount `manifest` into `into` on a toolbox built from `shell`, with `own`
 * groups in place of the built ones (a `memory` that recalls a place, say).
 * Its unmount puts the toolbox away once the workspace has come down.
 */
export function mountOnToolbox(
  manifest: WorkspaceManifest,
  into: HTMLElement,
  shell: TestShell,
  own: Partial<Pick<Toolbox, "memory" | "spelling">> = {},
): MountedWorkspace {
  const built = buildToolbox({
    manifest,
    host: into,
    shell: testShell(shell),
    appSettings: () => undefined,
    whenAppSettingsChanged: quiet,
  });
  const toolbox: Toolbox = Object.defineProperties({ ...built.toolbox, ...own }, {
    project: { get: () => shell.project, enumerable: true },
  });
  const mounted = manifest.mount(into, toolbox);
  return {
    ...mounted,
    unmount: async () => {
      const down = await mounted.unmount();
      if (down) built.dispose();
      return down;
    },
  };
}
