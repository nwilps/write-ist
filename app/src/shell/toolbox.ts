/**
 * Putting a workspace's toolbox together (ADR-0045): from what the shell
 * hands over for it (`ShellCalls`, unscoped, never a workspace's to see), the
 * grouped calls, each a narrow door onto a system the application already has
 * — scoped to this workspace, so it reaches its own files, its own places, its
 * own keys and settings, and no other workspace's.
 *
 * Nothing here knows what a workspace is for. It reads the manifest's id,
 * name, `files` and `settings`, and nothing else of it.
 */
import { NAMES_FILE } from "../../../src/project/bundle.ts";
import { readDetails } from "../../../src/project/details.ts";
import { readByHand, writeByHand, type NamedThings } from "../../../src/names/named-things.ts";
import { workspaceFiles } from "../../../src/project/workspace-files.ts";
import { plainSpelling, type PlainSpellEngine, type WordAt } from "../../../src/spelling/plain.ts";
import { settingValue, type WorkspaceSettingValues } from "../../../src/settings/workspace-settings.ts";
import { openContextMenu } from "../menus/context-menu.ts";
import { claimMenu, dropMenu, releaseMenu } from "../menus/drop-menu.ts";
import { fileMenuItems } from "../menus/file-rows.ts";
import { keysDrawn } from "../screens/drawn.ts";
import { element } from "../screens/element.ts";
import { chordHint, menuChord } from "../screens/shortcuts.ts";
import { showConfirm } from "../screens/confirm-dialog.ts";
import type { Filesystem } from "../../../src/project/filesystem.ts";
import type { WorkspacePlace, WorkspacePlaces } from "../../../src/project/workspace-places.ts";
import { TOOLBOX_VERSION, type JumpRange, type Toolbox, type WorkspaceManifest } from "./workspace.ts";

/** How long the writer rests before their place is kept (`memory.moved`). Leaving keeps it too. */
export const PLACE_REST_MS = 5_000;

/**
 * **What the shell hands over for one workspace**, unscoped: the disk, every
 * workspace's places, and the shell's own pills, dialogs and window events.
 * The toolbox is built from it and scopes it; a workspace never sees it. (Until
 * version 2 these were on the toolbox itself, as the earlier calls.)
 */
export interface ShellCalls extends Pick<Toolbox, "project" | "report" | "leave" | "ledger" | "chooseCopyLocation" | "choosePdfLocation" | "pills" | "window" | "keys"> {
  /** The whole disk, which `files` holds to the declared files. */
  readonly filesystem: Filesystem;
  /** Every workspace's places, which `memory` holds to this one's. */
  readonly workspacePlaces: () => WorkspacePlaces | undefined;
  /** Edit Project Details, the name pill, and the details being saved. */
  readonly details: Pick<Toolbox["details"], "edit" | "whenAsked" | "whenChanged">;
  /** The application's Settings dialog. */
  readonly openSettings: Toolbox["settings"]["open"];
  /** Edit Project Details asked for, as the name pill asks: the workspace's own `details.whenAsked` hears it. */
  readonly askDetails: () => void;
}

/** What the shell knows that the toolbox is built from. */
export interface ToolboxParts {
  readonly manifest: WorkspaceManifest;
  /** The element the workspace was drawn into: dialogs go over it. */
  readonly host: HTMLElement;
  /** What the shell hands over for this workspace. */
  readonly shell: ShellCalls;
  /** The application's dictionary, if it has one. */
  readonly spellEngine?: PlainSpellEngine | undefined;
  /** The values of the workspaces' application-wide settings, as Settings keeps them. */
  readonly appSettings: () => WorkspaceSettingValues | undefined;
  /** The writer changed Settings. Answers how to stop listening. */
  readonly whenAppSettingsChanged: (act: () => void) => () => void;
  /** What every workspace of the project reads alike: its named things and its *Jump to* list. */
  readonly shared?: ProjectShared;
}

/** Where the project's lists are, shared by every workspace's toolbox (`names.share`, `jumpTo.fill`). */
export interface ProjectShared {
  lists: (() => NamedThings | undefined) | undefined;
  jumpTo: (() => readonly JumpRange[]) | undefined;
}

/** A toolbox, and how to put it away when its workspace comes down. */
export interface BuiltToolbox {
  readonly toolbox: Toolbox;
  /** Stop what it shares and what is waiting to be kept. */
  readonly dispose: () => void;
}

