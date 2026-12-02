/**
 * **A held key stops the moment it is let go** (pre-MVP trust fixes,
 * 2026-12-02; `src/editing/key-repeat.ts`).
 *
 * The defect, on Omarchy with a very fast repeat rate: hold a key, let go,
 * and the typing or deleting runs on, sometimes for seconds. Each repeat cost
 * the editor more than the system took to send the next, the repeats queued,
 * and the queue played out after the release, which waits behind them.
 *
 * Two halves are checked here with no window. The pacer, on a simulated queue:
 * the system sends repeats at its rate whatever the editor does, the editor
 * takes them one at a time, and the release is the last thing in the queue.
 * And the session, on a large invented script: while a key is held, a
 * keystroke does not lay the paper out, and the layout it catches up to is
 * the one a full layout gives.
 */
import { TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import { KeyRepeatPacer, STALE_REPEAT_MS, type KeyPressTimed } from "../../src/editing/key-repeat.ts";
import type { Filesystem } from "../../src/project/filesystem.ts";
import { manuscriptSession } from "../../src/project/manuscript-session.ts";
import { FORMAT_VERSION } from "../../src/project/marker.ts";
import { NOTHING_BY_HAND } from "../../src/project/names-file.ts";
import { importScreenplay } from "../../src/screenplay/import.ts";
import { layout } from "../../src/screenplay/layout.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";
import { startOfElement } from "../support/editor-positions.ts";
import { fakeEngine } from "../support/spell-engine.ts";

/* ------------------------------------------------------------- the queue */

interface Held {
  /** Repeats a second the system sends. */
  readonly rate: number;
  /** How long the key is held, in milliseconds. */
  readonly holdMs: number;
  /** What one keystroke the editor takes costs it, in milliseconds. */
  readonly costMs: number;
  /** What a dropped one costs. */
  readonly dropMs?: number;
  /** Whether the system dates each repeat when it sends it, or stamps them all with the first press's time. */
  readonly dated?: boolean;
  /** How long the system waits before the first repeat. */
  readonly delayMs?: number;
}

interface Played {
  /** From the release to the last keystroke taken: how long it ran on. */
  readonly runOnMs: number;
  /** Keystrokes taken, the first press included. */
  readonly taken: number;
  /** Presses that were not repeats and were dropped: must be none. */
  readonly pressesDropped: number;
  /** The most keystrokes ever waiting at once. */
  readonly longestQueue: number;
}

/**
 * One key held and let go: the system sends a press at 0, repeats from
 * `delayMs` at `rate`, and the release at `holdMs`, into a queue the editor
 * takes one at a time. A frame is drawn whenever the editor is between
 * keystrokes and one is due.
 */
function hold(held: Held, pacer?: KeyRepeatPacer): Played {
  const delay = held.delayMs ?? 300;
  const sent: { at: number; press: KeyPressTimed | "release" }[] = [{ at: 0, press: { key: "a", repeat: false, timeStamp: 0 } }];
  for (let at = delay; at < held.holdMs; at += 1000 / held.rate) {
    sent.push({ at, press: { key: "a", repeat: true, timeStamp: held.dated === false ? 0 : at } });
  }
  sent.push({ at: held.holdMs, press: "release" });

  let now = 0;
  let nextFrame = 1000 / 60;
  let taken = 0;
  let pressesDropped = 0;
  let longestQueue = 0;
  let lastTaken = 0;
  for (const [index, { at, press }] of sent.entries()) {
    now = Math.max(now, at);
    longestQueue = Math.max(longestQueue, sent.slice(index).filter((each) => each.at <= now).length);
    while (nextFrame <= now) {
      pacer?.frame();
      nextFrame += 1000 / 60;
    }
    if (press === "release") break;
    const dropped = pacer?.drop(press, now) ?? false;
    if (dropped && !press.repeat) pressesDropped += 1;
    if (dropped) {
      now += held.dropMs ?? 0.2;
      continue;
    }
    now += held.costMs;
    lastTaken = now;
    taken += 1;
  }
  return { runOnMs: Math.max(0, lastTaken - held.holdMs), taken, pressesDropped, longestQueue };
}

describe("a held key, on a system that dates its repeats", () => {
  it("ran on for seconds after the release without the pacer — the defect, measured", () => {
    const played = hold({ rate: 100, holdMs: 2000, costMs: 25 });
    expect(played.runOnMs).toBeGreaterThan(2000);
    expect(played.longestQueue).toBeGreaterThan(100);
  });

  for (const rate of [60, 100]) {
    it(`stops within a frame or two of the release at ${rate} a second, the queue bounded`, () => {
      const costMs = 25;
      const played = hold({ rate, holdMs: 2000, costMs }, new KeyRepeatPacer());
      // At worst a repeat taken just inside the stale window, and what it costs.
      expect(played.runOnMs).toBeLessThanOrEqual(STALE_REPEAT_MS + costMs);
      // Never more waiting than the system sends in that time.
      expect(played.longestQueue).toBeLessThanOrEqual(Math.ceil(((STALE_REPEAT_MS + costMs) * rate) / 1000) + 1);
      expect(played.pressesDropped).toBe(0);
      // It still repeats, as fast as the editor can.
      expect(played.taken).toBeGreaterThan(40);
    });
  }

  it("drops nothing from a system it keeps up with", () => {
    const played = hold({ rate: 100, holdMs: 2000, costMs: 4 }, new KeyRepeatPacer());
    const sent = 1 + Math.ceil((2000 - 300) / 10);
    expect(played.taken).toBe(sent);
    expect(played.runOnMs).toBeLessThanOrEqual(4);
  });

  it("never drops a press that is not a repeat, however late it arrives", () => {
    const pacer = new KeyRepeatPacer();
    for (let at = 0; at < 50; at++) {
      expect(pacer.drop({ key: `k${at}`, repeat: false, timeStamp: at * 10 }, at * 10 + 5_000)).toBe(false);
    }
  });
});

describe("a held key, on a system that stamps every repeat with the first press's time", () => {
  it("takes at most three repeats between frames, and drops none it keeps up with", () => {
    const keepingUp = hold({ rate: 100, holdMs: 2000, costMs: 4, dated: false }, new KeyRepeatPacer());
    expect(keepingUp.taken).toBe(1 + Math.ceil((2000 - 300) / 10));

    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "a", repeat: false, timeStamp: 0 }, 0);
    pacer.frame();
    const taken = Array.from({ length: 6 }, () => !pacer.drop({ key: "a", repeat: true, timeStamp: 0 }, 400)).filter(Boolean);
    expect(taken).toHaveLength(3);
    pacer.frame();
    expect(pacer.drop({ key: "a", repeat: true, timeStamp: 0 }, 420)).toBe(false);
  });
});

