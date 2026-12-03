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
 * - **A repeat is typed no faster than the paper can be drawn.** After one is
 *   typed, the editor measures what typing and drawing it cost (`measured`).
 *   Another is taken only once a quarter as long again has passed since, and
 *   the ones in between are dropped. A dropped repeat costs next to nothing,
 *   so in that quarter the waiting ones drain, and a queue cannot build: when
 *   the key is let go, the release is heard at once. A paper that keeps up is
 *   never held back by it.
 * - Where repeats do carry their own times, one sent longer ago than
 *   `staleMs` is dropped as well (the first version's rule). How long ago is
 *   measured against the least wait of the last few presses that were not
 *   repeats — the clocks' difference, learnt while the writer types.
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
/**
 * Two of a key's events dated this close are one instant: a press and release
 * no hand makes. Clocks round; a key's travel takes tens of milliseconds.
 */
export const SAME_INSTANT_MS = 1;
/**
 * A repeat is taken only once this many times what the last one cost has
 * passed since it: the quarter left over drains the repeats that waited, each
 * dropped for a millisecond or two, while the system sends one every 25 ms.
 */
export const TYPED_SPACING = 1.25;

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
export type DropReason = "ghost" | "stale" | "pace" | "frame";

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
  /** When the last press that was typed arrived, and whether what it cost has been measured since. */
  private typedAt = Number.NEGATIVE_INFINITY;
  private typedDrawn = true;
  /** What typing one press and drawing it last cost: from its arrival until the paper showing it was drawn. */
  private typingCost = 0;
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

  /**
   * What typing the last press taken and drawing it cost, in milliseconds,
   * measured once the paper showing it was drawn. A held key is typed no
   * faster than this.
   */
  measured(cost: number): void {
    if (this.typedDrawn) return;
    this.typedDrawn = true;
    this.typingCost = Math.max(0, cost);
  }

  /** What typing one press and drawing it last cost, in milliseconds: for the key log. */
  get cost(): number {
    return this.typingCost;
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
    const dropped = this.decide(press, now);
    this.verdict = { repeat: this.repeating, ...(dropped === undefined ? {} : { dropped }) };
    if (dropped === undefined) {
      this.typedAt = now;
      this.typedDrawn = false;
    }
    return dropped !== undefined;
  }

  private decide(press: KeyPressTimed, now: number): DropReason | undefined {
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
    else if (this.late(press, now)) dropped = "stale";
    else if (this.tooSoon(now)) dropped = "pace";
    else if (this.overBudget(now)) dropped = "frame";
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

  /** Whether this repeat waited behind others, by the time it carries, where it carries its own. */
  private late(press: KeyPressTimed, now: number): boolean {
    const stamp = press.timeStamp;
    const movedOn = dated(stamp) && stamp > this.lastStamp;
    this.lastStamp = stamp;
    // The least wait of a press is the clocks' difference, not a queue.
    return movedOn && this.freshWaits.length > 0 && now - stamp - Math.min(...this.freshWaits) > this.staleMs;
  }

  /**
   * Whether the last press typed is too recent to type another: the paper
   * drawn no faster than it can be. Until the last one is measured, by what
   * the one before it cost.
   */
  private tooSoon(now: number): boolean {
    return now - this.typedAt < TYPED_SPACING * this.typingCost;
  }

  private overBudget(now: number): boolean {
    if (now - this.frameAt >= this.frameAtLeastMs) this.frame(now);
    if (this.thisFrame >= this.perFrame) return true;
    this.thisFrame += 1;
    return false;
  }
}