export function buildToolbox(parts: ToolboxParts): BuiltToolbox {
  const { manifest, shell } = parts;
  const id = manifest.id;
  const detailsChanged = shell.details.whenChanged;
  const projectId = (): string => shell.project.marker.projectId;
  /** The window's keys this workspace hears (`keys.answer`): stopped when it comes down, whatever it forgot. */
  const listening = new Set<() => void>();

  // --- Spellcheck: the application's dictionary, as plain text asks it. ---
  const engine = parts.spellEngine;
  const check = async (text: string): Promise<readonly WordAt[]> => {
    if (engine === undefined) return [];
    // A pass of its own, on for the one question: the rule for what a word is stays the Editor's.
    const pass = plainSpelling(engine, () => {});
    await pass.setOn(true, text);
    const misspelt = pass.misspelt(text);
    pass.dispose();
    return misspelt;
  };

  // --- Place memory: the one store, scoped to this workspace; the rest and the "only if it moved" are here. ---
  /** What each item's place was when last kept or opened at, as text; the workspace's own under `undefined`. */
  const kept = new Map<string | undefined, string>();
  /** Each item's write still on its way, if any: a keep of the same place waits for it rather than writing it twice. */
  const writing = new Map<string | undefined, Promise<unknown>>();
  /** The rest that is waiting: whose place, and how to ask for it. */
  let resting: { item: string | undefined; where: () => WorkspacePlace | undefined; timer: ReturnType<typeof setTimeout> } | undefined;
  const stopResting = (): void => {
    if (resting !== undefined) clearTimeout(resting.timer);
    resting = undefined;
  };
  const remember = async (place: WorkspacePlace, item?: string): Promise<boolean> => {
    const places = shell.workspacePlaces();
    if (places === undefined) return false;
    // Kept as soon as it is asked for, not when it lands: the store writes in
    // order, and a move back while this one is on its way is a move to write
    // too, not the place already kept (a slow disk left a read locked draft as
    // the paper to open on).
    const text = JSON.stringify(place);
    const was = kept.get(item);
    kept.set(item, text);
    const write = places.remember(projectId(), id, place, item);
    writing.set(item, write);
    try {
      await write;
    } catch (error) {
      // Not on disk after all, so not kept, unless another has been asked for since.
      if (kept.get(item) === text) {
        if (was === undefined) kept.delete(item);
        else kept.set(item, was);
      }
      throw error;
    } finally {
      if (writing.get(item) === write) writing.delete(item);
    }
    return true;
  };
  const keep = async (place: WorkspacePlace | undefined, item?: string): Promise<void> => {
    if (resting?.item === item) stopResting();
    if (place === undefined) return;
    if (JSON.stringify(place) === kept.get(item)) {
      // Already asked for: kept once it has landed, as a keep is awaited to mean.
      await writing.get(item)?.catch(() => {});
      return;
    }
    try {
      await remember(place, item);
    } catch {
      // Only where the writer was, never a word: the file that would not read
      // is left as it was, and the workspace opens at the top next time.
    }
  };
  const memory: Toolbox["memory"] = {
    recall: async (item) => {
      try {
        return await shell.workspacePlaces()?.recall(projectId(), id, item);
      } catch {
        return undefined;
      }
    },
    remember,
    forget: async (item, movedTo) => {
      const was = kept.get(item);
      kept.delete(item);
      if (movedTo !== undefined && was !== undefined) kept.set(movedTo, was);
      if (resting?.item === item) {
        if (movedTo === undefined) stopResting();
        else resting.item = movedTo;
      }
      await shell.workspacePlaces()?.forget(projectId(), id, item, movedTo);
    },
    openedAt: (place, item) => {
      if (place === undefined) kept.delete(item);
      else kept.set(item, JSON.stringify(place));
    },
    moved: (where, item) => {
      stopResting();
      const timer = setTimeout(() => {
        // The item as it is now: a rename while resting (`forget`) moves the rest with it.
        const waited = resting;
        resting = undefined;
        if (waited !== undefined) void keep(waited.where(), waited.item);
      }, PLACE_REST_MS);
      resting = { item, where, timer };
    },
    keep,
    stop: stopResting,
  };

  // --- Named things: the names file, and the project's lists for any workspace to read. ---
  const named: ProjectShared = parts.shared ?? { lists: undefined, jumpTo: undefined };
  const shares = new Set<() => NamedThings | undefined>();
  const unshare = (lists: () => NamedThings | undefined): void => {
    shares.delete(lists);
    if (named.lists === lists) named.lists = undefined;
  };
  // --- *Jump to*: the project's ranges, filled by whoever has them. ---
  const fills = new Set<() => readonly JumpRange[]>();
  const unfill = (ranges: () => readonly JumpRange[]): void => {
    fills.delete(ranges);
    if (named.jumpTo === ranges) named.jumpTo = undefined;
  };

  // --- A place the writer has just chosen, outside the project: written to once. ---
  const chosen = new Set<string>();
  const choosing =
    (ask: (suggestedName: string) => Promise<string | undefined>) =>
    async (suggestedName: string): Promise<string | undefined> => {
      const path = await ask(suggestedName);
      if (path !== undefined) chosen.add(path);
      return path;
    };

  const settingOf = (setting: string) => {
    const found = manifest.settings?.find((each) => each.id === setting);
    if (found === undefined) throw new Error(`${setting} is not one of ${manifest.name}'s settings.`);
    return found;
  };

  const toolbox: Toolbox = {
    version: TOOLBOX_VERSION,
    workspace: { id, name: manifest.name },
    get project() {
      return shell.project;
    },
    report: shell.report,
    leave: shell.leave,
    ledger: shell.ledger,
    chooseCopyLocation: choosing(shell.chooseCopyLocation),
    choosePdfLocation: choosing(shell.choosePdfLocation),
    writeChosen: async (path, bytes) => {
      if (!chosen.delete(path)) throw new Error("Write-ist writes a copy only where you have just chosen to put it, so nothing was written.");
      await shell.filesystem.writeFile(path, bytes);
    },
    files: workspaceFiles({
      filesystem: shell.filesystem,
      project: () => shell.project,
      declared: manifest.files,
      report: shell.report,
      setSaved: shell.pills.setSaved,
      whenSwitchedAway: shell.window.whenSwitchedAway,
      whenSwitchedBack: shell.window.whenSwitchedBack,
    }),
    memory,
    spelling: {
      available: engine !== undefined,
      check,
      misspelled: async (words) => (engine === undefined ? [] : engine.misspelled(words)),
      suggest: async (word) => (engine === undefined ? [] : engine.suggest(word)),
      addWord: async (word) => (engine === undefined ? false : engine.addWord(word)),
      removeWord: async (word) => (await engine?.removeWord?.(word)) ?? false,
      whenChanged: (heard) => engine?.whenChanged?.(heard) ?? (() => {}),
    },
    pills: shell.pills,
    names: {
      open: (kinds) => ({
        read: () => readByHand(shell.filesystem, shell.project, NAMES_FILE, kinds),
        write: async (byHand, project = shell.project) => {
          if (project.marker.projectId !== projectId()) throw new Error("That is not this project's names file.");
          await writeByHand(shell.filesystem, project, NAMES_FILE, kinds, byHand);
        },
      }),
      share: (lists) => {
        shares.add(lists);
        named.lists = lists;
        return () => unshare(lists);
      },
      lists: () => named.lists?.(),
    },
    jumpTo: {
      fill: (ranges) => {
        fills.add(ranges);
        named.jumpTo = ranges;
        return () => unfill(ranges);
      },
      list: () => named.jumpTo?.() ?? [],
    },
    menus: {
      open: openContextMenu,
      drop: dropMenu,
      fileMenu: (spec) => {
        const trigger = element("button", { type: "button", className: "file-menu" }, [
          element("span", { textContent: "File" }),
          element("span", { className: "file-menu__hint" }, keysDrawn(chordHint(menuChord("f")))),
        ]);
        return dropMenu(trigger, {
          label: "File",
          access: "f",
          items: fileMenuItems({
            save: spec.save,
            toProjects: shell.leave.toProjects,
            editProjectDetails: shell.askDetails,
            openSettings: () => shell.openSettings({ into: spec.into, closed: spec.closed }),
            toHome: shell.leave.toHome,
          }),
        });
      },
      claim: claimMenu,
      release: releaseMenu,
    },
    dialogs: {
      confirm: (spec) => void showConfirm(parts.host, spec),
    },
    settings: {
      read: async (setting) => {
        const found = settingOf(setting);
        if (found.place === "app") return settingValue(parts.appSettings(), id, found);
        const { details } = await readDetails(shell.filesystem, shell.project.path);
        return settingValue(details.workspaceSettings, id, found);
      },
      whenChanged: (act) => {
        const stopApp = parts.whenAppSettingsChanged(act);
        const stopDetails = detailsChanged(() => act());
        return () => {
          stopApp();
          stopDetails();
        };
      },
      open: shell.openSettings,
    },
    details: {
      read: async () => (await readDetails(shell.filesystem, shell.project.path)).details,
      edit: shell.details.edit,
      whenAsked: shell.details.whenAsked,
      whenChanged: detailsChanged,
    },
    window: shell.window,
    keys: {
      showHotkeys: shell.keys.showHotkeys,
      answer: (act) => {
        const stop = shell.keys.answer(act);
        listening.add(stop);
        return () => {
          listening.delete(stop);
          stop();
        };
      },
    },
  };

  return {
    toolbox,
    dispose: () => {
      stopResting();
      for (const lists of [...shares]) unshare(lists);
      for (const ranges of [...fills]) unfill(ranges);
      for (const stop of [...listening]) stop();
      listening.clear();
    },
  };
}