/* ----------------------------------------------------------- the session */

/** An invented script of about 1,700 elements, a comment on every third scene. */
function largeScript(): string {
  const sentence = "She crosses the room slowly, and the light follows her to the far wall. ";
  const speech = "I told you before and I will tell you again, nothing here is what it seems. ";
  const out: string[] = [];
  let id = 0;
  for (let scene = 0; out.length < 1_700; scene++) {
    const action = sentence.repeat(1 + (scene % 4)).trim();
    out.push(`INT. ROOM ${scene} - DAY`);
    out.push(scene % 3 === 0 ? `[[c:k${id} check this]]${action}[[/c:k${id++}]]` : action);
    out.push(`SPEAKER ${scene % 7}\n(quietly)\n${speech.repeat(2 + (scene % 5)).trim()}`);
    out.push(`LISTENER ${scene % 5}\n${speech.repeat(1 + (scene % 3)).trim()}`);
    out.push(sentence.repeat(2).trim());
  }
  return out.join("\n\n") + "\n";
}

function sessionOver(source: string, held: { repeating: boolean; asked: (() => boolean)[] }) {
  const refuse = () => Promise.reject(new Error("nothing is saved here"));
  const nothing = new Proxy({}, { get: () => refuse }) as Filesystem;
  const project = {
    path: "/nowhere",
    marker: { name: "Held", formatVersion: FORMAT_VERSION, projectId: "00000000-0000-4000-8000-000000000002", format: "Feature" as const },
  };
  const document = importScreenplay(new TextEncoder().encode(source)).document;
  return manuscriptSession(
    {
      surface: screenplaySurface,
      filesystem: nothing,
      project,
      report: () => {},
      setSaved: () => {},
      setStatus: () => {},
      setGoal: () => {},
      ledger: () => undefined,
      whenSwitchedAway: () => () => {},
      whenSwitchedBack: () => () => {},
      spellEngine: fakeEngine(),
      drawSeam: () => ({}) as HTMLElement,
      drawOffer: () => ({}) as HTMLElement,
      reloaded: () => {},
      autosaveClock: { wait: () => 0, cancel: () => {} },
      settleLater: { now: () => held.repeating, soon: (settle) => void held.asked.push(settle) },
    },
    { opened: { project, document, format: screenplaySurface, manuscript: new Uint8Array() }, namesByHand: NOTHING_BY_HAND, goals: undefined },
  );
}

