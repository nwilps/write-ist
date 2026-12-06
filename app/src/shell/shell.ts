/**
 * The shell: the frame a project is worked in.
 *
 * `GLOSSARY.md`: *the application frame that hosts the workspaces and the
 * workspace bar without knowing what any workspace is.* So this file draws the
 * furniture, hands one element to a workspace, and knows nothing else — not which
 * surface the project runs on, not what an element is, not that a screenplay
 * exists. The registry in `app/src/workspaces/` is where that is known.
 *
 * **The furniture is the prototype's** (`nwilps/write-ist-ng`, `spike/plan.html`):
 * a full-height column with the workspace filling it and scrolling. **The desk
 * design has no full-width status bar** (§1, §2.3): the workspace bar floats
 * over the top, and along the foot three small pills float over the desk — the
 * project's name at the left, the workspace's counts and the save state at the
 * right — with, while spellcheck is on, a spellcheck pill just left of the counts.
 *
 * **Placement and proportion, not contents.** What goes in the counts pill is
 * the workspace's business — the Editor's pages and words (#48) — so the shell
 * carries the project's name and a slot the workspace fills, and a save state it
 * is told rather than works out.
 *
 * **Each workspace is handed its toolbox** (ADR-0045, `toolbox.ts`): the one
 * versioned object it reaches the application through, built here for it and
 * scoped to it, and put away when it comes down.
 */
import { CircleQuestionMark, createElement, Lock, Save, SaveCheck, SpellCheck, type IconNode } from "lucide";
import type { Project } from "../../../src/project/bundle.ts";
import type { Filesystem } from "../../../src/project/filesystem.ts";
import type { Ledger } from "../../../src/project/ledger.ts";
import type { ProjectDetails } from "../../../src/project/details.ts";
import type { WorkspacePlaces } from "../../../src/project/workspace-places.ts";
import type { PlainSpellEngine } from "../../../src/spelling/plain.ts";
import type { WorkspaceSettingValues } from "../../../src/settings/workspace-settings.ts";
import { element } from "../screens/element.ts";
import { isCapturedKey, LEAVE, type Gesture } from "../screens/shortcuts.ts";
import { trouble as troublePanel } from "../screens/trouble.ts";
import type { ProjectDetailsRoute } from "../screens/project-dialogs.ts";
import { icon, tokenMilliseconds } from "../screens/drawn.ts";
import { answerWindowKey, GLOBAL_KEYS, HOTKEYS_KEY, listenForKeys, offerWorkspaces } from "./hotkeys.ts";
import { toggleHotkeysDialog } from "../screens/hotkeys-dialog.ts";
import { buildToolbox, type ProjectShared, type ShellCalls } from "./toolbox.ts";
import { namePill } from "./name-pill.ts";
import { hearSelectAll, selectAllWith } from "./select-all.ts";
import type {
  DetailsRequest,
  DraftPill,
  GoalPill,
  StatusAside,
  MountedWorkspace,
  SaveState,
  SettingsRequest,
  Toolbox,
  WorkspaceManifest,
} from "./workspace.ts";
import { workspaceAsked } from "./workspace-keys.ts";

