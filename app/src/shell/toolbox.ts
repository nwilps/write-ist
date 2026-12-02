/**
 * Putting a workspace's toolbox together (ADR-0045): the calls the shell
 * already had for it (`EarlierCalls`), and around them the grouped calls,
 * each a narrow door onto a system the application already has — scoped to
 * this workspace, so it reaches its own files, its own places, its own keys
 * and settings, and no other workspace's.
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
import { showConfirm } from "../screens/confirm-dialog.ts";
import { chordMatches, isCapturedKey } from "../screens/shortcuts.ts";
import { addHotkey } from "./hotkeys.ts";
import type { WorkspacePlace } from "../../../src/project/workspace-places.ts";
import { TOOLBOX_VERSION, type EarlierCalls, type JumpRange, type Toolbox, type WorkspaceManifest } from "./workspace.ts";

/** How long the writer rests before their place is kept (`memory.moved`). Leaving keeps it too. */
export const PLACE_REST_MS = 5_000;

/** What the shell knows that the toolbox is built from. */
export interface ToolboxParts {
  readonly manifest: WorkspaceManifest;
  /** The element the workspace was drawn into: dialogs go over it. */
  readonly host: HTMLElement;
  /** The calls the context had before the toolbox, as the shell makes them for this workspace. */
  readonly earlier: EarlierCalls & Pick<Toolbox, "project" | "report" | "leave" | "ledger" | "chooseCopyLocation" | "choosePdfLocation">;
  /** The pill beside the workspace bar (`pills.setBesideBar`). */
  readonly setBesideBar: (pill: HTMLElement | undefined) => void;
  /** Whether this workspace is the one on screen: its hotkeys answer only then. */
  readonly onScreen: () => boolean;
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
  /** Take away its hotkeys and stop listening for them. */
  readonly dispose: () => void;
}