describe("the session, while a key is held, on a large invented script", () => {
  const source = largeScript();

  it("lays the paper out once a frame, not once a keystroke, and catches up exactly", () => {
    const held = { repeating: false, asked: [] as (() => boolean)[] };
    const session = sessionOver(source, held);
    const elements = session.manuscript().elements.length;
    expect(elements).toBeGreaterThan(1_600);
    const middle = startOfElement(session.state, Math.floor(elements / 2));
    session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, middle)));
    const pagesBefore = session.layout.totalPages;

    // Held: three keystrokes a frame, for a hundred frames.
    held.repeating = true;
    let laidOut = 0;
    const timed = { repeating: 0, frames: 0 };
    for (let frame = 0; frame < 100; frame++) {
      const from = performance.now();
      for (let key = 0; key < 3; key++) session.apply(session.state.tr.insertText("word "));
      timed.repeating += performance.now() - from;
      // Asked once a frame, however many keystrokes came in it.
      expect(held.asked).toHaveLength(1);
      const at = performance.now();
      if (held.asked.shift()!()) laidOut += 1;
      timed.frames += performance.now() - at;
    }
    expect(laidOut).toBe(100);
    console.log(
      `held key, ${elements} elements: ${(timed.repeating / 300).toFixed(3)} ms a keystroke, ` +
        `${(timed.frames / 100).toFixed(3)} ms a frame to lay the paper out`,
    );

    // Let go: whatever is waiting is laid out, and it is the paper a full layout gives.
    held.repeating = false;
    session.apply(session.state.tr.insertText("end"));
    expect(held.asked).toHaveLength(0);
    expect(session.settle()).toBe(false);
    const full = layout(session.manuscript());
    expect(session.layout.totalPages).toBe(full.totalPages);
    expect(session.layout.pagination.pageOfElement).toEqual(full.pagination.pageOfElement);
    expect(session.layout.totalPages).toBeGreaterThanOrEqual(pagesBefore);
    expect(session.seams.find().length).toBeGreaterThanOrEqual(full.totalPages - 1);
  });

  it("is laid out at once by whoever reads the layout while an edit waits", () => {
    const held = { repeating: true, asked: [] as (() => boolean)[] };
    const session = sessionOver(source, held);
    const last = startOfElement(session.state, 3);
    session.apply(session.state.tr.setSelection(TextSelection.create(session.state.doc, last)));
    for (let key = 0; key < 400; key++) session.apply(session.state.tr.insertText("x "));
    // Not laid out yet: the frame has not come. Read, it is.
    const full = layout(session.manuscript());
    expect(session.layout.pagination.pageOfElement).toEqual(full.pagination.pageOfElement);
    expect(held.asked.shift()!()).toBe(false);
  });
});
