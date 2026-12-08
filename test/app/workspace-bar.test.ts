/**
 * The workspace bar (the desk design, §2.3): one tab for each workspace in the
 * registry, named by its manifest, the first of them active. A click selects a
 * tab, and so do Alt and its manifest key, and Alt+Left and Alt+Right.
 */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountShell, type MountedShell } from "../../app/src/shell/shell.ts";
import type { Toolbox, WorkspaceManifest } from "../../app/src/shell/workspace.ts";
import { WORKSPACES } from "../../app/src/workspaces/registry.ts";
import { offerWorkspaces } from "../../app/src/shell/hotkeys.ts";
import { COMMANDS, commandById, hintOf, withWorkspaceTabs } from "../../app/src/workspaces/editor/commands.ts";
import { glanceAt } from "../../app/src/shell/hotkeys.ts";
import { chordHint } from "../../app/src/screens/shortcuts.ts";

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
const editor = readFileSync(join(style, "editor.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = [...editor.matchAll(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "gm"))];
  if (found.length === 0) throw new Error(`no rule for ${selector}`);
  return found.map((match) => match[1]).join("\n");
}

/** Shells put up by a test, taken down after it so their keys stop listening. */
const up: MountedShell[] = [];
afterEach(async () => {
  await Promise.all(up.splice(0).map((shell) => shell.unmount()));
  document.body.replaceChildren();
});

/** How many times each workspace was mounted, and how many taken down. */
const mounts = new Map<string, { mounted: number; unmounted: number }>();

function shellOf(workspaces: readonly WorkspaceManifest[], shown?: readonly string[]): HTMLElement {
  const into = document.createElement("div");
  document.body.append(into);
  const quiet = (): (() => void) => () => {};
  mounts.clear();
  const shell = mountShell(into, {
    project: { path: "/p", marker: { name: "Big Fish" } } as never,
    filesystem: {} as never,
    workspaces: workspaces.map((w) => ({
      ...w,
      mount: (host: HTMLElement) => {
        const count = mounts.get(w.id) ?? { mounted: 0, unmounted: 0 };
        mounts.set(w.id, count);
        count.mounted += 1;
        host.append(Object.assign(document.createElement("p"), { className: `mounted-${w.id}`, textContent: w.name }));
        return {
          unmount: async () => {
            count.unmounted += 1;
            return true;
          },
        };
      },
    })),
    onClose: () => {},
    onHome: () => {},
    whenSwitchedAway: quiet,
    whenSwitchedBack: quiet,
    chooseCopyLocation: async () => undefined,
    choosePdfLocation: async () => undefined,
    askToEditDetails: () => {},
    shown,
    openSettings: () => {},
    ledger: () => undefined,
  });
  up.push(shell);
  return into;
}

const tabsOf = (into: HTMLElement): HTMLButtonElement[] => [...into.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const selectedOf = (into: HTMLElement): string[] =>
  tabsOf(into)
    .filter((tab) => tab.getAttribute("aria-selected") === "true")
    .map((tab) => tab.textContent!);

/** A key pressed on whatever holds the focus, as the window would see it. */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}
const alt = (key: string): KeyboardEvent => press(key, { altKey: true });

describe("the workspace bar", () => {
  it("has Editor, Notes and Plan tabs, each with a Lucide icon, and Editor is the active one", () => {
    const tabs = [...shellOf(WORKSPACES).querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Editor", "Notes", "Plan"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    for (const tab of tabs) expect(tab.querySelector("svg.workspace-bar__icon")).not.toBeNull();
  });

  it("takes a tab from every manifest, never from the shell", () => {
    const second: WorkspaceManifest = { ...WORKSPACES[0]!, id: "other", name: "Elsewhere" };
    const tabs = [...shellOf([...WORKSPACES, second]).querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Editor", "Notes", "Plan", "Elsewhere"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false", "false"]);
  });

  it("is a raised pill with a strong border and a shadow, active tab in the accent", () => {
    const pill = rule(".workspace-bar__pill");
    expect(pill).toContain("background: var(--colour-raised)");
    expect(pill).toContain("var(--colour-border-strong)");
    expect(pill).toContain("box-shadow: var(--shadow-float)");
    expect(rule('.workspace-bar__tab[aria-selected="true"]')).toContain("var(--colour-accent)");
    expect(rule(".workspace-bar__tab")).toContain("var(--colour-muted)");
  });
});

describe("choosing a tab", () => {
  it("Alt+1, Alt+2 and Alt+3 select Editor, Notes and Plan, by the manifests' keys", () => {
    const into = shellOf(WORKSPACES);
    expect(WORKSPACES.map((workspace) => workspace.key)).toEqual(["1", "2", "3"]);
    expect(alt("2").defaultPrevented).toBe(true);
    expect(selectedOf(into)).toEqual(["Notes"]);
    alt("3");
    expect(selectedOf(into)).toEqual(["Plan"]);
    alt("1");
    expect(selectedOf(into)).toEqual(["Editor"]);
  });

  it("Alt+Left and Alt+Right step through the tabs and go round at the ends, kept from the webview's Back and Forward", () => {
    const into = shellOf(WORKSPACES);
    const right = alt("ArrowRight");
    expect(right.defaultPrevented).toBe(true);
    expect(selectedOf(into)).toEqual(["Notes"]);
    alt("ArrowRight");
    expect(selectedOf(into)).toEqual(["Plan"]);
    alt("ArrowRight");
    expect(selectedOf(into)).toEqual(["Editor"]);
    const left = alt("ArrowLeft");
    expect(left.defaultPrevented).toBe(true);
    expect(selectedOf(into)).toEqual(["Plan"]);
    alt("ArrowLeft");
    expect(selectedOf(into)).toEqual(["Notes"]);
  });

  it("is heard wherever the focus is, even where something stops the key on its way out", () => {
    const into = shellOf(WORKSPACES);
    const field = document.createElement("div");
    field.tabIndex = 0;
    field.addEventListener("keydown", (event) => event.stopPropagation());
    into.querySelector(".workspace")!.append(field);
    field.focus();
    alt("3");
    expect(selectedOf(into)).toEqual(["Plan"]);
  });

  it("a click on a tab does what its key does, and leaves the focus where it was", () => {
    const into = shellOf(WORKSPACES);
    const [editor, notes, plan] = tabsOf(into);
    notes!.click();
    expect(selectedOf(into)).toEqual(["Notes"]);
    plan!.click();
    expect(selectedOf(into)).toEqual(["Plan"]);
    editor!.click();
    expect(selectedOf(into)).toEqual(["Editor"]);
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    notes!.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it("mounts each workspace the first time its tab is chosen, and keeps it mounted, out of sight, after", () => {
    const into = shellOf(WORKSPACES);
    const hostOf = (id: string) => into.querySelector<HTMLElement>(`.workspace[data-workspace="${id}"]`);
    expect(mounts.has("notes")).toBe(false);
    alt("2");
    alt("3");
    tabsOf(into)[1]!.click();
    alt("1");
    expect(mounts.get("editor")).toEqual({ mounted: 1, unmounted: 0 });
    expect(mounts.get("notes")).toEqual({ mounted: 1, unmounted: 0 });
    expect(mounts.get("plan")).toEqual({ mounted: 1, unmounted: 0 });
    // One on screen at a time; the others are still there, hidden.
    expect(hostOf("editor")!.hidden).toBe(false);
    expect(hostOf("notes")!.hidden).toBe(true);
    expect(hostOf("plan")!.hidden).toBe(true);
    expect(into.querySelector(".mounted-editor")?.isConnected).toBe(true);
    expect(into.querySelector(".mounted-notes")?.isConnected).toBe(true);
  });

  it("tells the workspace it leaves to step aside, and the one it reaches that it is back", () => {
    const told: string[] = [];
    const quietly = WORKSPACES.map((workspace) => ({
      ...workspace,
      mount: () => ({
        unmount: async () => true,
        hide: () => void told.push(`hide ${workspace.id}`),
        show: () => void told.push(`show ${workspace.id}`),
      }),
    }));
    const into = document.createElement("div");
    document.body.append(into);
    const shell = mountShell(into, {
      project: { path: "/p", marker: { name: "Big Fish" } } as never,
      filesystem: {} as never,
      workspaces: quietly,
      onClose: () => {},
      onHome: () => {},
      whenSwitchedAway: () => () => {},
      whenSwitchedBack: () => () => {},
      chooseCopyLocation: async () => undefined,
      choosePdfLocation: async () => undefined,
      askToEditDetails: () => {},
      openSettings: () => {},
      ledger: () => undefined,
    });
    up.push(shell);
    alt("2");
    alt("1");
    alt("2");
    // Notes is mounted on screen the first time, so it is not told it is back.
    expect(told).toEqual(["hide editor", "hide notes", "show editor", "hide editor", "show notes"]);
  });

  it("keeps each workspace's own save pill, counts and spellcheck, and shows the one on screen", async () => {
    const said = WORKSPACES.map((workspace) => ({
      ...workspace,
      mount: (_host: HTMLElement, context: Toolbox) => {
        if (workspace.id === "editor") {
          context.pills.setStatus("p. ~1 / 1 | w. 3");
          context.pills.setSpellcheck(true);
        } else {
          context.pills.setStatus("w. 12");
          context.pills.setSaved("unsaved");
        }
        return { unmount: async () => true };
      },
    }));
    const into = document.createElement("div");
    document.body.append(into);
    up.push(
      mountShell(into, {
        project: { path: "/p", marker: { name: "Big Fish" } } as never,
        filesystem: {} as never,
        workspaces: said,
        onClose: () => {},
        onHome: () => {},
        whenSwitchedAway: () => () => {},
        whenSwitchedBack: () => () => {},
        chooseCopyLocation: async () => undefined,
        choosePdfLocation: async () => undefined,
        askToEditDetails: () => {},
        openSettings: () => {},
        ledger: () => undefined,
      }),
    );
    const counts = into.querySelector<HTMLElement>(".pill--counts")!;
    const save = into.querySelector<HTMLElement>(".pill--save")!;
    const spelling = into.querySelector<HTMLElement>(".pill--spellcheck")!;
    expect([counts.textContent, save.dataset["state"], spelling.hidden]).toEqual(["p. ~1 / 1 | w. 3", "saved", false]);
    alt("2");
    expect([counts.textContent, save.dataset["state"], spelling.hidden]).toEqual(["w. 12", "unsaved", true]);
    alt("1");
    expect([counts.textContent, save.dataset["state"], spelling.hidden]).toEqual(["p. ~1 / 1 | w. 3", "saved", false]);
  });

  it("takes down every workspace that is up when the project closes, and stays open if one cannot come down", async () => {
    let refuse = true;
    const stubborn = WORKSPACES.map((workspace) => ({
      ...workspace,
      mount: () => ({ unmount: async () => workspace.id !== "notes" || !refuse }),
    }));
    const into = document.createElement("div");
    document.body.append(into);
    const shell = mountShell(into, {
      project: { path: "/p", marker: { name: "Big Fish" } } as never,
      filesystem: {} as never,
      workspaces: stubborn,
      onClose: () => {},
      onHome: () => {},
      whenSwitchedAway: () => () => {},
      whenSwitchedBack: () => () => {},
      chooseCopyLocation: async () => undefined,
      choosePdfLocation: async () => undefined,
      askToEditDetails: () => {},
      openSettings: () => {},
      ledger: () => undefined,
    });
    alt("2");
    alt("1");
    // Notes' last save failed: the project stays open, and Notes is put on screen.
    expect(await shell.unmount()).toBe(false);
    expect(selectedOf(into)).toEqual(["Notes"]);
    refuse = false;
    expect(await shell.unmount()).toBe(true);
  });

  it("leaves other keys alone: Alt+Enter, the menus' Alt+F, E and V, Ctrl+1, a bare 1, and Alt+4 with no fourth tab", () => {
    const into = shellOf(WORKSPACES);
    for (const event of [alt("Enter"), alt("f"), alt("e"), alt("v"), alt("4"), press("1"), press("1", { ctrlKey: true }), press("ArrowRight")]) {
      expect(event.defaultPrevented, event.key).toBe(false);
    }
    expect(press("2", { altKey: true, ctrlKey: true }).defaultPrevented).toBe(false);
    expect(selectedOf(into)).toEqual(["Editor"]);
  });

  it("is not heard while a dialog has the writer's attention", () => {
    const into = shellOf(WORKSPACES);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    expect(alt("2").defaultPrevented).toBe(false);
    expect(selectedOf(into)).toEqual(["Editor"]);
  });

  it("stops listening once the shell is down", async () => {
    const into = shellOf(WORKSPACES);
    await up.pop()!.unmount();
    alt("2");
    expect(selectedOf(into)).toEqual(["Editor"]);
  });

  it("takes a fourth tab's key from its manifest", () => {
    const fourth: WorkspaceManifest = { ...WORKSPACES[0]!, id: "other", name: "Elsewhere", key: "4" };
    const into = shellOf([...WORKSPACES, fourth]);
    alt("4");
    expect(selectedOf(into)).toEqual(["Elsewhere"]);
    alt("ArrowRight");
    expect(selectedOf(into)).toEqual(["Editor"]);
  });
});

describe("the tab keys in the command table and the Hotkeys list", () => {
  // Read from the workspaces offered now, as the application says them at launch (`main.ts`).
  beforeEach(() => offerWorkspaces(WORKSPACES));
  // The application offers no workspaces until it says so; the next file in this process starts there too.
  afterAll(() => offerWorkspaces([]));
  const tab = (id: string) => withWorkspaceTabs().find((command) => command.id === id);

  it("are not written in the command table: the registry is where they come from", () => {
    for (const workspace of WORKSPACES) expect(commandById(`workspace-${workspace.id}`)).toBeUndefined();
    offerWorkspaces([]);
    expect(withWorkspaceTabs()).toEqual(COMMANDS);
  });

  it("name each workspace in the registry, with its manifest key, as [Alt + 1] and so on", () => {
    for (const workspace of WORKSPACES) {
      const command = tab(`workspace-${workspace.id}`)!;
      expect(command.label).toBe(workspace.name);
      // Control and the key on a Mac, where Option and a digit types a character (2026-12-06).
      expect(command.chord).toEqual({ key: workspace.key, alt: true, mac: { key: workspace.key, ctrl: true } });
      expect(hintOf(command)).toBe(`[Alt + ${workspace.key}]`);
    }
    expect(hintOf(commandById("previous-workspace")!)).toBe("[Alt + Left]");
    expect(hintOf(commandById("next-workspace")!)).toBe("[Alt + Right]");
  });

  it("are answered by the shell, not the Editor, and run nothing there", () => {
    const ids = [...WORKSPACES.map((workspace) => `workspace-${workspace.id}`), "previous-workspace", "next-workspace"];
    for (const id of ids) {
      expect(tab(id), id).toMatchObject({ keys: "elsewhere", listedUnder: "View" });
      expect(tab(id)!.menu, id).toBeUndefined();
    }
  });

  it("claim no key another command claims anywhere, nor the menus' Alt+F, E and V", () => {
    const tabKeys = new Set(["1", "2", "3", "arrowleft", "arrowright"]);
    const others = COMMANDS.filter((command) => !/workspace/.test(command.id) && command.chord?.alt === true);
    for (const command of others) {
      for (const key of [command.chord!.key, ...(command.chord!.alsoKeys ?? [])]) {
        expect(tabKeys.has(key.toLowerCase()), command.id).toBe(false);
      }
    }
    for (const letter of ["f", "e", "v", "enter"]) expect(tabKeys.has(letter)).toBe(false);
  });

  it("are listed under Everywhere in View ▸ Hotkeys, after Home and Save (the toolbox survey, 1f)", () => {
    const everywhere = glanceAt("editor").find((section) => section.heading === "Everywhere")!;
    const rows = everywhere.rows.map((row) => ({ label: row.label, hints: row.chords.map(chordHint) }));
    expect(rows.slice(2, WORKSPACES.length + 4)).toEqual([
      ...WORKSPACES.map((workspace) => ({ label: workspace.name, hints: [`[Alt + ${workspace.key}]`] })),
      { label: "Previous Workspace", hints: ["[Alt + Left]"] },
      { label: "Next Workspace", hints: ["[Alt + Right]"] },
    ]);
  });
});

describe("the tabs a project shows", () => {
  it("are the ones its details name, the always-on Editor among them whether named or not", () => {
    const into = shellOf(WORKSPACES, ["plan"]);
    expect(tabsOf(into).map((tab) => tab.textContent)).toEqual(["Editor", "Plan"]);
    // Alt and the key of a tab that is not shown asks for nothing.
    expect(alt("2").defaultPrevented).toBe(false);
    expect(selectedOf(into)).toEqual(["Editor"]);
    alt("3");
    expect(selectedOf(into)).toEqual(["Plan"]);
  });

  it("are every workspace for a project that never chose", () => {
    expect(tabsOf(shellOf(WORKSPACES, undefined)).map((tab) => tab.textContent)).toEqual(["Editor", "Notes", "Plan"]);
  });

  it("declare the files their work is kept in, so turning one off is known to leave them be", () => {
    expect(Object.fromEntries(WORKSPACES.map((workspace) => [workspace.id, workspace.files]))).toEqual({
      // Everything the Editor writes (ADR-0046, PR 2, step 9): the manuscript and each open
      // draft beside it, the locked drafts and their index, and the goals.
      editor: ["manuscript.fountain", "manuscript *.fountain", "drafts/", "drafts.md", "goals.md"],
      // A folder, named with its slash: every note in it is Notes' (ADR-0025, 2026-11-23). And the
      // old single note at the top, which Notes brings into the folder once (ADR-0045).
      notes: ["notes/", "notes.md"],
      plan: ["plan.md"],
    });
    expect(WORKSPACES.filter((workspace) => workspace.alwaysOn === true).map((workspace) => workspace.id)).toEqual(["editor"]);
  });
});

/**
 * **A workspace behind another keeps its layout** (pre-MVP trust fixes,
 * 2026-12-02). Hidden with `display: none`, the Editor's whole manuscript —
 * every line and every seam — was laid out afresh each time it came back:
 * 96 ms to the first frame in Chrome on 1,700 elements, 406 ms at a quarter
 * of the speed, and the lag the writer felt switching back. It now takes no
 * room and is not drawn, reached or restyled, and keeps its layout.
 */
describe("a workspace out of sight", () => {
  it("takes no room and is not drawn, but is never display: none", () => {
    const hidden = rule(".workspace[hidden]");
    expect(hidden).not.toMatch(/display:\s*none/);
    expect(hidden).toMatch(/content-visibility:\s*hidden/);
    expect(hidden).toMatch(/height:\s*0/);
    expect(hidden).toMatch(/overflow:\s*hidden/);
    // Inherited, so toggling it restyles every line: not used.
    expect(hidden).not.toMatch(/(^|[^-])visibility:/);
  });
});
