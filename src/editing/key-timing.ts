/**
 * **The key timing log** (2026-12-02): a diagnostic for a held key that runs
 * on after it is let go, on a machine no one here can sit at. Off unless
 * Write-ist was started with `WRITE_IST_KEY_LOG=1`; then each key event the
 * window hears is a line of JSON in `write-ist-key-log.jsonl`, in the system's
 * temporary folder. This file keeps the lines; where they are written is the
 * application's (`app/src/key-log.ts`, and `src-tauri/src/key_log.rs`, which
 * says where and prints it).
 *
 * **What is written is timing, never text.** A key that types a character is
 * written as `"char"`, whatever it was, and its `code` is left out with it; a
 * key that types nothing — Backspace, Enter, an arrow, Shift — by its name.
 * An input event says what kind it was (`insertText`), never what it put in.
 * Nothing of the script is read.
 *
 * Each line: `type` (keydown, keyup, beforeinput, input, composition…, or
 * `tx` for an edit applied to the paper), `key`, `repeat`, `ts` (the event's
 * `timeStamp`, when the system says it was sent), `at` (`performance.now()`
 * when it reached the window), `lag` (`at - ts`: how long it waited), `wall`
 * (the clock, to set beside a recording), `cost` (what handling it took, in
 * the window's listeners), `dropped` (a held key's repeat the editor let go
 * by: `src/editing/key-repeat.ts`), and `inputType` for an input event.
 *
 * Added after the first log from Noah's laptop, for the next (still no text):
 * `held` (the editor took the press, or the release, as a held key's repeat),
 * `why` (why a repeat was dropped: `ghost`, `stale`, `pace`, `frame`),
 * `sameKey` (the same physical key as the key event before it — whether, not
 * which), `codeKnown` (the system said which physical key at all),
 * `composing` (an input method's composition was open), `process` (the input
 * method had the key: `Process`, which `key` writes as `"char"`) and
 * `shifted` (Shift was down). A `painted` line's `cost` is what the editor
 * measured typing one press and drawing it to cost.
 */
interface Line {
  type: string;
  key?: string;
  repeat?: boolean;
  ts: number;
  at: number;
  lag: number;
  wall: number;
  cost?: number;
  dropped?: boolean;
  why?: string;
  held?: boolean;
  sameKey?: boolean;
  codeKnown?: boolean;
  composing?: boolean;
  process?: boolean;
  shifted?: boolean;
  inputType?: string;
}

const KEY_EVENTS = ["keydown", "keyup", "beforeinput", "input", "compositionstart", "compositionupdate", "compositionend"];

let lines: Line[] | undefined;
const pending = new WeakMap<Event, Line>();

/** Whether the log is being written: for the editor's own notes, at no cost when it is not. */
export function keyLogOn(): boolean {
  return lines !== undefined;
}

/** Note on a key event already logged what the editor made of it: a held key's repeat, and dropped, and why. */
export function keyLogNote(event: Event, note: { readonly repeat?: boolean; readonly dropped?: string }): void {
  const line = pending.get(event);
  if (line === undefined) return;
  if (note.repeat === true) line.held = true;
  if (note.dropped !== undefined) {
    line.dropped = true;
    line.why = note.dropped;
  }
}

/** Note work done for the keys, by what it was (`settle`, `caret`), and what it cost. */
export function keyLogCost(type: string, cost: number): void {
  if (lines === undefined) return;
  const at = performance.now();
  lines.push({ type, ts: round(at), at: round(at), lag: 0, wall: Date.now(), cost: round(cost) });
}

/** Note an edit applied to the paper, and what applying and drawing it cost. */
export function keyLogEdit(cost: number): void {
  if (lines === undefined) return;
  const at = performance.now();
  lines.push({ type: "tx", ts: round(at), at: round(at), lag: 0, wall: Date.now(), cost: round(cost) });
  if (drawing) return;
  // And when the frame that shows it has been drawn: a task after the frame's
  // style, layout and paint — the webview's share of a keystroke, not ours.
  drawing = true;
  requestAnimationFrame(() => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      drawing = false;
      const done = performance.now();
      lines?.push({ type: "drawn", ts: round(at), at: round(done), lag: 0, wall: Date.now(), cost: round(done - at) });
    };
    channel.port2.postMessage(undefined);
  });
}
let drawing = false;

/** Start keeping the lines, handing them to `write` once a second. Never started unless the log was asked for. */
export function startKeyTiming(write: (lines: string) => void): void {
  if (lines !== undefined) return;
  lines = [];
  writer = write;
  timeFrames();
  for (const type of KEY_EVENTS) {
    window.addEventListener(type, heard, { capture: true });
    window.addEventListener(type, handled);
  }
  setInterval(flush, 1000);
}

/**
 * What the window's own frame callbacks cost, frame by frame, while keys are
 * moving: a `frame` line, its `cost` the script run before the frame was
 * drawn, so that what is left of `drawn` is the webview's.
 */
function timeFrames(): void {
  const ask = window.requestAnimationFrame.bind(window);
  let spent = 0;
  let counting = false;
  window.requestAnimationFrame = (callback) =>
    ask((time) => {
      if (!counting) {
        counting = true;
        spent = 0;
        setTimeout(() => {
          counting = false;
          const at = performance.now();
          if (spent >= 1 && at - lastKey < 1000) lines?.push({ type: "frame", ts: round(at), at: round(at), lag: 0, wall: Date.now(), cost: round(spent) });
        }, 0);
      }
      const from = performance.now();
      try {
        callback(time);
      } finally {
        spent += performance.now() - from;
      }
    });
}
let lastKey = Number.NEGATIVE_INFINITY;
let lastCode: string | undefined;

function heard(event: Event): void {
  const at = performance.now();
  lastKey = at;
  const line: Line = { type: event.type, ts: round(event.timeStamp), at: round(at), lag: round(at - event.timeStamp), wall: Date.now() };
  if (event instanceof KeyboardEvent) {
    line.key = nameOf(event.key);
    line.repeat = event.repeat;
    // Which physical key, never: only whether it is the one before, and whether the system said.
    const code = event.code === "" || event.code === "Unidentified" ? undefined : event.code;
    line.codeKnown = code !== undefined;
    line.sameKey = code !== undefined && code === lastCode;
    lastCode = code;
    if (event.key === "Process" || event.keyCode === 229) line.process = true;
    if (event.shiftKey) line.shifted = true;
  }
  if ((event instanceof KeyboardEvent || event instanceof InputEvent) && event.isComposing) line.composing = true;
  if (event instanceof InputEvent) line.inputType = event.inputType;
  pending.set(event, line);
  lines!.push(line);
}

/** The bubbling end: what the window's listeners took over it, when it got this far. */
function handled(event: Event): void {
  const line = pending.get(event);
  if (line !== undefined) line.cost = round(performance.now() - line.at);
}

/**
 * A key's name only when it types nothing, as the named keys are written
 * (`Backspace`, `ArrowLeft`, `F5`); anything else — a letter, an accented one,
 * whatever it was — is `"char"`. So is a dead key and the input method's.
 */
export function nameOf(key: string): string {
  return /^[A-Z][A-Za-z0-9]+$/.test(key) && key !== "Dead" && key !== "Process" ? key : "char";
}

function round(ms: number): number {
  return Math.round(ms * 100) / 100;
}

let writer: ((lines: string) => void) | undefined;

function flush(): void {
  if (lines === undefined || lines.length === 0) return;
  const text = lines.map((line) => JSON.stringify(line)).join("\n") + "\n";
  lines = [];
  writer?.(text);
}