export interface ShellScreen {
  /** Which project is open — a path and what its marker says (ADR-0015). */
  readonly project: Project;
  readonly filesystem: Filesystem;
  /**
   * The workspaces the application offers, in the order the bar lists them.
   * The first is the one on screen when the project opens; the others are
   * mounted the first time their tab is chosen.
   */
  readonly workspaces: readonly WorkspaceManifest[];
  /**
   * The ids of the workspaces this project shows (its details), or `undefined`
   * for every one. One that is `alwaysOn` is shown either way.
   */
  readonly shown?: readonly string[] | undefined;
  /** Close the project and go back to where it was chosen. */
  readonly onClose: () => void;
  /** Close the project and go to the home screen. */
  readonly onHome: () => void;
  /**
   * The writer switched to another application. Handed straight to the
   * workspace, which is the only thing that has anything to do about it — the
   * shell does not know what a workspace saves, or whether it saves at all.
   */
  readonly whenSwitchedAway: (act: () => void) => () => void;
  /** The writer came back to Write-ist. Handed straight on, like the other. */
  readonly whenSwitchedBack: (act: () => void) => () => void;
  /**
   * The writer's days. Handed straight to the workspace, the way the filesystem
   * is. The shell does not record a day and does not know what is being counted.
   */
  readonly ledger: () => Ledger | undefined;
  /** Where the writer was in each workspace of each project: the one place store, which `memory` scopes to each. */
  readonly workspacePlaces?: () => WorkspacePlaces | undefined;
  /** Where a copy should go, asked of the writer. Handed straight to the workspace. */
  readonly chooseCopyLocation: (suggestedName: string) => Promise<string | undefined>;
  /** Where the PDF should go, asked the same way. */
  readonly choosePdfLocation: (suggestedName: string) => Promise<string | undefined>;
  /** Open Edit Project Details for the open project. */
  readonly askToEditDetails: (route: ProjectDetailsRoute) => void;
  /** Open the application's Settings. Handed straight to the workspace. */
  readonly openSettings: (request: SettingsRequest) => void;
  /** The application's dictionary, for every workspace's `toolbox.spelling`. None: spellcheck is not offered. */
  readonly spellEngine?: PlainSpellEngine | undefined;
  /** The values of the workspaces' application-wide settings, as Settings keeps them now. */
  readonly workspaceSettings?: () => WorkspaceSettingValues | undefined;
  /** The writer changed Settings. Answers how to stop listening. */
  readonly whenSettingsChanged?: (act: () => void) => () => void;
}

/** A shell that has been drawn, and what the window answers to while it is up. */
export interface MountedShell {
  readonly gestures: readonly Gesture[];
  /**
   * Take the shell and its workspace down, and answer whether it came down.
   *
   * The shell does not know what a workspace has left to finish, only that it
   * is not instant and that it may not be possible — the Editor's last save
   * (#41, ADR-0028). `false` means the project is still open and the writer
   * has been told why.
   */
  readonly unmount: () => Promise<boolean>;
  /** Say something beside the workspace, the way a workspace does. */
  readonly report: (wrong: string) => void;
  /**
   * Show these workspaces' tabs (ids; `undefined` for every one), as the
   * project's details now say. If the tab selected is one no longer shown,
   * the first workspace's is selected: the writer is back in it. A workspace
   * no longer shown is taken down, which saves it; its files stay where they
   * are, and turning it on again finds them as they were.
   */
  readonly showWorkspaces: (shown: readonly string[] | undefined) => void;
  /**
   * Settings, over the workspace on screen, as its File ▸ Settings… opens
   * them; the workspace has its keys back when they close. For the Mac's
   * Settings… (⌘,) in the menu bar, which is no workspace's.
   */
  readonly openSettings: () => void;
}

/** What a workspace has said to the pills, kept while another one is on screen. */
interface Pills {
  status: string;
  /** What the counts line is, when it is not the usual one (a selection's words, 2026-12-03). */
  statusAside: StatusAside | undefined;
  goal: GoalPill | undefined;
  draft: DraftPill | undefined;
  saved: SaveState;
  spellcheck: boolean;
  /** Its pill beside the workspace bar (`pills.setBesideBar`), if it has one. */
  beside: HTMLElement | undefined;
}

/** A workspace that has been put up, on screen or out of sight behind another. */
interface Hosted {
  readonly manifest: WorkspaceManifest;
  /** The element it was drawn into, its own; hidden while another workspace is on screen. */
  readonly host: HTMLElement;
  mounted: MountedWorkspace | undefined;
  /** Puts its toolbox away (what it shares) when it comes down. */
  dispose: () => void;
  readonly pills: Pills;
  readonly goalsAsked: Set<() => void>;
  readonly draftAsked: Set<() => void>;
  readonly detailsAsked: Set<() => void>;
  readonly detailsChanged: Set<(details: ProjectDetails) => void>;
  /** Where the window was scrolled to when it was last left. */
  scroll: number;
}

/**
 * Draw the shell and mount its first workspace.
 *
 * Each workspace is mounted **once**, into an element of its own the shell
 * then leaves alone — the first when the project opens, each other the first
 * time its tab is chosen — and is hidden, not taken down, while another is on
 * screen. Redrawing the furniture around a live editing engine would throw away
 * its selection, its scroll position and eventually its undo stack, so the
 * shell does not own a `draw()` the way the menu screens do — it is put up
 * when a project opens and taken down when it closes.
 */
