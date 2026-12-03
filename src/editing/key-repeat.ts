/**
 * **A held key stops the moment it is let go** (pre-MVP trust fixes,
 * 2026-12-02; again after Noah's hand test on Omarchy, the same evening).
 *
 * A held key sends the same key again and again, as fast as the system is set
 * to. When the editor took longer over one of them than the system took to
 * send the next, they queued; let go of the key, and the queue played on,
 * typing or deleting for a second or more after the writer's hand was off it.
 * The release itself waits in the same queue, so nothing can hear it early.
 *
 * Two things answer it. The first is that a held key costs little: while one
 * is held the paper is laid out, and the panels and comment cards drawn, a few
 * times a second rather than once a press, and the caret kept on screen once a
 * frame. The second is this pacer: **a repeat the editor is behind on is
 * dropped**, so a queue that builds anyway drains at once instead of being
 * typed out.
 *
 * ## What the system says, and what it does not
 *
 * The first version trusted the event to say it was a repeat (`repeat`) and
 * when it was sent (`timeStamp`). In WebKitGTK on X11 both are right, and it
 * worked there (measured in the real application under Xvfb). On Wayland the
 * repeats are not the compositor's but GTK's, made in the application from a
 * timer, and neither the flag nor the time can be relied on: a repeat may say
 * it is not one, and may carry the first press's time. Noah's held key ran on
 * as before. So neither is needed now:
 *
 * - **A repeat is a press of a key that is already down** — the same physical
 *   key (`code`) with no release since — whatever its `repeat` says; or one
 *   that says it is a repeat.
 * - **At most two repeats are taken between two frames** drawn. A system that
 *   keeps up never comes near it: at 60 frames a second that is 120 repeats a
 *   second. One that does not keep up draws frames slowly, so fewer are taken,
 *   and the rest are dropped as fast as they arrive.
 * - Where repeats do carry their own times, one sent longer ago than
 *   `staleMs` is dropped as well (the first version's rule). How long ago is
 *   measured against the least wait of the last few presses that were not
 *   repeats — the clocks' difference, learnt while the writer types — and not
 *   against the hold's own repeats, which on a machine that never catches up
 *   during the hold all wait long, so that none looked late.
 * - Where they do not, **a queue is told by its pace**. A dropped repeat
 *   costs the editor next to nothing, so the next one, if it was waiting,
 *   arrives at once; one that arrives after a pause was sent while the queue
 *   was empty, and is taken. After a repeat that was typed, the next is taken
 *   only if the typing took no longer than the system's own pace between
 *   repeats — learnt from those pauses — and dropped otherwise, as one that
 *   waited behind it. Until the pace is known, the second repeat of the first
 *   key held is dropped to learn it: one character, once.
 * - A repeat of a key that has been let go — one still in the queue when the
 *   release was heard — is dropped, always.
 *
 * ## What is never dropped
 *
 * **A press that is not a repeat**: a key going down that was up. Two quick
 * presses of one key ("ll") have a release between them; a roll from one key
 * to the next is two keys. And **nothing of an input method's**: a press while
 * a composition is open, or one the input method has taken (`Process`), is
 * left to it. A repeat the writer has not seen typed yet is not a character
 * they saw, so dropping one loses nothing they meant: they hold the key until
 * the text is long enough, and it stops when they let go.
 *
 * ## The webview's own typing
 *
 * In WebKitGTK the character is not typed by the key's handler but by the
 * webview afterwards (`beforeinput`, then the change ProseMirror reads). A
 * dropped press is cancelled, and the input that would have followed it is
 * cancelled too, should it come anyway (`input`). An input that no key press
 * came before — a path where the keys never reach the page — is held to the
 * same two a frame.
 */

/** What a key press says, as the window reports it. */
export interface KeyPressTimed {
  readonly key: string;
  /** The physical key. Missing or `Unidentified` where the system does not say. */
  readonly code?: string;
  readonly repeat: boolean;
  /** When the press was made, on the page's clock (`Event.timeStamp`). */
  readonly timeStamp: number;
  /** Whether an input method's composition is open. */
  readonly isComposing?: boolean;
}

