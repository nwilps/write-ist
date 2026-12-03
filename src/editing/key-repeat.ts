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
 * timer. **Noah's key log from Omarchy showed what they look like** (Hyprland,
 * WebKitGTK 2.54): each repeat reaches the page as **a release and then a
 * press** of the same key, neither marked as a repeat, **both dated with the
 * first press's time**. The real release, when the writer lets go, is dated
 * when it happened. So each repeat looked like a key let go and pressed again,
 * and nothing was ever dropped: 59 repeats in a 1.7 s hold, 38 typed after the
 * release, the last 2.5 s after it.
 *
 * - **A repeat is a press of a key that is already down** — the same physical
 *   key (`code`) with no release since — whatever its `repeat` says; or one
 *   that says it is a repeat.
 * - **A release dated no later than the press it ends is not a release**: it
 *   is one of a repeat's pair, made with the press's time (Wayland). No hand
 *   lets go of a key in the same millisecond it pressed it, so a real one is
 *   always dated later. The key stays down, and the press after it is a repeat.
 * - **A press dated no later than its key's last release is a repeat** too:
 *   a release and press made together, by the system and not by a hand (X11
 *   sends its repeats so, where it does not mark them).
 * - Where repeats do carry their own times, one sent longer ago than
 *   `staleMs` is dropped as well (the first version's rule). How long ago is
 *   measured against the least wait of the last few presses that were not
 *   repeats — the clocks' difference, learnt while the writer types.
 * - Where they do not — Wayland's are all dated with the first press —
 *   **a queue is told by its pace** (e474e83's rule, which never ran there,
 *   because the pairs were not known for repeats). A dropped repeat costs the
 *   editor next to nothing, so the next one, if it was waiting, arrives at
 *   once; one that arrives after a pause was sent while the queue was empty,
 *   and is taken. After a repeat that was typed, the next is taken only if
 *   the typing took no longer than the system's own pace between repeats —
 *   learnt from those pauses — and dropped otherwise, as one that waited
 *   behind it. Until the pace is known, the second repeat of the first key
 *   held is dropped to learn it: one character, once. For a pair, its pause
 *   is counted to its release, which comes first: the two halves of a pair
 *   reach the page as much as 20 ms apart on a busy machine (the log).
 * - **At most two repeats are taken between two frames** drawn.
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
/**
 * A tenth of a second without a frame counts as one. Under load WebKitGTK may
 * draw nothing for a quarter of a second while the keys keep coming (measured
 * under Xvfb), and at a quarter a held key typed two and then stalled.
 */
export const FRAME_AT_LEAST_MS = 100;
/**
 * A key last pressed longer ago than this is not held, release or none: some
 * systems never send one (macOS, for a key pressed with Command), and a
 * repeat comes far sooner than this, even from a queue.
 */
export const HELD_WITHIN_MS = 1000;
/** Presses that were not repeats, the clocks' difference is learnt from: enough that a slow one does not count. */
const FRESH_WAITS = 16;
/**
 * Two of a key's events dated this close are one instant: a press and release
 * no hand makes. Clocks round; a key's travel takes tens of milliseconds.
 */
export const SAME_INSTANT_MS = 1;
/** A repeat arriving this soon after a dropped one was waiting behind it. */
export const QUEUED_WITHIN_MS = 4;
/** The pauses the system's pace between repeats is learnt from. */
const PACES = 8;
/** A repeat that came this much slower than the system's pace after a typed one waited behind it. */
export const PACE_SLACK = 1.5;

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

function identityOf(press: { readonly code?: string }): string | undefined {
  return press.code === undefined || press.code === "" || press.code === "Unidentified" ? undefined : press.code;
}

function dated(stamp: number | undefined): stamp is number {
  return stamp !== undefined && Number.isFinite(stamp) && stamp > 0;
}

/** Why a press was dropped, for the key log. */
export type DropReason = "ghost" | "stale" | "queued" | "pace" | "frame";

export class KeyRepeatPacer {
  private readonly staleMs: number;
  private readonly perFrame: number;
  private readonly frameAtLeastMs: number;
  /** The keys down now, by `code`, and when each last went down. */
  private readonly down = new Map<string, number>();
  /** The time each key down now was dated with when it went down: a release dated no later is a repeat's. */
  private readonly pressedAt = new Map<string, number>();
  /** The time each key's last release was dated with, and when it was heard: a press dated no later is a repeat. */
  private readonly releasedAt = new Map<string, { readonly stamp: number; readonly heard: number }>();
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
  /** When the last key press arrived, whether it was typed, and whether it was a repeat. */
  private lastArrival = Number.NEGATIVE_INFINITY;
  private lastTaken = false;
  private lastWasRepeat = false;
  /** When a repeat's own release (Wayland) was last heard: the pair's pause is counted to it. */
  private pairHeard = Number.NaN;
  /** The pauses after a dropped repeat: the longest is about the system's pace between repeats. */
  private readonly paces: number[] = [];
  /** A key press came since the last input. */
  private pressed = false;
  private repeating = false;
  /** What was decided of the last press, for the key log. */
  private verdict: { readonly repeat: boolean; readonly dropped?: DropReason } = { repeat: false };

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

  /** What was decided of the last press: whether it was taken as a repeat, and why it was dropped, if it was. */
  get last(): { readonly repeat: boolean; readonly dropped?: DropReason } {
    return this.verdict;
  }

  /**
   * Whether to drop this press, which arrived at `now` on the page's clock:
   * a repeat the editor is behind on. Never a press that is not a repeat.
   */
  drop(press: KeyPressTimed, now: number): boolean {
    this.pressed = true;
    this.swallow = false;
    // A pair's pause is counted to its release, heard just before it.
    const heard = Number.isFinite(this.pairHeard) && this.pairHeard >= this.lastArrival ? this.pairHeard : now;
    const gap = heard - this.lastArrival;
    this.pairHeard = Number.NaN;
    this.lastArrival = now;
    const dropped = this.decide(press, now, gap);
    this.verdict = { repeat: this.repeating, ...(dropped === undefined ? {} : { dropped }) };
    this.lastTaken = dropped === undefined;
    this.lastWasRepeat = this.repeating;
    return dropped !== undefined;
  }

  private decide(press: KeyPressTimed, now: number, gap: number): DropReason | undefined {
    if (inputMethods(press)) {
      this.repeating = false;
      return undefined;
    }
    const code = identityOf(press);
    const held = code !== undefined && now - (this.down.get(code) ?? Number.NEGATIVE_INFINITY) < HELD_WITHIN_MS;
    // Dated no later than the key's last release, and soon after it: the system's pair, not a hand's.
    const up = code === undefined ? undefined : this.releasedAt.get(code);
    const paired =
      up !== undefined &&
      !held &&
      dated(press.timeStamp) &&
      press.timeStamp <= up.stamp + SAME_INSTANT_MS &&
      now >= up.heard &&
      now - up.heard < HELD_WITHIN_MS;
    const ghost = code !== undefined && !held && !paired && press.repeat && this.released.has(code);
    if (code !== undefined) {
      if (!held && !paired) this.pressedAt.set(code, press.timeStamp);
      this.down.set(code, now);
      if (!ghost) this.released.delete(code);
    }
    const repeat = press.repeat || held || paired;
    const identity = code ?? press.key;

    if (!repeat || identity !== this.lastKey) {
      // A new press: the measure starts again from it, as it arrived.
      this.lastKey = identity;
      if (dated(press.timeStamp)) {
        this.freshWaits.push(now - press.timeStamp);
        if (this.freshWaits.length > FRESH_WAITS) this.freshWaits.shift();
      }
      this.lastStamp = press.timeStamp;
      this.repeating = repeat;
      if (!repeat) return undefined;
    }
    this.repeating = !ghost;
    let dropped: DropReason | undefined;
    if (ghost) dropped = "ghost";
    else dropped = this.late(press, now, gap) ?? (this.overBudget(now) ? "frame" : undefined);
    this.swallow = dropped !== undefined;
    return dropped;
  }

  /**
   * The key `code` was let go, the release dated `timeStamp`. Whether it was:
   * a release dated no later than the press it ends is a repeat's own, made
   * with the press's time (Wayland), and the key is still down.
   */
  release(code: string | undefined, timeStamp?: number, now = Number.NaN): boolean {
    const key = identityOf({ code });
    if (key !== undefined) {
      const pressed = this.pressedAt.get(key);
      if (this.down.has(key) && dated(timeStamp) && dated(pressed) && timeStamp <= pressed + SAME_INSTANT_MS) {
        this.swallow = false;
        this.pairHeard = now;
        return false;
      }
      this.down.delete(key);
      this.pressedAt.delete(key);
      this.released.add(key);
      if (dated(timeStamp) && Number.isFinite(now)) this.releasedAt.set(key, { stamp: timeStamp, heard: now });
      else this.releasedAt.delete(key);
    }
    this.repeating = this.repeating && this.down.size > 0;
    this.swallow = false;
    return true;
  }

  /** The keys are elsewhere (focus went): nothing is down. */
  reset(): void {
    this.down.clear();
    this.pressedAt.clear();
    this.releasedAt.clear();
    this.released.clear();
    this.repeating = false;
    this.swallow = false;
    this.lastKey = undefined;
    this.pairHeard = Number.NaN;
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
  private late(press: KeyPressTimed, now: number, gap: number): DropReason | undefined {
    const stamp = press.timeStamp;
    const movedOn = dated(stamp) && stamp > this.lastStamp;
    this.lastStamp = stamp;
    if (movedOn && this.freshWaits.length > 0) {
      // The least wait of a press is the clocks' difference, not a queue.
      return now - stamp - Math.min(...this.freshWaits) > this.staleMs ? "stale" : undefined;
    }
    if (!this.lastTaken) {
      // After a dropped one, which cost nothing: at once is a queue, a pause is not.
      if (gap < QUEUED_WITHIN_MS) return "queued";
      this.paces.push(gap);
      if (this.paces.length > PACES) this.paces.shift();
      return undefined;
    }
    // After a typed one: queued behind it if typing it took longer than the
    // system's pace. Not after the first press, which the system waits longer after.
    if (!this.lastWasRepeat) return undefined;
    // The pace not known yet: this one is let go to learn it from the next (once, while the page is open).
    if (this.paces.length === 0) return "pace";
    return gap > PACE_SLACK * Math.max(...this.paces) ? "pace" : undefined;
  }

  private overBudget(now: number): boolean {
    if (now - this.frameAt >= this.frameAtLeastMs) this.frame(now);
    if (this.thisFrame >= this.perFrame) return true;
    this.thisFrame += 1;
    return false;
  }
}