export function mountShell(into: HTMLElement, screen: ShellScreen): MountedShell {
  const gestures: readonly Gesture[] = [
    { label: "Home", key: LEAVE, act: screen.onHome },
  ];

  const view = element("main", { className: "shell__view" });
  // The counts slot stays empty until the workspace has something to say
  // (#48) — real text, never a guess — and its pill is hidden until then.
  // Pressing the counts or the Goal pill asks the workspace for its goals.
  const counts = element("button", { className: "pill pill--counts", type: "button", hidden: true });
  const goal = element("button", { className: "pill pill--goal", type: "button", hidden: true });
  // Which draft is on the paper (pre-MVP polish, 2026-12-03): a lock and its
  // name for a locked one, a question mark and the name its lock will take
  // for an open one. A button, as its neighbours are: it opens the Draft Tree.
  const draft = draftPill();
  const saved = savePill();
  // Spellcheck is off when a project opens, so its pill starts hidden. It says
  // only that the pass is on: a status, like the save pill, not a switch.
  const spelling = element("span", { className: "pill pill--spellcheck", hidden: true });
  spelling.setAttribute("role", "status");
  spelling.setAttribute("aria-label", "Spellcheck is on");
  spelling.append(icon(SpellCheck, "pill__icon"));

  // The project as it is now: a rename replaces it with the workspace still up.
  let project = screen.project;
  // The project's name is which work they are in, and a click on it opens
  // Edit Project Details (Noah): a button, so Enter and Space open it too.
  // Right-click opens nothing; there is only the one thing to do here.
  // Capped, a long name fading at the edge (`name-pill.ts`).
  const namePillDrawn = namePill(project.marker.name);
  const projectName = namePillDrawn.element;

  /**
   * **Every workspace that has been put up, by id.** One is on screen; the
   * others are hidden, still mounted, so the Editor's selection, scroll and
   * undo history are where the writer left them when they come back. Each is
   * mounted the first time its tab is chosen and taken down when the project
   * closes or the workspace is turned off.
   */
  const hosted = new Map<string, Hosted>();
  let active: Hosted | undefined;

  // The paper fades off under the window's top and bottom edges. Purely a
  // picture over the paper: it takes no clicks and is never in the document.
  const fades = [
    element("div", { className: "paper-fade paper-fade--top", ariaHidden: "true" }),
    element("div", { className: "paper-fade paper-fade--bottom", ariaHidden: "true" }),
  ];

  // The pills belong to whichever workspace is on screen, and say what it last
  // said; the fades are drawn only if it has the paper under them.
  const drawPills = (record: Hosted): void => {
    projectName.hidden = record.manifest.showsProjectName === false;
    for (const fade of fades) fade.hidden = record.manifest.showsPaperFade === false;
    say(counts, record.pills.status);
    counts.hidden = record.pills.status === "";
    // A selection's words in the total's place (2026-12-03): what they are,
    // to a screen reader and as the tooltip, and the total's line for the
    // pill to keep its width by (`editor.css`), so nothing beside it moves.
    const aside = record.pills.statusAside;
    if (aside === undefined) {
      counts.removeAttribute("title");
      counts.removeAttribute("aria-label");
      delete counts.dataset["holds"];
    } else {
      counts.title = aside.label;
      counts.setAttribute("aria-label", `${aside.label}: ${record.pills.status}`);
      counts.dataset["holds"] = aside.holds;
    }
    const pill = record.pills.goal;
    goal.hidden = pill === undefined;
    if (pill !== undefined) {
      say(goal, pill.text);
      // The pill says only the numbers (2026-12-03); what they are is said in
      // full to a screen reader and as the tooltip, so a sprint's orange is
      // never the only sign of it.
      if (pill.label === undefined) {
        goal.removeAttribute("aria-label");
        goal.removeAttribute("title");
      } else {
        goal.setAttribute("aria-label", pill.label);
        goal.title = pill.label;
      }
      goal.dataset["kind"] = pill.kind;
      goal.dataset["state"] = pill.state;
    }
    draft.set(record.pills.draft);
    saved.set(record.pills.saved);
    spelling.hidden = !record.pills.spellcheck;
    bar.setBeside(record.pills.beside);
  };
  const onScreen = (record: Hosted): boolean => active === record;
  // A press on a pill is the on-screen workspace's to answer.
  counts.addEventListener("click", () => active?.goalsAsked.forEach((act) => act()));
  goal.addEventListener("click", () => active?.goalsAsked.forEach((act) => act()));
  draft.pill.addEventListener("click", () => active?.draftAsked.forEach((act) => act()));
  projectName.addEventListener("click", () => active?.detailsAsked.forEach((act) => act()));

  /**
   * A rename moves the folder under every workspace that is up, so the move
   * waits its turn with each of them (`relocate`): none of them writes while
   * the folder is on the move, and each goes on writing where it went.
   */
  const carryOutAround = (asking: Hosted, carryOut: DetailsRequest["carryOut"]): DetailsRequest["carryOut"] =>
    [...hosted.values()]
      .filter((record) => record !== asking)
      .reduce<DetailsRequest["carryOut"]>((inner, record) => {
        const relocate = record.mounted?.relocate;
        return relocate === undefined ? inner : (move) => relocate(() => inner(move));
      }, carryOut);

  /** What the shell hands over for each workspace, unscoped, that its toolbox is built from (`ShellCalls`). */
  const shellCallsFor = (record: Hosted): ShellCalls => ({
    get project() {
      return project;
    },
    filesystem: screen.filesystem,
    report: (wrong) => void record.host.append(troublePanel(wrong)),
    pills: {
      setStatus: (text, aside) => {
        record.pills.status = text;
        record.pills.statusAside = aside;
        if (onScreen(record)) drawPills(record);
      },
      setGoal: (pill) => {
        record.pills.goal = pill;
        if (onScreen(record)) drawPills(record);
      },
      whenGoalsAsked: (act) => {
        record.goalsAsked.add(act);
        return () => void record.goalsAsked.delete(act);
      },
      setDraft: (pill) => {
        record.pills.draft = pill;
        if (onScreen(record)) draft.set(pill);
      },
      whenDraftAsked: (act) => {
        record.draftAsked.add(act);
        return () => void record.draftAsked.delete(act);
      },
      setSaved: (state) => {
        record.pills.saved = state;
        if (onScreen(record)) saved.set(state);
      },
      setSpellcheck: (on) => {
        record.pills.spellcheck = on;
        if (onScreen(record)) spelling.hidden = !on;
      },
      setBesideBar: (pill) => {
        record.pills.beside = pill;
        if (onScreen(record)) bar.setBeside(pill);
      },
    },
    details: {
      whenAsked: (act) => {
        record.detailsAsked.add(act);
        return () => void record.detailsAsked.delete(act);
      },
      whenChanged: (act) => {
        record.detailsChanged.add(act);
        return () => void record.detailsChanged.delete(act);
      },
      edit: (request: DetailsRequest) =>
        screen.askToEditDetails({
          ...request,
          carryOut: carryOutAround(record, request.carryOut),
          renamed: (now) => {
            project = now;
            namePillDrawn.rename(now.marker.name);
          },
          detailsChanged: (details) => {
            bar.show(details.workspaces);
            for (const each of hosted.values()) each.detailsChanged.forEach((act) => act(details));
          },
        }),
    },
    openSettings: screen.openSettings,
    keys: { showHotkeys: () => void showHotkeys(record), answer: (act) => listenForKeys(record.manifest.id, act) },
    askDetails: () => record.detailsAsked.forEach((act) => act()),
    window: { whenSwitchedAway: screen.whenSwitchedAway, whenSwitchedBack: screen.whenSwitchedBack },
    leave: { toProjects: screen.onClose, toHome: screen.onHome },
    ledger: screen.ledger,
    workspacePlaces: screen.workspacePlaces ?? (() => undefined),
    chooseCopyLocation: screen.chooseCopyLocation,
    choosePdfLocation: screen.choosePdfLocation,
  });

  /** The project's named things and *Jump to* list, which any workspace may read (`toolbox.names`, `toolbox.jumpTo`). */
  const shared: ProjectShared = { lists: undefined, jumpTo: undefined };

  /** The workspace's toolbox (ADR-0045): everything it is given, in one versioned object. */
  const toolboxFor = (record: Hosted): Toolbox => {
    const built = buildToolbox({
      manifest: record.manifest,
      host: record.host,
      shell: shellCallsFor(record),
      spellEngine: screen.spellEngine,
      shared,
      appSettings: screen.workspaceSettings ?? (() => undefined),
      whenAppSettingsChanged: screen.whenSettingsChanged ?? (() => () => {}),
    });
    record.dispose = built.dispose;
    return built.toolbox;
  };

  const put = (manifest: WorkspaceManifest): Hosted => {
    const record: Hosted = {
      manifest,
      host: element("div", { className: "workspace" }),
      mounted: undefined,
      dispose: () => {},
      pills: { status: "", statusAside: undefined, goal: undefined, draft: undefined, saved: "saved", spellcheck: false, beside: undefined },
      goalsAsked: new Set(),
      draftAsked: new Set(),
      detailsAsked: new Set(),
      detailsChanged: new Set(),
      scroll: 0,
    };
    record.host.dataset["workspace"] = manifest.id;
    hosted.set(manifest.id, record);
    view.append(record.host);
    record.mounted = manifest.mount(record.host, toolboxFor(record));
    return record;
  };

  /**
   * Put this workspace on screen. The one leaving is hidden, not taken down,
   * and told (`hide`), so it can save what is waiting — leaving a workspace is
   * one of the moments ADR-0028 saves at — and stop answering the window's
   * keys. Each keeps its own place in the window's scroll.
   */
  const bringUp = (manifest: WorkspaceManifest): void => {
    if (active?.manifest.id === manifest.id) return;
    const leaving = active;
    if (leaving !== undefined) {
      // The keys leave with it (the one focus rule, `dialog-focus.ts`): a
      // workspace out of sight must not keep them, or the one arriving, seeing
      // them taken, would not take them — and the writer would have to click.
      const had = leaving.host.ownerDocument.activeElement;
      if (had instanceof HTMLElement && leaving.host.contains(had)) had.blur();
      leaving.scroll = view.scrollTop;
      // Told while it is still on screen, so what it reads of itself — a
      // scroll, a caret's place — is real: WebKit lays nothing out in a hidden
      // host, and read there a scroll is 0 (2026-12-02).
      leaving.mounted?.hide?.();
      leaving.host.hidden = true;
    }
    const arriving = hosted.get(manifest.id);
    if (arriving === undefined) {
      active = put(manifest);
      // Hosts are put up in the order their tabs were first chosen.
      drawPills(active);
      active.host.hidden = false;
      view.scrollTop = 0;
      return;
    }
    active = arriving;
    arriving.host.hidden = false;
    drawPills(arriving);
    view.scrollTop = arriving.scroll;
    arriving.mounted?.show?.();
  };

  /**
   * Take down a workspace the project no longer shows. Its files are not
   * touched: this is the same leaving as closing the project, so it saves
   * first, and one whose save failed stays up, out of sight, to be tried
   * again when the project closes.
   */
  const release = async (record: Hosted): Promise<boolean> => {
    const down = (await record.mounted?.unmount()) ?? true;
    if (!down) return false;
    record.dispose();
    record.host.remove();
    hosted.delete(record.manifest.id);
    return true;
  };

  // The Hotkeys lists name these workspaces' tabs, and no others.
  offerWorkspaces(screen.workspaces);

  let ready = false;
  const bar = workspaceBar(screen.workspaces, screen.shown, (manifest) => {
    if (ready) bringUp(manifest);
  }, (shownNow) => {
    if (!ready) return;
    for (const record of [...hosted.values()]) {
      if (!shownNow.includes(record.manifest) && record !== active) void release(record);
    }
  });
  // Alt and a tab's key, or Alt+Left and Alt+Right, choose a tab as a click
  // does. Heard first, so the webview never takes Alt+Left for Back; and not
  // while a dialog has the writer's attention.
  /**
   * View ▸ Hotkeys for the workspace on screen, over it, or closed if it is
   * open (the toolbox survey, 1f). Answers whether anything happened.
   */
  const showHotkeys = (record: Hosted | undefined = active): boolean => {
    if (record === undefined || record !== active) return false;
    const { id, name } = record.manifest;
    const back = (): void => record.mounted?.focus?.();
    return toggleHotkeysDialog(record.host, {
      workspace: { id, name },
      openSettings: (closed) => screen.openSettings({ into: record.host, closed, opensAt: "Hotkeys" }),
      closed: back,
    });
  };
  const askedForTab = (event: KeyboardEvent): void => {
    // A key Settings is recording is the writer's new key, not a command.
    if (isCapturedKey(event)) return;
    // Ctrl+K, the application's own, wherever focus is: no workspace hears it.
    if (GLOBAL_KEYS.matches(HOTKEYS_KEY, event)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) showHotkeys();
      return;
    }
    const dialogOpen = document.querySelector("dialog[open]") !== null;
    const to = dialogOpen ? undefined : workspaceAsked(bar.shown(), bar.selected(), event);
    if (to !== undefined) {
      event.preventDefault();
      if (!event.repeat) bar.select(to);
      return;
    }
    // Then the workspace on screen's own keys, through the registry (the
    // toolbox survey, 1h); a zoom key no one answers never zooms the window.
    answerWindowKey(active?.manifest.id, event, dialogOpen);
  };
  window.addEventListener("keydown", askedForTab, true);
  // Ctrl+A off a field selects the words of the workspace on screen, or
  // nothing: never the whole window (`select-all.ts`, 2026-12-03).
  hearSelectAll();
  const stopSelectingAll = selectAllWith(() => active?.mounted?.selectAll?.());

  into.replaceChildren(
    element("div", { className: "shell" }, [
      bar.element,
      view,
      ...fades,
      // The draft pill a row above the name, on its left edge, so the two
      // read as a pair; the Goal pill stays beside the name (2026-12-04).
      element("div", { className: "pills pills--left" }, [
        draft.pill,
        element("div", { className: "pills__row" }, [projectName, goal]),
      ]),
      element("div", { className: "pills pills--right" }, [spelling, counts, saved.pill]),
    ]),
  );

  // **Said beside the workspace that could not load, without taking the shell
  // down and putting it back up.** Remounting would mount the workspace again,
  // which would fail again, which would report again — a loop rather than a
  // message.
  const report = (wrong: string): void => void (active?.host ?? view).append(troublePanel(wrong));

  ready = true;
  bringUp(first(bar.shown()));

  /**
   * Every workspace that is up comes down, the one on screen last. One that
   * cannot (its last save failed) keeps the project open, and is put on screen
   * so the writer sees why.
   */
  const unmount = async (): Promise<boolean> => {
    const order = [...hosted.values()].sort((one, other) => Number(one === active) - Number(other === active));
    for (const record of order) {
      if (await release(record)) continue;
      const index = bar.shown().indexOf(record.manifest);
      if (index !== -1) bar.select(index);
      else bringUp(record.manifest);
      return false;
    }
    window.removeEventListener("keydown", askedForTab, true);
    stopSelectingAll();
    bar.dispose();
    namePillDrawn.dispose();
    return true;
  };
  const openSettingsOnScreen = (): void => {
    const record = active;
    if (record === undefined) return;
    screen.openSettings({ into: record.host, closed: () => record.mounted?.focus?.() });
  };
  return { gestures, unmount, report, showWorkspaces: bar.show, openSettings: openSettingsOnScreen };
}