/** What a `beforeinput` says, as the window reports it. */
export interface InputTimed {
  readonly inputType: string;
  readonly isComposing?: boolean;
}

export interface KeyRepeatOptions {
  /** How long a dated repeat may have waited before it is dropped, in milliseconds. */
  readonly staleMs?: number;
  /** Repeats taken between two frames, at most. */
  readonly perFrame?: number;
  /** Counted as a frame when none has been drawn for this long: a webview that has stopped drawing still repeats. */
  readonly frameAtLeastMs?: number;
}

/** Three frames: longer than any wait a system keeping up gives a key. */
export const STALE_REPEAT_MS = 50;
/** Enough for a repeat rate of 120 a second at 60 frames. */
export const REPEATS_PER_FRAME = 2;
/** A quarter of a second without a frame counts as one. */
export const FRAME_AT_LEAST_MS = 250;
/**
 * A key last pressed longer ago than this is not held, release or none: some
 * systems never send one (macOS, for a key pressed with Command), and a
 * repeat comes far sooner than this, even from a queue.
 */
export const HELD_WITHIN_MS = 1000;
/** Presses that were not repeats, the clocks' difference is learnt from: enough that a slow one does not count. */
const FRESH_WAITS = 16;
/** A repeat arriving this soon after a dropped one was waiting behind it. */
export const QUEUED_WITHIN_MS = 4;
/** The pauses the system's pace between repeats is learnt from. */
const PACES = 8;

/** The input a held key makes, and only that: never a paste, a drop, an undo or a spelling's correction. */
const KEYED_INPUT = new Set([
  "insertText",
  "insertParagraph",
  "insertLineBreak",
  "deleteContentBackward",
  "deleteContentForward",
  "deleteWordBackward",
  "deleteWordForward",
]);

/** The input method has the key: it is the input method's to type, not ours to drop. */
function inputMethods(press: KeyPressTimed): boolean {
  return press.isComposing === true || press.key === "Process";
}

function identityOf(press: KeyPressTimed): string | undefined {
  return press.code === undefined || press.code === "" || press.code === "Unidentified" ? undefined : press.code;
}

export class KeyRepeatPacer {
  private readonly staleMs: number;
  private readonly perFrame: number;
  private readonly frameAtLeastMs: number;
  /** The keys down now, by `code`, and when each last went down. */
  private readonly down = new Map<string, number>();
  /** The keys let go since they last went down: a repeat of one is a ghost. */
  private readonly released = new Set<string>();
  /** What the last few presses that were not repeats waited: the least is how this page's clock and the system's differ. */
  private readonly freshWaits: number[] = [];
  private lastStamp = Number.NaN;
  private lastKey: string | undefined;
  private thisFrame = 0;
  private frameAt = Number.NEGATIVE_INFINITY;
  /** The last press was dropped: the input it would have made is cancelled too. */
  private swallow = false;
  /** When the last key press arrived, and whether it was typed. */
  private lastArrival = Number.NEGATIVE_INFINITY;
  private lastTaken = false;
  private lastWasRepeat = false;
  /** The pauses after a dropped repeat: the longest is about the system's pace between repeats. */
  private readonly paces: number[] = [];
  /** A key press came since the last input. */
  private pressed = false;
  private repeating = false;

  constructor(options: KeyRepeatOptions = {}) {
    this.staleMs = options.staleMs ?? STALE_REPEAT_MS;
    this.perFrame = options.perFrame ?? REPEATS_PER_FRAME;
    this.frameAtLeastMs = options.frameAtLeastMs ?? FRAME_AT_LEAST_MS;
  }

  /** Whether a key is being held now: its last press was a repeat, and it has not been let go. */
  get holding(): boolean {
    return this.repeating;
  }

  /** A frame was drawn, at `now`: the count of repeats taken since begins again. */
  frame(now = Number.NaN): void {
    this.thisFrame = 0;
    if (Number.isFinite(now)) this.frameAt = now;
  }

