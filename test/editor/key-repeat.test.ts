/**
 * **A held key stops the moment it is let go** (pre-MVP trust fixes,
 * 2026-12-02; `src/editing/key-repeat.ts`).
 *
 * The defect, on Omarchy with a very fast repeat rate: hold a key, let go,
 * and the typing or deleting runs on, sometimes for seconds. Each repeat cost
 * the editor more than the system took to send the next, the repeats queued,
 * and the queue played out after the release, which waits behind them. The
 * first answer trusted each repeat to say it was one and when it was sent;
 * measured in the real application in WebKitGTK, that held on X11, and Noah's
 * Wayland ran on as before. So each system is played here as it may behave:
 * repeats that say so and carry their time, repeats that say neither, and
 * input with no key press before it at all.
 *
 * Two halves are checked here with no window. The pacer, on a simulated queue:
 * the system sends repeats at its rate whatever the editor does, the editor
 * takes them one at a time, a frame is drawn between them whenever one is due
 * (as a browser does, after each slow keystroke), and the release is the last
 * thing in the queue. And the session, on a large invented script: while a
 * key is held, a keystroke does not lay the paper out, and the layout it
 * catches up to is the one a full layout gives.
 */
import { TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import {
  HELD_WITHIN_MS,
  KeyRepeatPacer,
  REPEATS_PER_FRAME,
  STALE_REPEAT_MS,
  type KeyPressTimed,
} from "../../src/editing/key-repeat.ts";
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
  /** Whether each repeat says it is one (`repeat`), or says nothing (GTK's own repeats on Wayland may not). */
  readonly flagged?: boolean;
  /** How long the system waits before the first repeat. */
  readonly delayMs?: number;
  /**
   * Whether each repeat comes as a release and a press, both dated with the
   * first press's time, the real release dated when it happened: GTK on
   * Wayland, as Noah's key log showed it.
   */
  readonly paired?: boolean;
}

interface Played {
  /** From the release to the last keystroke taken: how long it ran on. */
  readonly runOnMs: number;
  /** Keystrokes taken, the first press included. */
  readonly taken: number;
  /** The first press, dropped: must never be. */
  readonly pressesDropped: number;
  /** The most keystrokes ever waiting at once. */
  readonly longestQueue: number;
}

const SYSTEM_CLOCK = 1000;

/**
 * One key held and let go: the system sends a press at 0, repeats from
 * `delayMs` at `rate`, and the release at `holdMs`, into a queue the editor
 * takes one at a time. A frame is drawn whenever the editor is between
 * keystrokes and one is due.
 */
