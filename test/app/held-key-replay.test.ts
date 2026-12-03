/**
 * **A held key, replayed through the Editor as WebKitGTK on Wayland delivers
 * it** (2026-12-02, after Noah's key log from Omarchy; `src/editing/key-repeat.ts`).
 *
 * The log showed the shape, and this replays it with invented numbers, timing
 * only. On Wayland GTK makes a held key's repeats itself, and each one reaches
 * the page as a **release and a press** of the same key, neither marked as a
 * repeat, **both dated with the first press's time**. The real release, when
 * the writer lets go, is dated when it happened. The webview hands the page
 * one event at a time, the next only once the last is handled and its typing
 * drawn; when that takes longer than the system's pace, the repeats wait in
 * line, the release behind them, and the typing runs on after the hand is off
 * the key. In the log: ~60 ms a keystroke against 25 ms between repeats, and
 * 2–2.5 s of typing after the release, nothing dropped.
 *
 * Here the real Editor is mounted, with its real pacer and its own `keydown`,
 * `keyup` and `beforeinput` handlers, on a clock the test keeps. The webview
 * is played as the log shows it: a press is handled, then asks `beforeinput`,
 * then — unless told no — types, costs what typing cost in the log, and is
 * drawn before the next event is handed over. A press the Editor cancels
 * costs next to nothing and types nothing.
 */
// @vitest-environment jsdom
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EditorView } from "prosemirror-view";
import { TextSelection } from "prosemirror-state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MountedWorkspace } from "../../app/src/shell/workspace.ts";
import { importProject } from "../../src/project/import.ts";
import { openProject } from "../../src/project/open.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { readFixtureBytes } from "../support/files.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";
import { fakeEngine } from "../support/spell-engine.ts";
import { mountOnToolbox } from "../support/toolbox.ts";

// The paper's view, which the Editor keeps to itself, so the webview's own typing can be played on it.
const paper = vi.hoisted(() => ({ view: undefined as unknown }));
vi.mock("prosemirror-view", async (actual) => {
  const real = await actual<typeof import("prosemirror-view")>();
  class Kept extends real.EditorView {
    constructor(...args: ConstructorParameters<typeof real.EditorView>) {
      super(...args);
      this.coordsAtPos = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
      paper.view = this;
    }
  }
  return { ...real, EditorView: Kept };
});
vi.mock("../../app/src/spell-tauri.ts", () => ({ tauriSpellEngine: fakeEngine() }));
// Scroll Up and Down (Ctrl+Up, Ctrl+Down) measure the window, which jsdom does
// not lay out: played here as the paper moving a line and the caret brought
// along onto the next one. The rule itself is `test/app/paper-scroll.test.ts`'s.
const scrolled = vi.hoisted(() => ({ times: [] as number[], clock: (): number => 0 }));
vi.mock("../../app/src/workspaces/editor/paper-scroll.ts", async (actual) => {
  const real = await actual<typeof import("../../app/src/workspaces/editor/paper-scroll.ts")>();
  const { TextSelection: Selection } = await import("prosemirror-state");
  return {
    ...real,
    scrollPaper: (editor: EditorView, direction: 1 | -1) => {
      scrolled.times.push(scrolled.clock());
      const { state } = editor;
      const $head = state.selection.$head;
      const next = direction === 1 ? $head.after(1) + 1 : $head.before(1) - 1;
      if (next < 0 || next > state.doc.content.size) return;
      editor.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(next), direction)));
    },
  };
});
const { editorWorkspace } = await import("../../app/src/workspaces/editor/editor.ts");

const view = (): EditorView => paper.view as EditorView;

/* ------------------------------------------------------- the webview, played */

/** What each part of a keystroke costs the webview, in ms: invented, of the log's size. */
interface Costs {
  /** The page's own `keydown` handling. */
  readonly keydown: number;
  /** Typing it and the edit (`input`, the transaction). */
  readonly typing: number;
  /** Drawing the typed character, before the next event is handed over. */
  readonly draw: number;
  /** A press cancelled: no typing, nothing to draw. */
  readonly cancelled: number;
}
const WEBKITGTK_SLOW: Costs = { keydown: 2, typing: 24, draw: 32, cancelled: 1.5 };

/** One event the system sent: when, and what. `ts` is the time it is dated with (`timeStamp`). */
interface Sent {
  readonly at: number;
  readonly type: "keydown" | "keyup";
  readonly key: string;
  readonly code: string;
  readonly ts: number;
  readonly repeat?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly isComposing?: boolean;
}