/** What the save pill says, in words, for a screen reader. */
const SAVE_LABELS: Readonly<Record<SaveState, string>> = {
  saved: "Saved",
  unsaved: "Not yet saved",
  saving: "Saving",
};

/**
 * The save pill (the desk design, §2.3, §4): a 32px square holding one icon —
 * `save-check` in the affirm colour when the work is on disk, `save` dimmed
 * when it is not, and `save` pulsing while a save is under way. The state is
 * told to it; it never decides.
 *
 * A save on a local disk lands in a few milliseconds, too quick to see. So once
 * `saving` is shown it stays for the whole saving look (`--duration-saving`,
 * three seconds: three pulses, one a second), and a save that succeeded turns
 * green only when that is up. Work changed meanwhile is drawn at once, dimmed:
 * the green check never stands over unsaved work. Only the pill waits: the save
 * itself, and the state it reports, do not.
 */
function savePill(): { readonly pill: HTMLElement; readonly set: (state: SaveState) => void } {
  const drawings = {
    saved: createElement(SaveCheck as IconNode, { class: "pill__icon" }),
    unsaved: createElement(Save as IconNode, { class: "pill__icon" }),
    saving: createElement(Save as IconNode, { class: "pill__icon" }),
  };
  const pill = element("span", { className: "pill pill--save", role: "status" });
  // While the saving look runs: its timer, and whether the save has landed.
  let showing: ReturnType<typeof setTimeout> | undefined;
  let landed = false;
  const stop = (): void => {
    clearTimeout(showing);
    showing = undefined;
  };
  const set = (state: SaveState): void => {
    if (state === "unsaved") {
      stop();
      draw("unsaved");
      return;
    }
    if (state === "saving") {
      landed = false;
      if (showing === undefined && pill.dataset["state"] !== "saving") {
        draw("saving");
        showing = setTimeout(() => {
          showing = undefined;
          if (landed) draw("saved");
        }, tokenMilliseconds("--duration-saving", 0));
      }
      return;
    }
    // `saved`: shown now if the saving look is over (or never ran), else when it is.
    landed = true;
    if (showing === undefined) draw("saved");
  };
  const draw = (state: SaveState): void => {
    // Drawn again unchanged, as the pills are when the paper loses the keys: left as it is (`say`).
    if (pill.dataset["state"] === state && pill.firstChild !== null) return;
    pill.dataset["state"] = state;
    pill.setAttribute("aria-label", SAVE_LABELS[state]);
    const icon = drawings[state].cloneNode(true) as SVGElement;
    icon.setAttribute("aria-hidden", "true");
    pill.replaceChildren(icon);
  };
  set("saved");
  return { pill, set };
}

