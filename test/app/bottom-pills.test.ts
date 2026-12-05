/**
 * The pills along the foot of the desk (the desk design, §2.3): the project's
 * name, the counts, the save state — and no full-width status bar.
 */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement, SpellCheck, type IconNode } from "lucide";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountShell } from "../../app/src/shell/shell.ts";
import type { Toolbox } from "../../app/src/shell/workspace.ts";
import { countsText, wordsBetween, wordsIn } from "../../src/screenplay/counts.ts";
import { wordCount } from "../../src/screenplay/project-files.ts";
import { editorStateFor } from "../../src/screenplay/editing.ts";
import { parse } from "../../src/screenplay/parse.ts";

const style = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "src", "style");
const editor = readFileSync(join(style, "editor.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const found = [...editor.matchAll(new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, "gm"))];
  if (found.length === 0) throw new Error(`no rule for ${selector}`);
  return found.map((match) => match[1]).join("\n");
}

function shell(): { into: HTMLElement; context: () => Toolbox } {
  const into = document.createElement("div");
  const quiet = (): (() => void) => () => {};
  let given: Toolbox | undefined;
  mountShell(into, {
    project: { path: "/p", marker: { name: "Big Fish" } } as never,
    filesystem: {} as never,
    workspaces: [
      {
        id: "x",
        name: "X",
        key: "1",
        icon: [],
        files: [],
        mount: (_host, context) => {
          given = context;
          return { unmount: async () => true };
        },
      },
    ],
    onClose: () => {},
    onHome: () => {},
    whenSwitchedAway: quiet,
    whenSwitchedBack: quiet,
    chooseCopyLocation: async () => undefined,
    choosePdfLocation: async () => undefined,
    askToEditDetails: () => {},
    openSettings: () => {},
    ledger: () => undefined,
  });
  return { into, context: () => given! };
}

describe("the bottom pills", () => {
  it("name the project at the left, and there is no status bar", () => {
    const { into } = shell();
    expect(into.querySelector(".statusbar")).toBeNull();
    expect(into.querySelector("footer")).toBeNull();
    expect(into.querySelector(".pills--left .pill--project")?.textContent).toBe("Big Fish");
  });

  /**
   * The draft pill a row up (2026-12-04): directly above the name, the same
   * left edge, a tight gap, so the two read as a pair; the Goal pill stays in
   * the bottom row beside the name. The left pills are a column, bottom row last.
   */
  it("stack the draft pill above the name, on the name's left edge, the Goal pill beside the name", () => {
    const { into } = shell();
    const left = into.querySelector<HTMLElement>(".pills--left")!;
    const draft = left.querySelector(".pill--draft")!;
    const row = left.querySelector(".pills__row")!;
    expect(draft.parentElement).toBe(left);
    // Above: earlier in a column laid out top to bottom.
    expect(draft.nextElementSibling).toBe(row);
    expect([...row.children].map((pill) => pill.classList[1])).toEqual(["pill--project", "pill--goal"]);
    expect(rule(".pills--left")).toContain("flex-direction: column");
    // One left edge: each line starts at the column's left.
    expect(rule(".pills--left")).toContain("align-items: flex-start");
    // The pills' one gap between the rows, as along a row (Noah's retest, 2026-12-05).
    expect(rule(".pills--left")).toContain("gap: var(--space-pill-gap)");
    expect(rule(".pills__row")).toContain("display: flex");
    expect(rule(".pills__row")).toContain("gap: var(--space-pill-gap)");
    const tokens = readFileSync(join(style, "tokens.css"), "utf8");
    expect(tokens).not.toMatch(/--space-pill-stack:/);
    // The side columns stop above both rows, so the scenes list never runs under the draft pill.
    expect(tokens).toContain("--space-column-foot: calc(var(--space-desk-foot) + var(--size-pill) + var(--space-pill-gap));");
    const panels = readFileSync(join(style, "panels.css"), "utf8");
    expect(panels).toContain("max-height: calc(var(--size-desk-height) - var(--space-panel-top) - var(--space-column-foot));");
  });

  describe("the name pill, capped (pre-MVP polish, 2026-12-03)", () => {
    const tokens = readFileSync(join(style, "tokens.css"), "utf8");
    const pillOf = (into: HTMLElement): HTMLButtonElement => into.querySelector<HTMLButtonElement>(".pill--project")!;
    /** Make the name wider than its room, as a long name is in the window. */
    const overflowing = (pill: HTMLElement, by: number): void => {
      const name = pill.querySelector<HTMLElement>(".pill__name")!;
      const text = pill.querySelector<HTMLElement>(".pill__name-text")!;
      Object.defineProperty(name, "clientWidth", { configurable: true, value: 144 });
      Object.defineProperty(text, "scrollWidth", { configurable: true, value: 144 + by });
    };
    afterEach(() => void Reflect.deleteProperty(window, "matchMedia"));

    it("is at most one constant's characters wide, about 18, and never grows past it", () => {
      expect(/--count-project-pill-chars:\s*(\d+);/.exec(tokens)![1]).toBe("18");
      const pill = rule(".pill--project");
      expect(pill).toMatch(/max-width: calc\(var\(--count-project-pill-chars\) \* var\(--size-character\) \+ var\(--space-roomy\) \* 2\)/);
      expect(tokens).toContain("--size-character: 1ch;");
      const name = rule(".pill__name");
      expect(name).toContain("overflow: hidden");
      expect(name).toContain("min-width: 0");
      // The name inside never wraps and never pushes: it slides under the fade.
      expect(rule(".pill__name-text")).toContain("display: inline-block");
    });

    it("fades the end of a name that does not fit, with tokens, and masks nothing (#159)", () => {
      const fade = rule(".pill__name::after");
      expect(fade).toContain("background: var(--image-project-pill-fade-end)");
      expect(fade).toContain("width: var(--size-project-pill-fade)");
      expect(rule(".pill__name::before")).toContain("background: var(--image-project-pill-fade-start)");
      expect(editor).toMatch(/\.pill--project\[data-overflowing="true"\] \.pill__name::after,\s*\.pill--project\[data-scrolling="true"\] \.pill__name::before \{\s*display: block;/);
      // Drawn in the pill's own colour, so it is the pill's edge the name fades into.
      expect(tokens).toContain("--image-project-pill-fade-end: linear-gradient(to right, transparent, var(--colour-raised));");
      expect(rule(".pill")).toContain("background: var(--colour-raised)");
      expect(editor).not.toMatch(/mask-image/);
    });

    it("keeps the whole name for a screen reader, as its name, with no system tooltip", () => {
      const { into } = shell();
      const pill = pillOf(into);
      expect(pill.textContent).toBe("Big Fish");
      expect(pill.getAttribute("aria-label")).toBe("Big Fish");
      expect(pill.hasAttribute("title")).toBe(false);
    });

    /**
     * Found in the real app at 1.16x text (2026-12-03): "Night Ferry", well
     * inside the cap, faded its last letter. The pill is as wide as the name,
     * a fraction of a pixel, and the two widths are whole pixels rounded each
     * its own way: one pixel apart with nothing cut. A pixel is not an
     * overflow; two are.
     */
    it("does not fade a name that fits, when its width and its room round a pixel apart", () => {
      const { into } = shell();
      const pill = pillOf(into);
      overflowing(pill, 1);
      window.dispatchEvent(new Event("resize"));
      expect(pill.dataset["overflowing"]).toBeUndefined();
      pill.dispatchEvent(new MouseEvent("mouseenter"));
      expect(pill.dataset["scrolling"]).toBeUndefined();
      pill.dispatchEvent(new MouseEvent("mouseleave"));
      overflowing(pill, 2);
      window.dispatchEvent(new Event("resize"));
      expect(pill.dataset["overflowing"]).toBe("true");
    });

    it("slides a long name to its end and back while the pointer or the keys are on it, and only then", () => {
      const { into } = shell();
      const pill = pillOf(into);
      overflowing(pill, 60);
      window.dispatchEvent(new Event("resize"));
      expect(pill.dataset["overflowing"]).toBe("true");
      expect(pill.dataset["scrolling"]).toBeUndefined();
      pill.dispatchEvent(new MouseEvent("mouseenter"));
      expect(pill.dataset["scrolling"]).toBe("true");
      expect(pill.style.getPropertyValue("--project-pill-shift")).toBe("-60px");
      pill.dispatchEvent(new MouseEvent("mouseleave"));
      expect(pill.dataset["scrolling"]).toBeUndefined();
      // Only the measured shift is set from code; the look is the stylesheet's.
      expect(pill.style.length).toBeLessThanOrEqual(1);
      pill.dispatchEvent(new FocusEvent("focus"));
      expect(pill.dataset["scrolling"]).toBe("true");
      pill.dispatchEvent(new FocusEvent("blur"));
      expect(pill.dataset["scrolling"]).toBeUndefined();
      // Over and back, at the start again, and round: slowly, by a token.
      const scrolling = rule('.pill--project[data-scrolling="true"] .pill__name-text');
      expect(scrolling).toContain("animation: project-pill-scroll var(--duration-project-pill-scroll) ease-in-out infinite");
      expect(editor).toMatch(/@keyframes project-pill-scroll \{[\s\S]*translateX\(var\(--project-pill-shift\)\)/);
    });

    it("leaves a name that fits alone, and does not move at all for a writer who asked for less motion", () => {
      const { into } = shell();
      const pill = pillOf(into);
      pill.dispatchEvent(new MouseEvent("mouseenter"));
      expect(pill.dataset["overflowing"]).toBeUndefined();
      expect(pill.dataset["scrolling"]).toBeUndefined();
      pill.dispatchEvent(new MouseEvent("mouseleave"));
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({ matches: query.includes("prefers-reduced-motion"), addEventListener: () => {}, removeEventListener: () => {} }),
      });
      overflowing(pill, 60);
      pill.dispatchEvent(new MouseEvent("mouseenter"));
      expect(pill.dataset["overflowing"]).toBe("true");
      expect(pill.dataset["scrolling"]).toBeUndefined();
      expect(editor).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^@]*\.pill--project\[data-scrolling="true"\] \.pill__name-text \{\s*animation: none;/);
    });
  });

  it("show the workspace's draft pill above the name, hidden until it says one, and tell it when pressed", () => {
    const { into, context } = shell();
    const pill = into.querySelector<HTMLButtonElement>(".pills--left .pill--draft")!;
    expect(pill.hidden).toBe(true);
    expect(pill.nextElementSibling?.firstElementChild?.classList.contains("pill--project")).toBe(true);
    context().pills.setDraft({ text: "1.1", locked: false, label: "Open draft, will lock as Draft 1.1" });
    expect(pill.hidden).toBe(false);
    expect(pill.textContent).toBe("1.1");
    expect(pill.dataset["draft"]).toBe("open");
    // Said in full to a screen reader and as the tooltip: the pill shows only the icon and the name.
    expect(pill.getAttribute("aria-label")).toBe("Open draft, will lock as Draft 1.1");
    expect(pill.title).toBe("Open draft, will lock as Draft 1.1");
    expect(pill.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    context().pills.setDraft({ text: "2", locked: true, label: "Locked draft: Draft 2" });
    expect(pill.dataset["draft"]).toBe("locked");
    expect(pill.querySelectorAll("svg")).toHaveLength(1);
    const pressed = vi.fn();
    context().pills.whenDraftAsked(pressed);
    pill.click();
    expect(pressed).toHaveBeenCalledOnce();
    context().pills.setDraft(undefined);
    expect(pill.hidden).toBe(true);
  });

  /**
   * Found in the real app (2026-12-03): a press on the Goal pill with the keys
   * in the paper blurs the paper, the counts are said again, and the pills
   * were drawn afresh — each pill's words a new text node. WebKitGTK drops a
   * click whose pressed node has left the document, so the Goals dialog never
   * opened. Drawn again, the pills keep every node they already had.
   */
  it("keep their nodes when drawn again, so a press that set it off still clicks", () => {
    const { into, context } = shell();
    const { pills } = context();
    const beside = document.createElement("button");
    pills.setGoal({ text: "0 / 1,000", label: "Today's goal: 0 of 1,000 words", kind: "daily", state: "progress" });
    pills.setDraft({ text: "12az.99", locked: false, label: "Open draft, will lock as Draft 12az.99" });
    pills.setStatus("p. ~1 / 1 | w. 4", { label: "Words in selection", holds: "p. ~1 / 1 | w. 50" });
    pills.setBesideBar(beside);
    const taken: Node[] = [];
    const watching = new MutationObserver(() => {});
    watching.observe(into, { childList: true, subtree: true });
    const words = (selector: string): Node => into.querySelector(selector)!.lastChild!;
    const before = [words(".pill--goal"), words(".pill--draft"), words(".pill--counts")];
    // The paper blurred by the press: the total again, and nothing else changed.
    pills.setStatus("p. ~1 / 1 | w. 50");
    pills.setBesideBar(beside);
    for (const record of watching.takeRecords()) taken.push(...record.removedNodes);
    watching.disconnect();
    expect(taken).toEqual([]);
    expect([words(".pill--goal"), words(".pill--draft"), words(".pill--counts")]).toEqual(before);
    expect(into.querySelector(".pill--counts")!.textContent).toBe("p. ~1 / 1 | w. 50");
    expect(into.contains(beside)).toBe(true);
  });

  it("show the workspace's counts at the right, and hide the pill until there are some", () => {
    const { into, context } = shell();
    const counts = into.querySelector<HTMLElement>(".pills--right .pill--counts")!;
    expect(counts.hidden).toBe(true);
    context().pills.setStatus("p. ~3 / 112 | w. 18,402");
    expect(counts.hidden).toBe(false);
    expect(counts.textContent).toBe("p. ~3 / 112 | w. 18,402");
  });

  /**
   * A selection's words in the total's place (Noah, after trying #180,
   * 2026-12-03): the pill says what the number is to a screen reader and as
   * its tooltip, brightens a step, and keeps the width of the line it
   * replaces, so the spellcheck pill beside it never moves.
   */
  it("show a selection's count in the total's place, say what it is, and keep the total's width", () => {
    const { into, context } = shell();
    const counts = into.querySelector<HTMLElement>(".pills--right .pill--counts")!;
    context().pills.setStatus("p. ~3 / 112 | w. 123", { label: "Words in selection", holds: "p. ~3 / 112 | w. 18,402" });
    expect(counts.textContent).toBe("p. ~3 / 112 | w. 123");
    expect(counts.title).toBe("Words in selection");
    expect(counts.getAttribute("aria-label")).toBe("Words in selection: p. ~3 / 112 | w. 123");
    expect(counts.dataset["holds"]).toBe("p. ~3 / 112 | w. 18,402");
    // The selection let go: the total again, and nothing of the selection left on the pill.
    context().pills.setStatus("p. ~3 / 112 | w. 18,402");
    expect(counts.textContent).toBe("p. ~3 / 112 | w. 18,402");
    expect(counts.hasAttribute("title")).toBe(false);
    expect(counts.hasAttribute("aria-label")).toBe(false);
    expect(counts.dataset["holds"]).toBeUndefined();
  });

  it("draw the counts in figures all one width, and hold a selection's pill to the total's width, the words where they were", () => {
    const counts = editor.match(/\.pill--counts \{([^}]*)\}/)![1]!;
    expect(counts).toContain("font-variant-numeric: tabular-nums");
    const holding = editor.match(/\.pill--counts\[data-holds\] \{([^}]*)\}/)![1]!;
    // A column: the line, and under it the total's line at no height, so the pill is as wide as the wider.
    expect(holding).toContain("flex-direction: column");
    expect(holding).toContain("align-items: flex-start");
    expect(holding).toContain("color: var(--colour-text)");
    const held = editor.match(/\.pill--counts\[data-holds\]::after \{([^}]*)\}/)![1]!;
    expect(held).toContain("content: attr(data-holds)");
    expect(held).toContain("height: 0");
    expect(held).toContain("visibility: hidden");
    expect(held).toContain("overflow: hidden");
  });

  it("put the save pill last, saved and green to begin with, and follow the state it is told", () => {
    const { into, context } = shell();
    const right = into.querySelector(".pills--right")!;
    const save = right.lastElementChild as HTMLElement;
    expect(save.classList.contains("pill--save")).toBe(true);
    expect(save.dataset["state"]).toBe("saved");
    expect(save.getAttribute("aria-label")).toBe("Saved");
    expect(save.querySelector("svg")).not.toBeNull();
    const drawn = (): string => save.innerHTML;
    const savedDrawing = drawn();

    context().pills.setSaved("saving");
    expect(save.dataset["state"]).toBe("saving");
    expect(save.getAttribute("aria-label")).toBe("Saving");
    expect(drawn()).not.toBe(savedDrawing);

    context().pills.setSaved("unsaved");
    expect(save.dataset["state"]).toBe("unsaved");
    context().pills.setSaved("saved");
    expect(drawn()).toBe(savedDrawing);
  });

  it("show no hover tooltip: the save pill and the Goal pill carry no title", () => {
    const { into, context } = shell();
    context().pills.setGoal({ text: "Today: 120 / 500", kind: "daily", state: "under" });
    context().pills.setStatus("p. ~3 / 112 | w. 18,402");
    for (const state of ["saving", "unsaved", "saved"] as const) {
      context().pills.setSaved(state);
      expect(into.querySelector("[title]"), state).toBeNull();
    }
    // The save pill still says what it shows to a screen reader.
    expect(into.querySelector(".pill--save")?.getAttribute("aria-label")).toBe("Saved");
  });

  describe("show a save for three seconds, three pulses, before the green check", () => {
    const tokens = readFileSync(join(style, "tokens.css"), "utf8");
    const token = (name: string): string =>
      new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)![1]!.trim();
    const look = token("duration-saving");
    const LOOK = 3000;
    afterEach(() => {
      vi.useRealTimers();
      document.documentElement.style.removeProperty("--duration-saving");
    });

    function saving(): { save: HTMLElement; told: Toolbox["pills"]["setSaved"] } {
      vi.useFakeTimers();
      document.documentElement.style.setProperty("--duration-saving", look);
      const { into, context } = shell();
      const save = into.querySelector<HTMLElement>(".pill--save")!;
      return { save, told: context().pills.setSaved };
    }

    it("lasts three seconds, pulsing once a second, and not at all under reduced motion", () => {
      expect(look).toBe("3s");
      // One pulse is bright, dim, bright; three of them fill the three seconds.
      expect(token("duration-save-pulse")).toBe("calc(var(--duration-saving) / 3)");
      expect(rule('.pill--save[data-state="saving"]')).toContain(
        "animation: pill-pulse var(--duration-save-pulse) ease-in-out infinite",
      );
      expect(rule('.pill--save[data-state="saving"]')).not.toContain("alternate");
      expect(editor).toMatch(
        /@keyframes pill-pulse \{\s*0%,\s*100% \{\s*opacity: 1;\s*\}\s*50% \{\s*opacity: var\(--opacity-save-dim\);\s*\}\s*\}/,
      );
      expect(editor).toMatch(
        /@media \(prefers-reduced-motion: reduce\) \{\s*\.pill--save\[data-state="saving"\] \{\s*animation: none;/,
      );
    });

    it("dims the save icon while there is unsaved work", () => {
      expect(rule('.pill--save[data-state="unsaved"]')).toContain("opacity: var(--opacity-save-dim)");
      expect(Number.parseFloat(token("opacity-save-dim"))).toBeLessThan(1);
      const { save, told } = saving();
      told("unsaved");
      expect(save.dataset["state"]).toBe("unsaved");
      expect(save.getAttribute("aria-label")).toBe("Not yet saved");
    });

    it("turns green only when the three seconds are up, for a save that landed at once", () => {
      const { save, told } = saving();
      told("unsaved");
      told("saving");
      told("saved");
      expect(save.dataset["state"]).toBe("saving");
      vi.advanceTimersByTime(LOOK - 1);
      expect(save.dataset["state"]).toBe("saving");
      vi.advanceTimersByTime(1);
      expect(save.dataset["state"]).toBe("saved");
      expect(save.getAttribute("aria-label")).toBe("Saved");
      // And it stays green until the work changes.
      vi.advanceTimersByTime(LOOK * 10);
      expect(save.dataset["state"]).toBe("saved");
      told("unsaved");
      expect(save.dataset["state"]).toBe("unsaved");
    });

    it("keeps pulsing for a save that takes longer, and turns green when it lands", () => {
      const { save, told } = saving();
      told("saving");
      vi.advanceTimersByTime(LOOK * 2);
      expect(save.dataset["state"]).toBe("saving");
      told("saved");
      expect(save.dataset["state"]).toBe("saved");
    });

    it("goes back to dim at once when the work changes mid-pulse, and never shows the green check", () => {
      const { save, told } = saving();
      // Every state the pill passes through, from the value each change replaced.
      const changes = new MutationObserver(() => {});
      changes.observe(save, { attributeFilter: ["data-state"], attributeOldValue: true });
      told("saving");
      told("saved");
      vi.advanceTimersByTime(LOOK / 2);
      told("unsaved");
      expect(save.dataset["state"]).toBe("unsaved");
      vi.advanceTimersByTime(LOOK * 2);
      expect(save.dataset["state"]).toBe("unsaved");

      // The next save pulses again, from the start, and this one is let finish.
      told("saving");
      expect(save.dataset["state"]).toBe("saving");
      told("saved");
      vi.advanceTimersByTime(LOOK - 1);
      expect(save.dataset["state"]).toBe("saving");
      vi.advanceTimersByTime(1);
      expect(save.dataset["state"]).toBe("saved");
      const seen = [...changes.takeRecords().map((change) => change.oldValue), save.dataset["state"]];
      expect(seen).toEqual(["saved", "saving", "unsaved", "saving", "saved"]);
    });

    it("never turns green after a save that left work unsaved, or that failed", () => {
      // The session reports `unsaved` when the save fails, or when words were
      // typed while it ran; the error itself is said elsewhere.
      const { save, told } = saving();
      told("saving");
      told("unsaved");
      expect(save.dataset["state"]).toBe("unsaved");
      vi.advanceTimersByTime(LOOK * 2);
      expect(save.dataset["state"]).toBe("unsaved");
    });

    it("keeps one saving look through a second save started during it", () => {
      const { save, told } = saving();
      told("saving");
      told("saved");
      vi.advanceTimersByTime(LOOK / 2);
      told("saving");
      vi.advanceTimersByTime(LOOK / 2);
      // The second save has not landed: still saving.
      expect(save.dataset["state"]).toBe("saving");
      told("saved");
      expect(save.dataset["state"]).toBe("saved");
    });
  });

  describe("show spellcheck, only while it is on", () => {
    it("is hidden to begin with, since spellcheck starts off", () => {
      const { into } = shell();
      const spelling = into.querySelector<HTMLElement>(".pill--spellcheck");
      expect(spelling === null || spelling.hidden).toBe(true);
    });

    it("appears just left of the counts when spellcheck is turned on, and goes when it is off", () => {
      const { into, context } = shell();
      context().pills.setStatus("p. ~3 / 112 | w. 18,402");
      const counts = into.querySelector<HTMLElement>(".pills--right .pill--counts")!;
      const spelling = into.querySelector<HTMLElement>(".pills--right .pill--spellcheck")!;

      context().pills.setSpellcheck(true);
      expect(spelling.hidden).toBe(false);
      expect(counts.previousElementSibling).toBe(spelling);
      expect(spelling.getAttribute("aria-label")).toBe("Spellcheck is on");

      context().pills.setSpellcheck(false);
      expect(spelling.hidden).toBe(true);
      context().pills.setSpellcheck(true);
      expect(spelling.hidden).toBe(false);
    });

    it("holds the spell-check icon, and is a status like the save pill: no button, no tooltip", () => {
      const { into, context } = shell();
      context().pills.setSpellcheck(true);
      const spelling = into.querySelector<HTMLElement>(".pill--spellcheck")!;
      const save = into.querySelector<HTMLElement>(".pill--save")!;
      const icon = spelling.querySelector("svg")!;
      expect(icon.innerHTML).toBe(createElement(SpellCheck as IconNode).innerHTML);
      expect(icon.classList.contains("pill__icon")).toBe(true);
      expect(icon.getAttribute("aria-hidden")).toBe("true");

      expect(spelling.tagName).toBe(save.tagName);
      expect(spelling.tagName).toBe("SPAN");
      expect(spelling.getAttribute("role")).toBe("status");
      expect(spelling.closest("button")).toBeNull();
      expect(spelling.querySelector("button")).toBeNull();
      expect(spelling.hasAttribute("tabindex")).toBe(false);
      expect(spelling.hasAttribute("title")).toBe(false);
      expect(spelling.querySelector("[title], title")).toBeNull();
    });

    it("is the save pill's size, in the ordinary text colour", () => {
      expect(rule(".pill--spellcheck")).toContain("width: var(--size-pill)");
      expect(rule(".pill--spellcheck")).toContain("padding: 0");
      expect(rule(".pill--save")).toContain("width: var(--size-pill)");
      expect(rule(".pill--spellcheck")).toContain("color: var(--colour-text)");
      expect(rule(".pill--spellcheck")).not.toContain("affirm");
    });
  });

  /**
   * Every pill along the foot wears the side panels' shadow (2026-12-05): the
   * name and the Goal pill too, in their row of their own, which a rule for
   * the strip's own children had left flat. A shadow takes no room.
   */
  it("each wear the side panels' shadow, the name and the Goal pill in their row included", () => {
    const { into } = shell();
    const pills = [...into.querySelectorAll<HTMLElement>(".pill")];
    expect(pills.map((pill) => pill.classList[1])).toEqual(["pill--draft", "pill--project", "pill--goal", "pill--spellcheck", "pill--counts", "pill--save"]);
    for (const pill of pills) expect(pill.matches(".pills .pill"), pill.className).toBe(true);
    expect(rule(".pills .pill")).toContain("box-shadow: var(--shadow-float)");
    const panels = readFileSync(join(style, "panels.css"), "utf8");
    expect(panels).toMatch(/\.panel \{[^}]*box-shadow: var\(--shadow-float\)/);
    // No room taken: neither margin nor border is given for it.
    expect(rule(".pills .pill")).not.toMatch(/margin|border|padding/);
  });

  it("are the design's: 32px raised pills, 12px from the edge, 12px apart, a green check and a pulse", () => {
    expect(rule(".pill")).toContain("height: var(--size-pill)");
    expect(rule(".pill")).toContain("background: var(--colour-raised)");
    expect(rule(".pill")).toContain("border-radius: var(--radius-float)");
    expect(rule(".pill")).toContain("padding: 0 var(--space-roomy)");
    expect(rule(".pills")).toContain("bottom: var(--space-desk-edge)");
    expect(rule(".pills")).toContain("gap: var(--space-pill-gap)");
    expect(rule(".pills--left")).toContain("left: var(--space-desk-edge)");
    expect(rule(".pills--right")).toContain("right: var(--space-desk-edge)");
    expect(rule(".pill--save")).toContain("width: var(--size-pill)");
    expect(rule('.pill--save[data-state="saved"]')).toContain("var(--colour-affirm)");
    expect(rule('.pill--save[data-state="saving"]')).toContain("animation: pill-pulse");
  });
});