function hold(held: Held, pacer?: KeyRepeatPacer): Played {
  const delay = held.delayMs ?? 300;
  // The system's clock is not the page's: it stands a second ahead here.
  const frozen = held.dated === false || held.paired === true;
  const stamp = (at: number): number => SYSTEM_CLOCK + (frozen ? 0 : at);
  type Sent = { at: number; press: KeyPressTimed | { release: number } };
  const sent: Sent[] = [{ at: 0, press: { key: "a", code: "KeyA", repeat: false, timeStamp: stamp(0) } }];
  for (let at = delay; at < held.holdMs; at += 1000 / held.rate) {
    if (held.paired === true) sent.push({ at, press: { release: stamp(at) } });
    sent.push({ at, press: { key: "a", code: "KeyA", repeat: held.paired !== true && held.flagged !== false, timeStamp: stamp(at) } });
  }
  // The real release is dated when it happened, whatever the repeats were.
  sent.push({ at: held.holdMs, press: { release: SYSTEM_CLOCK + held.holdMs } });

  let now = 0;
  let nextFrame = 1000 / 60;
  let taken = 0;
  let pressesDropped = 0;
  let longestQueue = 0;
  let lastTaken = 0;
  for (const [index, { at, press }] of sent.entries()) {
    now = Math.max(now, at);
    // Presses waiting: a repeat's own release is half of one, not another.
    longestQueue = Math.max(longestQueue, sent.slice(index).filter((each) => each.at <= now && !("release" in each.press)).length);
    while (nextFrame <= now) {
      pacer?.frame(nextFrame);
      nextFrame += 1000 / 60;
    }
    if ("release" in press) {
      const up = pacer?.release("KeyA", press.release, now) ?? true;
      if (index === sent.length - 1) break;
      if (pacer !== undefined && up && held.paired === true) throw new Error("a repeat's own release was taken for the real one");
      continue;
    }
    const dropped = pacer?.drop(press, now) ?? false;
    if (dropped && index === 0) pressesDropped += 1;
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

describe("a held key, on a system whose repeats say nothing of themselves", () => {
  // GTK's own repeats on Wayland: whether each says it is a repeat, and
  // whether it carries its own time, is not to be relied on. Noah's ran on.
  const systems = [
    { name: "repeats not marked as repeats", flagged: false, dated: true },
    { name: "repeats stamped with the first press's time", flagged: true, dated: false },
    { name: "neither marked nor dated", flagged: false, dated: false },
  ];
  for (const system of systems) {
    for (const rate of [40, 100]) {
      for (const costMs of [25, 60]) {
        it(`${system.name}: stops on release at ${rate} a second, ${costMs} ms a keystroke`, () => {
          const played = hold({ rate, holdMs: 2000, costMs, ...system }, new KeyRepeatPacer());
          // At worst the keystroke being typed when the key was let go, and the drain behind it.
          expect(played.runOnMs).toBeLessThanOrEqual(costMs + STALE_REPEAT_MS);
          expect(played.pressesDropped).toBe(0);
          // It still repeats, as fast as the editor can.
          expect(played.taken).toBeGreaterThan((1700 / (costMs * 2 + 1000 / rate)) * 0.5);
        });
      }
    }
    it(`${system.name}: ran on for seconds without the pacer — the defect as Noah had it`, () => {
      expect(hold({ rate: 40, holdMs: 2000, costMs: 60, ...system }).runOnMs).toBeGreaterThan(1500);
    });
  }

  it("drops none, but the one that learns the system's pace, from a system it keeps up with", () => {
    const pacer = new KeyRepeatPacer();
    const sent = 1 + Math.ceil((2000 - 300) / 25);
    const first = hold({ rate: 40, holdMs: 2000, costMs: 4, flagged: false, dated: false }, pacer);
    expect(first.taken).toBeGreaterThanOrEqual(sent - 1);
    // Learnt once, kept: the next hold loses nothing.
    expect(hold({ rate: 40, holdMs: 2000, costMs: 4, flagged: false, dated: false }, pacer).taken).toBe(sent);
  });

  it(`takes at most ${REPEATS_PER_FRAME} repeats between two frames`, () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 0 }, 0);
    pacer.frame(10);
    const taken = Array.from({ length: 6 }, (_, i) => !pacer.drop({ key: "a", code: "KeyA", repeat: true, timeStamp: 0 }, 300 + i * 10)).filter(Boolean);
    expect(taken.length).toBeLessThanOrEqual(REPEATS_PER_FRAME);
  });
});