/**
 * The draft pill: one icon and the draft's name, as the workspace says it —
 * Lucide's Lock for a locked draft, CircleQuestionMark for an open one — and
 * hidden while the workspace says none. Its words for a screen reader, and
 * its tooltip, are the workspace's too.
 */
/**
 * Put `text` in a pill, changing the words of the text node it has rather than
 * putting a new one in its place (2026-12-03). The pills are drawn again when
 * the paper loses the keys, which a press on a pill does; WebKitGTK drops the
 * click of a press whose node has left the document, so a pill whose words
 * were swapped under the pointer did not open what it opens.
 */
function say(into: HTMLElement, text: string): void {
  const words = into.firstChild;
  if (words instanceof Text && words === into.lastChild) {
    if (words.data !== text) words.data = text;
  } else into.textContent = text;
}

function draftPill(): { readonly pill: HTMLButtonElement; readonly set: (draft: DraftPill | undefined) => void } {
  const name = element("span", { className: "pill__draft-name" });
  const pill = element("button", { className: "pill pill--draft", type: "button", hidden: true });
  const icons = { locked: icon(Lock, "pill__draft-icon"), open: icon(CircleQuestionMark, "pill__draft-icon") };
  const set = (draft: DraftPill | undefined): void => {
    pill.hidden = draft === undefined;
    if (draft === undefined) return;
    pill.dataset["draft"] = draft.locked ? "locked" : "open";
    pill.setAttribute("aria-label", draft.label);
    // The pill shows only an icon and a bare name, so the tooltip says it in full (2026-12-03).
    pill.title = draft.label;
    say(name, draft.text);
    const shown = draft.locked ? icons.locked : icons.open;
    if (pill.firstChild !== shown) pill.replaceChildren(shown, name);
  };
  return { pill, set };
}