  /**
   * Whether to drop this press, which arrived at `now` on the page's clock:
   * a repeat the editor is behind on. Never a press that is not a repeat.
   */
  drop(press: KeyPressTimed, now: number): boolean {
    this.pressed = true;
    this.swallow = false;
    const gap = now - this.lastArrival;
    this.lastArrival = now;
    const dropped = this.decide(press, now, gap);
    this.lastTaken = !dropped;
    this.lastWasRepeat = this.repeating;
    return dropped;
  }

  private decide(press: KeyPressTimed, now: number, gap: number): boolean {
    if (inputMethods(press)) {
      this.repeating = false;
      return false;
    }
    const code = identityOf(press);
    const held = code !== undefined && now - (this.down.get(code) ?? Number.NEGATIVE_INFINITY) < HELD_WITHIN_MS;
    const ghost = code !== undefined && !held && press.repeat && this.released.has(code);
    if (code !== undefined) {
      this.down.set(code, now);
      if (!ghost) this.released.delete(code);
    }
    const repeat = press.repeat || held;
    const identity = code ?? press.key;

    if (!repeat || identity !== this.lastKey) {
      // A new press: the measure starts again from it, as it arrived.
      this.lastKey = identity;
      const dated = Number.isFinite(press.timeStamp) && press.timeStamp > 0;
      if (dated) {
        this.freshWaits.push(now - press.timeStamp);
        if (this.freshWaits.length > FRESH_WAITS) this.freshWaits.shift();
      }
      this.lastStamp = press.timeStamp;
      this.repeating = repeat;
      if (!repeat) return false;
    }
    this.repeating = !ghost;
    const stale = ghost || this.late(press, now, gap) || this.overBudget(now);
    this.swallow = stale;
    return stale;
  }

  /** The key `code` was let go. */
  release(code: string | undefined): void {
    if (code !== undefined && code !== "" && code !== "Unidentified") {
      this.down.delete(code);
      this.released.add(code);
    }
    this.repeating = this.repeating && this.down.size > 0;
    this.swallow = false;
  }

  /** The keys are elsewhere (focus went): nothing is down. */
  reset(): void {
    this.down.clear();
    this.released.clear();
    this.repeating = false;
    this.swallow = false;
    this.lastKey = undefined;
  }

  /**
   * Whether to cancel this `beforeinput`, arriving at `now`: the typing of a
   * press that was dropped, or a held key's input with no press before it,
   * over the frame's two. Never a composition's, nor any but a key's.
   */
  input(input: InputTimed, now: number): boolean {
    const keyed = KEYED_INPUT.has(input.inputType) && input.isComposing !== true;
    const orphan = !this.pressed;
    this.pressed = false;
    if (!keyed) return false;
    if (this.swallow) {
      this.swallow = false;
      return true;
    }
    return orphan && this.overBudget(now);
  }

  /** Whether this repeat waited behind others: by its time where it carries one, by its pace where not. */
  private late(press: KeyPressTimed, now: number, gap: number): boolean {
    const stamp = press.timeStamp;
    const movedOn = Number.isFinite(stamp) && stamp > 0 && stamp > this.lastStamp;
    this.lastStamp = stamp;
    if (movedOn && this.freshWaits.length > 0) {
      // The least wait of a press is the clocks' difference, not a queue.
      return now - stamp - Math.min(...this.freshWaits) > this.staleMs;
    }
    if (!this.lastTaken) {
      // After a dropped one, which cost nothing: at once is a queue, a pause is not.
      if (gap < QUEUED_WITHIN_MS) return true;
      this.paces.push(gap);
      if (this.paces.length > PACES) this.paces.shift();
      return false;
    }
    // After a typed one: queued behind it if typing it took longer than the
    // system's pace. Not after the first press, which the system waits longer after.
    if (!this.lastWasRepeat) return false;
    // The pace not known yet: this one is let go to learn it from the next (once, while the page is open).
    if (this.paces.length === 0) return true;
    return gap > 1.5 * Math.max(...this.paces);
  }

  private overBudget(now: number): boolean {
    if (now - this.frameAt >= this.frameAtLeastMs) this.frame(now);
    if (this.thisFrame >= this.perFrame) return true;
    this.thisFrame += 1;
    return false;
  }
}