interface Hold {
  readonly key: string;
  readonly code: string;
  /** When it went down, on the page's clock. */
  readonly from: number;
  readonly holdMs: number;
  /** The system's repeat delay and rate (Omarchy's default: 250 ms, 40 a second). */
  readonly delayMs?: number;
  readonly rate?: number;
  /** How the system sends a repeat. */
  readonly shape: "wayland" | "x11";
}

/**
 * A key held, as the system sends it. **Wayland** (the log): each repeat a
 * release and a press, unmarked, dated with the first press; the real release
 * dated when the key came up. **X11**: each repeat a press marked `repeat`,
 * dated when it was sent.
 */
function held(hold: Hold): Sent[] {
  const { key, code, from } = hold;
  const delay = hold.delayMs ?? 250;
  const every = 1000 / (hold.rate ?? 40);
  const sent: Sent[] = [{ at: from, type: "keydown", key, code, ts: from }];
  for (let at = from + delay; at < from + hold.holdMs; at += every) {
    if (hold.shape === "wayland") {
      sent.push({ at, type: "keyup", key, code, ts: from });
      sent.push({ at, type: "keydown", key, code, ts: from });
    } else {
      sent.push({ at, type: "keydown", key, code, ts: at, repeat: true });
    }
  }
  sent.push({ at: from + hold.holdMs, type: "keyup", key, code, ts: from + hold.holdMs });
  return sent;
}

/** A tap: down and up, `downMs` apart, each dated when it happened. */
function tap(key: string, code: string, at: number, downMs = 40, init: Partial<Sent> = {}): Sent[] {
  return [
    { at, type: "keydown", key, code, ts: at, ...init },
    { at: at + downMs, type: "keyup", key, code, ts: at + downMs, ...init },
  ];
}

interface Played {
  /** Each character typed or deleted, and when, on the page's clock. */
  readonly edits: number[];
  /** When each sent event reached the page. */
  readonly arrived: number[];
}

let clock = 0;
let frames: FrameRequestCallback[] = [];

/** Time passes on the page: its clock, and its timers with it. */
function advance(ms: number): void {
  clock += ms;
  vi.advanceTimersByTime(ms);
}

/** A frame: the page's frame callbacks, then what drawing costs, then the tasks after it. */
function drawFrame(drawMs: number): void {
  const due = frames;
  frames = [];
  for (const run of due) run(clock);
  advance(drawMs);
}

/**
 * The webview hands the events over one at a time: the next only once the
 * last is handled, typed and drawn. Between events, while it waits for the
 * system, it draws a frame whenever one is asked for.
 */