/**
 * The workspace on screen.
 *
 * A shell with no workspaces is a window with nothing in it, and a registry
 * that ended up empty is the kind of silent failure `docs/STANDARDS.md` says to
 * make loud rather than to render as a blank page.
 */
function first(workspaces: readonly WorkspaceManifest[]): WorkspaceManifest {
  const found = workspaces[0];
  if (found === undefined) throw new Error("the shell was given no workspace to host.");
  return found;
}

/**
 * The workspace bar: a pill floating over the top of the paper (the desk
 * design, §2.3), one tab for each workspace the project shows, named by its
 * manifest — never by the shell.
 *
 * The first is active to begin with. Clicking a tab selects it, and so do its
 * keys (`workspace-keys.ts`); `chosen` is told which workspace that is.
 *
 * **Which tabs** is the project's: every workspace offered that is `alwaysOn`
 * or in `shown` (`undefined` is every one). `show` draws them again when the
 * project's details change; the tab selected stays selected if it is still
 * shown, and otherwise the first is, and `drawn` is told which are shown now.
 *
 * **Beside it, a workspace's own pill** (`pills.setBesideBar`): just right of
 * the tabs, the panels' gap between them, the tabs staying centred. Where the
 * window leaves too little room for it there, it drops to a row of its own
 * under the bar, centred, the same gap above it — never over the tabs and
 * never off the window's edge.
 */
