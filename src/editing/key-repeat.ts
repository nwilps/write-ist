/**
 * **A held key stops the moment it is let go** (pre-MVP trust fixes,
 * 2026-12-02).
 *
 * A held key sends the same key again and again, as fast as the system is set
 * to — Noah's, on Omarchy, very fast. When the editor took longer over one of
 * them than the system took to send the next, they queued; let go of the key,
 * and the queue played on, typing or deleting for a second or more after the
 * writer's hand was off it. The release itself waits in the same queue, so
 * nothing can hear it early.
 *
 * Two things answer it. The first is that a held key costs little: the paper
 * is laid out once a frame rather than once a press while a key is held
 * (`SessionPorts.settleLater`), and the caret is kept on screen once a frame
 * too. The second is this: **a repeat that has waited too long is dropped**,
 * so a queue that builds anyway drains at once instead of being typed out.
 *
 * ## Which presses are dropped
 *
 * Only repeats — `event.repeat` — and only stale ones. **A press that is not a
 * repeat is never dropped**: every key the writer pressed is typed. A repeat
 * the writer has not seen typed yet is not a character they saw, so dropping
 * one loses nothing they meant: they hold the key until the text is long
 * enough, and it stops when they let go.
 *
 * A repeat is stale when it was sent longer ago than `staleMs`. When it was
 * sent is the event's `timeStamp`, measured against the clock the first press
 * of the key arrived by. Not every system dates its repeats — some carry the
 * time of the first press on every one (GTK on Wayland may) — so a repeat
 * whose time does not move on from the one before is not dated, and then a
 * gentler rule holds instead: no more than `perFrame` repeats are taken
 * between two frames, which a system keeping up never comes near.
 */

/** What a key press says, as the window reports it. */
export interface KeyPressTimed {
  readonly key: string;
  readonly repeat: boolean;
  /** When the press was made, on the page's clock (`Event.timeStamp`). */
  readonly timeStamp: number;
}

export interface KeyRepeatOptions {
  /** How long a repeat may have waited before it is dropped, in milliseconds. */
  readonly staleMs?: number;
  /** Repeats taken between two frames, at most, when repeats are not dated. */
  readonly perFrame?: number;
}

/** Three frames: longer than any wait a system keeping up gives a key. */
export const STALE_REPEAT_MS = 50;
/** Enough for a repeat rate of 180 a second at 60 frames. */
export const REPEATS_PER_FRAME = 3;

export class KeyRepeatPacer {
  private readonly staleMs: number;
  private readonly perFrame: number;
  /** The least a press of this key has been seen to wait: how this page's clock and the system's differ. */
  private skew: number | undefined;
  private lastStamp = Number.NaN;
  private lastKey: string | undefined;
  private thisFrame = 0;

  constructor(options: KeyRepeatOptions = {}) {
    this.staleMs = options.staleMs ?? STALE_REPEAT_MS;
    this.perFrame = options.perFrame ?? REPEATS_PER_FRAME;
  }

  /** A frame was drawn: the count of repeats taken since begins again. */
  frame(): void {
    this.thisFrame = 0;
  }

  /**
   * Whether to drop this press, which arrived at `now` on the page's clock:
   * a repeat the editor is behind on. Never a press that is not a repeat.
   */
  drop(press: KeyPressTimed, now: number): boolean {
    const stamp = press.timeStamp;
    const dated = Number.isFinite(stamp) && stamp > 0;
    const waited = now - stamp;

    if (!press.repeat || press.key !== this.lastKey) {
      // A new press: the measure starts again from it, as it arrived.
      this.lastKey = press.key;
      this.skew = dated ? waited : undefined;
      this.lastStamp = stamp;
      this.thisFrame = 1;
      return false;
    }

    const movedOn = dated && stamp > this.lastStamp;
    this.lastStamp = stamp;
    let stale: boolean;
    if (movedOn) {
      // The least wait seen is the clocks' difference, not a queue.
      this.skew = this.skew === undefined ? waited : Math.min(this.skew, waited);
      stale = waited - this.skew > this.staleMs;
    } else {
      stale = this.thisFrame >= this.perFrame;
    }
    if (!stale) this.thisFrame += 1;
    return stale;
  }
}