describe("a held key on Wayland, as Noah's key log showed it: each repeat a release and a press, dated with the first", () => {
  for (const rate of [25, 40, 100]) {
    for (const costMs of [8, 25, 60, 120]) {
      it(`stops on release at ${rate} a second, ${costMs} ms a keystroke`, () => {
        const played = hold({ rate, holdMs: 2000, costMs, delayMs: 250, paired: true }, new KeyRepeatPacer());
        // At worst the keystroke being typed when the key was let go.
        expect(played.runOnMs).toBeLessThanOrEqual(costMs);
        expect(played.pressesDropped).toBe(0);
        // The queue never more than the system sends while one keystroke is typed, and a little.
        expect(played.longestQueue).toBeLessThanOrEqual(Math.ceil((costMs * rate) / 1000) + 2);
        // It repeats as fast as the paper is drawn — one typed, the queue behind it drained, the next
        // waited for — and no faster than the system sends, less the one that learns its pace.
        const every = 1000 / rate;
        const sent = 1 + Math.ceil((2000 - 250) / every);
        expect(played.taken).toBeGreaterThanOrEqual(Math.min(sent - 1, Math.floor(1750 / (costMs + 2 * every))));
      });
    }
  }

  it("drops none, but the one that learns the system's pace, from a system it keeps up with", () => {
    const pacer = new KeyRepeatPacer();
    const sent = 1 + Math.ceil((2000 - 250) / 25);
    expect(hold({ rate: 40, holdMs: 2000, costMs: 4, delayMs: 250, paired: true }, pacer).taken).toBeGreaterThanOrEqual(sent - 1);
    expect(hold({ rate: 40, holdMs: 2000, costMs: 4, delayMs: 250, paired: true }, pacer).taken).toBe(sent);
  });

  it("ran on for seconds without the pacer — the defect as the log has it", () => {
    const played = hold({ rate: 40, holdMs: 1750, costMs: 60, delayMs: 250, paired: true });
    expect(played.runOnMs).toBeGreaterThan(2000);
  });

  it("takes a release dated with its press for a repeat's, and the one dated later for the real one", () => {
    const pacer = new KeyRepeatPacer();
    expect(pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 5000 }, 5009)).toBe(false);
    expect(pacer.release("KeyA", 5000, 5400)).toBe(false);
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 5000 }, 5401);
    expect(pacer.last.repeat).toBe(true);
    expect(pacer.holding).toBe(true);
    expect(pacer.release("KeyA", 6700, 6710)).toBe(true);
    expect(pacer.holding).toBe(false);
  });

  it("knows the pairs again after focus went and came back mid-hold", () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 5000 }, 5009);
    pacer.reset();
    // The pair's release is heard as a release; the press dated no later than it is a repeat.
    expect(pacer.release("KeyA", 5000, 5400)).toBe(true);
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 5000 }, 5401);
    expect(pacer.last.repeat).toBe(true);
  });
});

describe("a held key on X11 that does not mark its repeats: a release and a press made together", () => {
  it("takes the press dated with the release before it for a repeat", () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 1000 }, 1001);
    for (let at = 1300; at < 1600; at += 25) {
      expect(pacer.release("KeyA", at, at + 1)).toBe(true);
      pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: at }, at + 1);
      expect(pacer.last.repeat).toBe(true);
    }
  });
});