function play(sent: readonly Sent[], costs: Costs = WEBKITGTK_SLOW): Played {
  const edits: number[] = [];
  const arrived: number[] = [];
  const dom = view().dom;
  for (const event of [...sent].sort((a, b) => a.at - b.at)) {
    while (clock < event.at) {
      if (frames.length > 0 && event.at - clock >= 16) drawFrame(1);
      else advance(Math.min(event.at - clock, 16));
    }
    arrived.push(clock);
    const pressed = new KeyboardEvent(event.type, {
      key: event.key,
      code: event.code,
      repeat: event.repeat ?? false,
      shiftKey: event.shiftKey ?? false,
      ctrlKey: event.ctrlKey ?? false,
      isComposing: event.isComposing ?? false,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(pressed, "timeStamp", { value: event.ts });
    const before = view().state.doc;
    const scrolls = scrolled.times.length;
    dom.dispatchEvent(pressed);
    if (event.type === "keyup") {
      advance(0.3);
      continue;
    }
    advance(costs.keydown);
    if (pressed.defaultPrevented) {
      // The keymap's own edit (Enter, Tab…), or a scroll, or the pacer's cancel: only the first two cost.
      if (view().state.doc.eq(before) && scrolled.times.length === scrolls) advance(costs.cancelled);
      else {
        advance(costs.typing);
        drawn();
      }
      continue;
    }
    if (event.key.length !== 1 && event.key !== "Backspace") continue;
    // The webview asks, then types: as WebKitGTK does, after the press.
    const inputType = event.key === "Backspace" ? "deleteContentBackward" : "insertText";
    const asking = new InputEvent("beforeinput", {
      inputType,
      data: inputType === "insertText" ? event.key : null,
      isComposing: event.isComposing ?? false,
      bubbles: true,
      cancelable: true,
    });
    if (!dom.dispatchEvent(asking)) {
      advance(costs.cancelled);
      continue;
    }
    const { from } = view().state.selection;
    // The typing's cost is spent reading it and in the edit, as the log's transactions show.
    advance(costs.typing);
    view().dispatch(inputType === "insertText" ? view().state.tr.insertText(event.key) : view().state.tr.delete(from - 1, from));
    drawn();
  }
  // Whatever the page still has to do once the keys are quiet.
  for (let rest = 0; rest < 30; rest++) drawFrame(16);
  return { edits, arrived };

  function drawn(): void {
    edits.push(clock);
    // Drawn before the next event is handed over (the log: the next release arrives with the frame).
    drawFrame(costs.draw);
  }
}

/* ------------------------------------------------------------------ mounting */

let temporary: { path: string; remove: () => void };
let mounted: MountedWorkspace | undefined;

beforeEach(async () => {
  temporary = temporaryDirectory();
  const source = join(temporary.path, "Brick-&-Steel.fountain");
  writeFileSync(source, readFixtureBytes("Brick-&-Steel.fountain"));
  const imported = await importProject(
    { filesystem: nodeFilesystem, surface: screenplaySurface, newProjectId: () => "3f2a1c44-0000-4000-8000-0123456789cd" },
    { sourcePath: source, projectsDirectory: join(temporary.path, "write-ist") },
  );
  const opened = await openProject(nodeFilesystem, imported.project, screenplaySurface);
  const into = document.createElement("div");
  document.body.append(into);
  mounted = mountOnToolbox(editorWorkspace, into, { project: opened.project, filesystem: nodeFilesystem });
  await vi.waitFor(() => expect(into.querySelector(".ProseMirror")).not.toBeNull());
  // The caret at the end of a long action line, where typing and Backspace are the webview's.
  const doc = view().state.doc;
  let inAction = -1;
  doc.descendants((node, pos) => {
    if (inAction < 0 && node.isTextblock && node.textContent.startsWith("A gorgeous day")) inAction = pos + 1 + node.content.size;
    return inAction < 0;
  });
  expect(inAction).toBeGreaterThan(0);
  view().dispatch(view().state.tr.setSelection(TextSelection.create(doc, inAction)));

  // From here the page's clock and frames are the test's.
  clock = 10_000;
  scrolled.times = [];
  scrolled.clock = () => clock;
  frames = [];
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => (frames.push(run), frames.length));
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await mounted?.unmount();
  mounted = undefined;
  document.body.replaceChildren();
  temporary.remove();
});

/** Typed or deleted after the release, and how long after the last of them came. */
function runOn(played: Played, releasedAt: number): { after: number; runOnMs: number } {
  const after = played.edits.filter((at) => at > releasedAt);
  return { after: after.length, runOnMs: Math.max(0, (after.at(-1) ?? releasedAt) - releasedAt) };
}

const A = { key: "a", code: "KeyA" };
const BACKSPACE = { key: "Backspace", code: "Backspace" };

/* ---------------------------------------------------------------------- tests */

describe("a held key on Wayland, replayed through the Editor (the shape of Noah's key log)", () => {
  for (const key of [A, BACKSPACE]) {
    it(`${key.key}: stops when it is let go, though every repeat is an unmarked release and press dated with the first`, () => {
      const from = 10_100;
      const holdMs = 1_750;
      const sent = held({ ...key, from, holdMs, shape: "wayland" });
      const textBefore = view().state.doc.textContent.length;
      const played = play(sent);
      const { after, runOnMs } = runOn(played, from + holdMs);
      const typed = Math.abs(view().state.doc.textContent.length - textBefore);
      console.log(
        `Wayland replay, ${key.key} held ${holdMs} ms at 40/s, ${WEBKITGTK_SLOW.typing + WEBKITGTK_SLOW.draw} ms a keystroke: ` +
          `${typed} typed of ${1 + (sent.length - 2) / 2} sent, ${after} after the release, ran on ${runOnMs.toFixed(0)} ms; ` +
          `release heard ${(played.arrived.at(-1)! - (from + holdMs)).toFixed(0)} ms after it was made`,
      );
      // At worst the keystroke being typed when the key came up.
      expect(runOnMs).toBeLessThanOrEqual(WEBKITGTK_SLOW.keydown + WEBKITGTK_SLOW.typing + WEBKITGTK_SLOW.draw + 25);
      expect(after).toBeLessThanOrEqual(1);
      // The release is heard at once, not after a queue.
      expect(played.arrived.at(-1)! - (from + holdMs)).toBeLessThan(100);
      // It still repeats, as fast as the paper can be drawn.
      expect(typed).toBeGreaterThanOrEqual(15);
    });
  }

  it("types every repeat when the paper keeps up, but the one that learns the system's pace, once", () => {
    const quick = { keydown: 1, typing: 3, draw: 4, cancelled: 0.5 };
    const first = held({ ...A, from: 10_100, holdMs: 1_000, shape: "wayland" });
    const sent = 1 + (first.length - 2) / 2;
    let before = view().state.doc.textContent.length;
    play(first, quick);
    expect(view().state.doc.textContent.length - before).toBeGreaterThanOrEqual(sent - 1);
    // Learnt once, kept: the next hold loses nothing.
    before = view().state.doc.textContent.length;
    play(held({ ...A, from: 12_000, holdMs: 1_000, shape: "wayland" }), quick);
    expect(view().state.doc.textContent.length - before).toBe(sent);
  });
});

describe("a held key on X11, replayed through the Editor", () => {
  it("stops when it is let go, the repeats marked and dated", () => {
    const from = 10_100;
    const holdMs = 1_750;
    const played = play(held({ ...A, from, holdMs, shape: "x11" }));
    const { after, runOnMs } = runOn(played, from + holdMs);
    expect(runOnMs).toBeLessThanOrEqual(WEBKITGTK_SLOW.keydown + WEBKITGTK_SLOW.typing + WEBKITGTK_SLOW.draw + 25);
    expect(after).toBeLessThanOrEqual(1);
  });
});

describe("what a held key never takes with it, through the Editor", () => {
  it("hold, let go, then at once another key and the same key again: both typed", () => {
    const from = 10_100;
    const holdMs = 1_200;
    const up = from + holdMs;
    const sent = [...held({ ...A, from, holdMs, shape: "wayland" }), ...tap("b", "KeyB", up + 30), ...tap("a", "KeyA", up + 90)];
    const before = view().state.doc.textContent;
    play(sent);
    const after = view().state.doc.textContent;
    expect(after.length).toBeGreaterThan(before.length + 2);
    // The last two typed are the taps, in order, after the held key's run.
    const { from: caret } = view().state.selection;
    expect(view().state.doc.textBetween(caret - 3, caret)).toBe("aba");
  });

  it("fast typing, doubled letters and Backspace tapped quickly, on a paper that cannot keep up: every press", () => {
    const presses: Sent[] = [];
    let at = 10_100;
    // "ll", "ee", rollover (the next key down before the last is up), each tap 30 ms down, 45 ms apart.
    const word = ["KeyH", "KeyE", "KeyL", "KeyL", "KeyO", "KeyO", "KeyF", "KeyE", "KeyE", "KeyD"];
    word.forEach((code, n) => {
      // Up before the same key goes down again; otherwise still down when the next goes down.
      presses.push(...tap(code.slice(3).toLowerCase(), code, at, word[n + 1] === code ? 35 : 60));
      at += 45;
    });
    for (let n = 0; n < 4; n++) {
      presses.push(...tap("Backspace", "Backspace", at, 30));
      at += 70;
    }
    const before = view().state.doc.textContent.length;
    play(presses);
    expect(view().state.doc.textContent.length - before).toBe(word.length - 4);
  });

  it("Shift held while letters are typed: every letter", () => {
    const at = 10_100;
    const shift = held({ key: "Shift", code: "ShiftLeft", from: at, holdMs: 900, shape: "wayland" });
    const letters = ["KeyT", "KeyH", "KeyE"].flatMap((code, n) => tap(code.slice(3), code, at + 300 + n * 120, 50, { shiftKey: true }));
    const before = view().state.doc.textContent.length;
    play([...shift, ...letters]);
    expect(view().state.doc.textContent.length - before).toBe(3);
  });

  it("a key held inside an input method's composition: every one, the input method's to type", () => {
    const from = 10_100;
    const sent = held({ ...A, from, holdMs: 800, shape: "wayland" }).map((event) => ({ ...event, isComposing: true }));
    const before = view().state.doc.textContent.length;
    play(sent);
    expect(view().state.doc.textContent.length - before).toBe(1 + (sent.length - 2) / 2);
  });
});

describe("a held key and the Editor's other keys, together (merged with #179's Scroll Down and offer)", () => {
  it("Ctrl+Down held on Wayland: the paper keeps scrolling, stops when it is let go, and the caret comes along", () => {
    const from = 10_100;
    const holdMs = 1_750;
    const ctrl = { key: "Control", code: "ControlLeft" };
    const sent: Sent[] = [
      { at: from - 60, type: "keydown", ...ctrl, ts: from - 60, ctrlKey: true },
      ...held({ key: "ArrowDown", code: "ArrowDown", from, holdMs, shape: "wayland" }).map((event) => ({ ...event, ctrlKey: true })),
      { at: from + holdMs + 40, type: "keyup", ...ctrl, ts: from + holdMs + 40 },
    ];
    const textBefore = view().state.doc.textContent;
    const caretBefore = view().state.selection.head;
    play(sent);
    const after = scrolled.times.filter((at) => at > from + holdMs);
    console.log(
      `Wayland replay, Ctrl+Down held ${holdMs} ms at 40/s: ${scrolled.times.length} scrolls of ${1 + (sent.length - 4) / 2} sent, ` +
        `${after.length} after the release, ran on ${Math.max(0, (after.at(-1) ?? from + holdMs) - (from + holdMs)).toFixed(0)} ms`,
    );
    // It repeats, and stops with the hand: at worst the scroll under way when the key came up.
    expect(scrolled.times.length).toBeGreaterThanOrEqual(15);
    expect(after.length).toBeLessThanOrEqual(1);
    // Only the caret moved, a line a scroll; never a word.
    expect(view().state.doc.textContent).toBe(textBefore);
    expect(view().state.selection.head).toBeGreaterThan(caretBefore);
  });

  it("a letter held while the offer is showing: Down goes round the list, the offer follows the letter, and Backspace, Escape and Tab after it are each heard", () => {
    // A second "S" name, SAMMY (invented), then a new cue, "S", after the action line: the offer is up, a list of two.
    const { state } = view();
    const { schema } = state;
    const line_ = (type: string, text: string) => schema.nodes["element"]!.create({ type }, schema.text(text));
    let end = state.selection.$head.after(1);
    const sammy = [line_("character", "SAMMY"), line_("dialogue", "Hey.")];
    view().dispatch(state.tr.insert(end, sammy));
    end += sammy[0]!.nodeSize + sammy[1]!.nodeSize;
    view().dispatch(view().state.tr.insert(end, line_("character", "S")));
    view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, end + 2)));
    // The offer: the rest of the first choice as ghost text, and a list when there is more than one.
    const offer = (): HTMLElement | null => view().dom.querySelector(".autocomplete");
    const list = (): HTMLElement | null => view().dom.querySelector(".autocomplete__list");
    expect(offer()).not.toBeNull();
    expect([...list()!.children].map((row) => row.textContent)).toEqual(["SAMMY", "STEEL"]);
    const line = (): string => view().state.selection.$head.parent.textContent;

    // Home's Escape is the window's, heard after the paper: it must not hear the offer's.
    const heardByWindow: string[] = [];
    const windowKeys = (event: KeyboardEvent): void => void heardByWindow.push(event.key);
    window.addEventListener("keydown", windowKeys);

    // Down held through the list: the offer's, not the caret's; it goes round, and stops when let go.
    play(held({ key: "ArrowDown", code: "ArrowDown", from: 10_100, holdMs: 700, shape: "wayland" }));
    expect(line()).toBe("S");
    expect(list()!.querySelectorAll(".autocomplete__choice--selected")).toHaveLength(1);

    // "T" held on a paper that cannot keep up, then let go.
    const from = 11_100;
    const holdMs = 900;
    const sent = held({ key: "T", code: "KeyT", from, holdMs, shape: "wayland" });
    play(sent);
    const typed = line();
    expect(typed).toMatch(/^ST+$/);
    expect(typed.length - 1).toBeLessThanOrEqual(1 + (sent.length - 2) / 2);
    expect(offer()).toBeNull();

    // Back to "ST", one tap at a time — every tap taken — and the offer is up again.
    let at = from + holdMs + 200;
    const taps: Sent[] = [];
    for (let n = 0; n < typed.length - 2; n++, at += 90) taps.push(...tap("Backspace", "Backspace", at, 30));
    play(taps);
    expect(line()).toBe("ST");
    expect(offer()?.querySelector(".autocomplete__ghost")?.textContent).toBe("EEL");


    // Escape closes the offer and is not the window's; the line keeps what was typed.
    play(tap("Escape", "Escape", (at += 200)));
    expect(offer()).toBeNull();
    expect(line()).toBe("ST");
    expect(heardByWindow).not.toContain("Escape");
    window.removeEventListener("keydown", windowKeys);

    // Closed until the caret leaves the line: off and back, and Tab takes the name.
    view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, end - 1)));
    view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, end + 3)));
    expect(offer()).not.toBeNull();
    play(tap("Tab", "Tab", (at += 200)));
    expect(line()).toBe("STEEL");
    expect(view().state.selection.$head.parent.attrs["type"]).toBe("character");
  });
});