describe("the counts", () => {
  it("read as the design has them, with thousands separated", () => {
    expect(countsText(3, 112, 18402)).toBe("p. ~3 / 112 | w. 18,402");
    expect(countsText(0, 0, 0)).toBe("p. ~0 / 0 | w. 0");
  });

  it("count the words the ledger counts, from the editor's document", () => {
    const script = "INT. KITCHEN - NIGHT\n\nRain on the glass.\n\nNELL\nSlow, but mine.\n\n/*\nCut words here.\n*/\n\nEXT. HARBOUR - DAWN\n";
    const document = parse(script);
    expect(wordCount(document)).toBeGreaterThan(0);
    expect(wordsIn(editorStateFor(document).doc)).toBe(wordCount(document));
  });
});

/**
 * The words in a selection (pre-MVP polish, 2026-12-03; Noah: "Text Selection
 * to show Relative Word Count"): by the ledger's rule — split on whitespace,
 * cut material (`omitted`) and the title page left out, a comment never a
 * word — and said in the counts pill in the total's place, `w. 123`
 * (Noah, after trying #180, 2026-12-03: it replaces the total, no "of").
 */
describe("the words in a selection", () => {
  const TITLED =
    "Title: Harbour Lights\nAuthor: Nell Quarry\n\nINT. KITCHEN - NIGHT\n\n[[c:1 tighten]]Rain on the glass.[[/c:1]]\n\nNELL\nSlow, but mine.\n\n/*\nCut words here.\n*/\n\nEXT. HARBOUR - DAWN\n";
  const doc = editorStateFor(parse(TITLED)).doc;
  /** The document position just inside the start of the first line whose text is `text`, and of its end. */
  const lineAt = (text: string): { from: number; to: number } => {
    let found: { from: number; to: number } | undefined;
    doc.forEach((node, offset) => {
      if (found === undefined && node.textContent === text) found = { from: offset + 1, to: offset + 1 + node.content.size };
    });
    if (found === undefined) throw new Error(`no line "${text}"`);
    return found;
  };

  it("is the whole count when the whole document is selected", () => {
    expect(wordsBetween(doc, 0, doc.content.size)).toBe(wordsIn(doc));
    expect(wordsBetween(doc, 0, doc.content.size)).toBe(wordCount(parse(TITLED)));
  });

  it("counts across several elements, and a word cut in two by the selection's edge as one", () => {
    const rain = lineAt("Rain on the glass.");
    const slow = lineAt("Slow, but mine.");
    // "ain on the glass." … "NELL" … "Slow,"
    expect(wordsBetween(doc, rain.from + 1, slow.from + 5)).toBe(4 + 1 + 1);
    expect(wordsBetween(doc, rain.from, rain.to)).toBe(4);
  });

  it("leaves out cut material and the title page, and never counts a comment's words", () => {
    const cut = lineAt("Cut words here.");
    expect(wordsBetween(doc, cut.from, cut.to)).toBe(0);
    // "tighten", the comment on the action, is not in the line's text at all.
    expect(wordsBetween(doc, lineAt("Rain on the glass.").from, lineAt("Rain on the glass.").to)).toBe(4);
    let titleEnd = 0;
    doc.forEach((node, offset) => {
      if (node.type.name === "title_line") titleEnd = offset + node.nodeSize;
    });
    expect(titleEnd).toBeGreaterThan(0);
    expect(wordsBetween(doc, 0, titleEnd)).toBe(0);
  });

  it("is nothing for a collapsed selection", () => {
    const rain = lineAt("Rain on the glass.");
    expect(wordsBetween(doc, rain.from + 2, rain.from + 2)).toBe(0);
  });

  it("is said in the counts pill in the total's place, by the same line: no \"of\"", () => {
    expect(countsText(3, 112, 123)).toBe("p. ~3 / 112 | w. 123");
    expect(countsText(3, 112, 18402)).toBe("p. ~3 / 112 | w. 18,402");
    // The surface's line takes the page, the pages and the words, as it always did.
    expect(countsText.length).toBe(3);
  });
});