describe("what is never dropped", () => {
  const press = (code: string, at: number, repeat = false): KeyPressTimed => ({ key: code.slice(-1).toLowerCase(), code, repeat, timeStamp: at });

  it("a key pressed twice quickly — a doubled letter — even with a held key's repeats around it", () => {
    const pacer = new KeyRepeatPacer();
    // Backspace held and repeating, the editor far behind.
    pacer.drop(press("Backspace", 0), 0);
    for (let at = 300; at < 400; at += 10) pacer.drop(press("Backspace", at, true), at + 500);
    pacer.release("Backspace");
    // "ll", 30 ms apart, in the same frame as all of that.
    expect(pacer.drop(press("KeyL", 410), 910)).toBe(false);
    pacer.release("KeyL");
    expect(pacer.drop(press("KeyL", 440), 911)).toBe(false);
  });

  it("a roll from one key to the next, the next down before the last is up", () => {
    const pacer = new KeyRepeatPacer();
    const word = ["KeyT", "KeyH", "KeyE", "Space", "KeyE", "KeyN", "KeyD"];
    word.forEach((code, i) => {
      expect(pacer.drop(press(code, i * 6), i * 6 + 1)).toBe(false);
      if (i > 0) pacer.release(word[i - 1]);
    });
  });

  it("very fast typing on Wayland, the paper far behind: every press, doubled or rolled, dated as it was made", () => {
    const pacer = new KeyRepeatPacer();
    // Twenty letters 30 ms apart, each down 45 ms (so rolled), doubles up 25 ms after they went down; all arriving late, in a burst.
    const codes = ["KeyL", "KeyL", "KeyE", "KeyE", "KeyT", "KeyO", "KeyO", "KeyK", "KeyS", "KeyS", "Space", "KeyA", "KeyL", "KeyL", "KeyE", "KeyE", "KeyN", "KeyD", "KeyD", "KeyR"];
    let arrival = 2000;
    const ups: { code: string; at: number }[] = [];
    codes.forEach((code, i) => {
      const at = 1000 + i * 30;
      for (const up of ups.filter((u) => u.at <= at)) {
        expect(pacer.release(up.code, up.at, arrival++)).toBe(true);
        ups.splice(ups.indexOf(up), 1);
      }
      expect(pacer.drop(press(code, at), arrival++)).toBe(false);
      expect(pacer.last.repeat).toBe(false);
      ups.push({ code, at: at + (codes[i + 1] === code ? 25 : 45) });
    });
  });

  it("Backspace tapped quickly, each tap dated as it was made", () => {
    const pacer = new KeyRepeatPacer();
    for (let n = 0; n < 12; n++) {
      const at = 1000 + n * 40;
      expect(pacer.drop(press("Backspace", at), at + 600)).toBe(false);
      expect(pacer.release("Backspace", at + 20, at + 661)).toBe(true);
    }
  });

  it("letters typed while Shift is held and repeating", () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "Shift", code: "ShiftLeft", repeat: false, timeStamp: 1000 }, 1001);
    for (let n = 0; n < 6; n++) {
      const at = 1300 + n * 60;
      pacer.release("ShiftLeft", 1000, at);
      pacer.drop({ key: "Shift", code: "ShiftLeft", repeat: false, timeStamp: 1000 }, at);
      expect(pacer.drop({ key: "T", code: "KeyT", repeat: false, timeStamp: at + 10 }, at + 11)).toBe(false);
      expect(pacer.release("KeyT", at + 40, at + 41)).toBe(true);
    }
  });

  it("a press of a key whose release was never heard, once it is not plausibly held", () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop(press("KeyS", 0), 0);
    // No release: macOS sends none for a key pressed with Command.
    pacer.frame(1);
    expect(pacer.drop(press("KeyS", HELD_WITHIN_MS + 1), HELD_WITHIN_MS + 1)).toBe(false);
  });

  it("a press an input method has, or one inside a composition, held or not", () => {
    const pacer = new KeyRepeatPacer();
    for (let at = 0; at < 40; at++) {
      expect(pacer.drop({ key: "Process", code: "KeyA", repeat: at > 0, timeStamp: 0 }, at * 3 + 900)).toBe(false);
      expect(pacer.drop({ key: "a", code: "KeyA", repeat: true, timeStamp: 0, isComposing: true }, at * 3 + 901)).toBe(false);
    }
    expect(pacer.input({ inputType: "insertCompositionText", isComposing: true }, 1000)).toBe(false);
    expect(pacer.input({ inputType: "insertText", isComposing: true }, 1000)).toBe(false);
  });
});

describe("what is dropped besides", () => {
  it("a repeat still waiting when the key's release was heard", () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 0 }, 0);
    pacer.release("KeyA");
    expect(pacer.drop({ key: "a", code: "KeyA", repeat: true, timeStamp: 300 }, 301)).toBe(true);
    expect(pacer.holding).toBe(false);
    // And then a fresh press of it is typed.
    expect(pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 500 }, 501)).toBe(false);
  });

  it("the webview's typing of a press that was dropped, should it come anyway", () => {
    const pacer = new KeyRepeatPacer();
    pacer.drop({ key: "a", code: "KeyA", repeat: false, timeStamp: 0 }, 0);
    expect(pacer.input({ inputType: "insertText" }, 1)).toBe(false);
    pacer.release("KeyA");
    expect(pacer.drop({ key: "a", code: "KeyA", repeat: true, timeStamp: 300 }, 301)).toBe(true);
    expect(pacer.input({ inputType: "insertText" }, 302)).toBe(true);
    // Only that one: a paste after it is the writer's.
    expect(pacer.input({ inputType: "insertFromPaste" }, 303)).toBe(false);
  });

  it(`input with no key press before it, past ${REPEATS_PER_FRAME} a frame, and never a paste or a composition`, () => {
    const pacer = new KeyRepeatPacer();
    const typed = Array.from({ length: 8 }, (_, i) => !pacer.input({ inputType: "deleteContentBackward" }, 100 + i));
    expect(typed.filter(Boolean)).toHaveLength(REPEATS_PER_FRAME);
    expect(pacer.input({ inputType: "insertFromPaste" }, 110)).toBe(false);
    expect(pacer.input({ inputType: "insertText", isComposing: true }, 110)).toBe(false);
    pacer.frame(117);
    expect(pacer.input({ inputType: "deleteContentBackward" }, 118)).toBe(false);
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