function workspaceBar(
  offered: readonly WorkspaceManifest[],
  initially: readonly string[] | undefined,
  chosen: (workspace: WorkspaceManifest) => void,
  drawn: (shown: readonly WorkspaceManifest[]) => void,
): {
  readonly element: HTMLElement;
  readonly selected: () => number;
  readonly select: (index: number) => void;
  /** The workspaces whose tabs are drawn, in order. */
  readonly shown: () => readonly WorkspaceManifest[];
  readonly show: (shown: readonly string[] | undefined) => void;
  /** The pill beside the tabs, or none. */
  readonly setBeside: (pill: HTMLElement | undefined) => void;
  /** Stop watching the window's width. */
  readonly dispose: () => void;
} {
  const pill = element("div", { className: "workspace-bar__pill", role: "tablist" });
  const beside = element("div", { className: "workspace-bar__beside", hidden: true });
  const strip = element("div", { className: "workspace-bar" }, [pill, beside]);
  // Beside the tabs if its cell has the room, and a row lower if not. Measured
  // beside them each time, so a pill that fits again goes back.
  const fit = (): void => {
    strip.classList.remove("workspace-bar--stacked");
    const shown = beside.firstElementChild as HTMLElement | null;
    if (beside.hidden || shown === null) return;
    strip.classList.toggle("workspace-bar--stacked", shown.offsetWidth > beside.clientWidth);
  };
  const watching = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(fit);
  watching?.observe(strip);
  const setBeside = (shown: HTMLElement | undefined): void => {
    const was = beside.firstElementChild as HTMLElement | null;
    // The same pill again (the pills drawn afresh): left in place, so a press
    // on it still clicks (`say`).
    if ((shown ?? null) === was && beside.childNodes.length === (was === null ? 0 : 1)) return;
    if (was !== null) watching?.unobserve(was);
    beside.replaceChildren(...(shown === undefined ? [] : [shown]));
    beside.hidden = shown === undefined;
    // Its own width changes too: a longer name, the fonts arriving.
    if (shown !== undefined) watching?.observe(shown);
    fit();
  };
  let visible: readonly WorkspaceManifest[] = [];
  let tabs: HTMLButtonElement[] = [];
  let selected = 0;
  const select = (index: number): void => {
    selected = index;
    tabs.forEach((tab, at) => tab.setAttribute("aria-selected", String(at === index)));
    const workspace = visible[index];
    if (workspace !== undefined) chosen(workspace);
  };
  const show = (shown: readonly string[] | undefined): void => {
    const was = visible[selected]?.id;
    visible = offered.filter((workspace) => workspace.alwaysOn === true || shown === undefined || shown.includes(workspace.id));
    tabs = visible.map((workspace, index) => {
      const tab = element(
        "button",
        { type: "button", className: "workspace-bar__tab", role: "tab", ariaSelected: "false" },
        [icon(workspace.icon, "workspace-bar__icon"), element("span", { textContent: workspace.name })],
      );
      // The click leaves the focus where it was, so the writer keeps their caret.
      tab.addEventListener("mousedown", (event) => event.preventDefault());
      tab.addEventListener("click", () => select(index));
      return tab;
    });
    pill.replaceChildren(...tabs);
    select(Math.max(0, visible.findIndex((workspace) => workspace.id === was)));
    drawn(visible);
  };
  show(initially);
  return {
    element: strip,
    selected: () => selected,
    select,
    shown: () => visible,
    show,
    setBeside,
    dispose: () => watching?.disconnect(),
  };
}