export function buildToolbox(parts: ToolboxParts): BuiltToolbox {
  const { manifest, earlier } = parts;
  const id = manifest.id;
  const detailsChanged: Toolbox["whenDetailsChanged"] = (act) => earlier.whenDetailsChanged?.(act) ?? (() => {});
  const projectId = (): string => earlier.project.marker.projectId;

  // --- Hotkeys: answered while this workspace is on screen and no dialog is open. ---
  const removals = new Set<() => void>();
  const hotkeys: Parameters<Toolbox["hotkeys"]["add"]>[0][] = [];
  const pressed = (event: KeyboardEvent): void => {
    if (!parts.onScreen() || document.querySelector("dialog[open]") !== null || isCapturedKey(event)) return;
    const found = hotkeys.find((hotkey) => chordMatches(hotkey.chord, event));
    if (found === undefined) return;
    event.preventDefault();
    if (!event.repeat) found.act();
  };
  let listening = false;

  // --- Spellcheck: the application's dictionary, as plain text asks it. ---
  const engine = parts.spellEngine;
  const check = async (text: string): Promise<readonly WordAt[]> => {
    if (engine === undefined) return [];
    // A pass of its own, on for the one question: the rule for what a word is stays the Editor's.
    const pass = plainSpelling(engine, () => {});
    await pass.setOn(true, text);
    return pass.misspelt(text);
  };

  // --- Place memory: the one store, scoped to this workspace; the rest and the "only if it moved" are here. ---
  /** What each item's place was when last kept or opened at, as text; the workspace's own under `undefined`. */
  const kept = new Map<string | undefined, string>();
  /** The rest that is waiting: whose place, and how to ask for it. */
  let resting: { item: string | undefined; where: () => WorkspacePlace | undefined; timer: ReturnType<typeof setTimeout> } | undefined;
  const stopResting = (): void => {
    if (resting !== undefined) clearTimeout(resting.timer);
    resting = undefined;
  };
  const remember = async (place: WorkspacePlace, item?: string): Promise<boolean> => {
    const places = earlier.workspacePlaces?.();
    if (places === undefined) return false;
    await places.remember(projectId(), id, place, item);
    kept.set(item, JSON.stringify(place));
    return true;
  };
  const keep = async (place: WorkspacePlace | undefined, item?: string): Promise<void> => {
    if (resting?.item === item) stopResting();
    if (place === undefined || JSON.stringify(place) === kept.get(item)) return;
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
        return await earlier.workspacePlaces?.()?.recall(projectId(), id, item);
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
      await earlier.workspacePlaces?.()?.forget(projectId(), id, item, movedTo);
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
    ...earlier,
    // A context made of the earlier calls alone (`wholeToolbox`) may lack these two.
    whenDetailsChanged: detailsChanged,
    workspacePlaces: earlier.workspacePlaces ?? (() => undefined),
    get project() {
      return earlier.project;
    },
    version: TOOLBOX_VERSION,
    workspace: { id, name: manifest.name },
    chooseCopyLocation: choosing(earlier.chooseCopyLocation),
    choosePdfLocation: choosing(earlier.choosePdfLocation),
    writeChosen: async (path, bytes) => {
      if (!chosen.delete(path)) throw new Error("Write-ist writes a copy only where you have just chosen to put it, so nothing was written.");
      await earlier.filesystem.writeFile(path, bytes);
    },
    files: workspaceFiles({
      filesystem: earlier.filesystem,
      project: () => earlier.project,
      declared: manifest.files,
      report: earlier.report,
      setSaved: earlier.setSaved,
      whenSwitchedAway: earlier.whenSwitchedAway,
      whenSwitchedBack: earlier.whenSwitchedBack,
    }),
    memory,
    spelling: {
      available: engine !== undefined,
      check,
      misspelled: async (words) => (engine === undefined ? [] : engine.misspelled(words)),
      suggest: async (word) => (engine === undefined ? [] : engine.suggest(word)),
      addWord: async (word) => (engine === undefined ? false : engine.addWord(word)),
      removeWord: async (word) => (await engine?.removeWord?.(word)) ?? false,
    },
    pills: {
      setStatus: earlier.setStatus,
      setGoal: earlier.setGoal,
      whenGoalsAsked: earlier.whenGoalsAsked,
      setSaved: earlier.setSaved,
      setSpellcheck: earlier.setSpellcheck,
      setBesideBar: parts.setBesideBar,
    },
    hotkeys: {
      add: (hotkey) => {
        const remove = addHotkey(manifest, hotkey);
        if (remove === undefined) return undefined;
        hotkeys.push(hotkey);
        if (!listening) {
          window.addEventListener("keydown", pressed, true);
          listening = true;
        }
        const taken = (): void => {
          remove();
          removals.delete(taken);
          const at = hotkeys.indexOf(hotkey);
          if (at >= 0) hotkeys.splice(at, 1);
        };
        removals.add(taken);
        return taken;
      },
    },
    names: {
      open: (kinds) => ({
        read: () => readByHand(earlier.filesystem, earlier.project, NAMES_FILE, kinds),
        write: async (byHand, project = earlier.project) => {
          if (project.marker.projectId !== projectId()) throw new Error("That is not this project's names file.");
          await writeByHand(earlier.filesystem, project, NAMES_FILE, kinds, byHand);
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
        const { details } = await readDetails(earlier.filesystem, earlier.project.path);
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
      open: earlier.openSettings,
    },
    details: {
      read: async () => (await readDetails(earlier.filesystem, earlier.project.path)).details,
      edit: earlier.editProjectDetails,
      whenAsked: earlier.whenDetailsAsked,
      whenChanged: detailsChanged,
    },
    window: {
      whenSwitchedAway: earlier.whenSwitchedAway,
      whenSwitchedBack: earlier.whenSwitchedBack,
    },
  };

  return {
    toolbox,
    dispose: () => {
      stopResting();
      for (const lists of [...shares]) unshare(lists);
      for (const ranges of [...fills]) unfill(ranges);
      for (const remove of [...removals]) remove();
      if (listening) window.removeEventListener("keydown", pressed, true);
      listening = false;
    },
  };
}

/** The grouped calls: a toolbox the shell built has every one. */
const GROUPS = ["files", "memory", "spelling", "pills", "hotkeys", "names", "jumpTo", "menus", "dialogs", "settings", "details", "window"] as const;

/**
 * **A toolbox whole, from a context of version 1 that carries only the
 * earlier calls** (`EarlierCalls`, ADR-0045). The shell always builds a whole
 * one, and this hands it back untouched. A context made by hand before the
 * groups — the tests that mount the Editor with the earlier calls alone — has
 * each missing group made from its earlier calls, as the shell makes it, and
 * the ones only the shell can give are inert: a hotkey is refused quietly,
 * there is no pill beside the bar, no dictionary, and no setting of its own.
 *
 * The Editor reads its toolbox through this, so it uses the groups and nothing
 * else. It goes when the earlier calls retire (ADR-0046, after PR 2).
 */
export function wholeToolbox(given: Toolbox, manifest: WorkspaceManifest, host: HTMLElement): Toolbox {
  if (GROUPS.every((group) => given[group] !== undefined)) return given;
  const { toolbox: made } = buildToolbox({
    manifest,
    host,
    earlier: given,
    setBesideBar: () => {},
    onScreen: () => true,
    appSettings: () => undefined,
    whenAppSettingsChanged: () => () => {},
  });
  const own = Object.fromEntries(GROUPS.filter((group) => given[group] !== undefined).map((group) => [group, given[group]]));
  return Object.defineProperty({ ...made, hotkeys: { add: () => undefined }, ...own }, "project", {
    get: () => given.project,
    enumerable: true,
  });
}
