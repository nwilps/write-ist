// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE_DELAY, foldOnHover, OPEN_DELAY, OPEN_REACH, OUT, STAY_MARGIN } from "../../app/src/workspaces/editor/panel-fold.ts";

/** A column 240px wide with the 12px gap, from 72px down to 472px. */
const REACH = { reach: 252, top: 72, bottom: 472 };

let column: HTMLElement;
let stops: (() => void)[] = [];

function fold(side: "left" | "right"): void {
  stops.push(foldOnHover(column, side, () => REACH));
}

function point(clientX: number, clientY = 200, target: EventTarget = document.body): void {
  const event = new MouseEvent("pointermove", { clientX, clientY, bubbles: true }) as unknown as PointerEvent;
  target.dispatchEvent(event);
}

const out = (): boolean => column.classList.contains(OUT);

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(window, "innerWidth", { value: 1100, configurable: true });
  column = document.createElement("aside");
  document.body.append(column);
});

afterEach(() => {
  stops.forEach((stop) => stop());
  stops = [];
  column.remove();
  vi.useRealTimers();
});

describe("a folded side column on the pointer", () => {
  it("opens after the delay when the pointer is flung to the window's very edge, on either side", () => {
    fold("left");
    point(0);
    vi.advanceTimersByTime(OPEN_DELAY - 1);
    expect(out()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(out()).toBe(true);

    stops.forEach((stop) => stop());
    stops = [];
    column.classList.remove(OUT);
    fold("right");
    point(1100);
    vi.advanceTimersByTime(OPEN_DELAY);
    expect(out()).toBe(true);
  });

  it("opens a little inward of the strip, at any height, but not further in", () => {
    fold("left");
    point(OPEN_REACH);
    vi.advanceTimersByTime(OPEN_DELAY);
    expect(out()).toBe(true);
    column.classList.remove(OUT);
    point(OPEN_REACH + 1);
    vi.advanceTimersByTime(OPEN_DELAY * 4);
    expect(out()).toBe(false);
    point(0, REACH.bottom + 300);
    vi.advanceTimersByTime(OPEN_DELAY);
    expect(out()).toBe(true);
    // At the edge below the column and past the margin it stays out: no open, close, open.
    vi.advanceTimersByTime(CLOSE_DELAY * 4);
    expect(out()).toBe(true);
  });

  it("does not open for a pointer that only passes the edge", () => {
    fold("left");
    point(5);
    vi.advanceTimersByTime(OPEN_DELAY / 2);
    point(300);
    vi.advanceTimersByTime(OPEN_DELAY * 4);
    expect(out()).toBe(false);
  });

  it("stays out over the column and the margin around it, which reaches further than the open zone", () => {
    fold("left");
    point(10);
    vi.advanceTimersByTime(OPEN_DELAY);
    expect(STAY_MARGIN + REACH.reach).toBeGreaterThan(OPEN_REACH);
    for (const [x, y] of [
      [100, 200],
      [REACH.reach + STAY_MARGIN, 200],
      [100, REACH.top - STAY_MARGIN],
      [100, REACH.bottom + STAY_MARGIN],
    ] as const) {
      point(x, y);
      vi.advanceTimersByTime(CLOSE_DELAY * 4);
      expect(out()).toBe(true);
    }
    // A menu dropped from the column, wherever it reaches, keeps it out.
    const menu = column.appendChild(document.createElement("div"));
    point(REACH.reach + STAY_MARGIN + 200, 200, menu);
    vi.advanceTimersByTime(CLOSE_DELAY * 4);
    expect(out()).toBe(true);
  });

  it("folds after the close delay once the pointer is past the margin, and not if it comes back in time", () => {
    fold("right");
    point(1095);
    vi.advanceTimersByTime(OPEN_DELAY);
    point(1100 - REACH.reach - STAY_MARGIN - 1);
    vi.advanceTimersByTime(CLOSE_DELAY - 1);
    point(1000);
    vi.advanceTimersByTime(CLOSE_DELAY * 4);
    expect(out()).toBe(true);
    point(400);
    vi.advanceTimersByTime(CLOSE_DELAY - 1);
    expect(out()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(out()).toBe(false);
  });

  it("never flaps: a pointer jittering at the old strip's edge, as the column moves, settles once", () => {
    fold("left");
    const changes: boolean[] = [];
    new MutationObserver(() => changes.push(out())).observe(column, { attributes: true });
    for (let i = 0; i < 40; i += 1) {
      point(i % 2 === 0 ? 13 : 16);
      vi.advanceTimersByTime(50);
    }
    vi.advanceTimersByTime(CLOSE_DELAY * 4);
    return Promise.resolve().then(() => {
      expect(out()).toBe(true);
      expect(changes).toEqual([true]);
    });
  });

  it("folds when the pointer leaves the window, and stops listening once disposed", () => {
    fold("left");
    point(0);
    vi.advanceTimersByTime(OPEN_DELAY);
    document.body.dispatchEvent(new MouseEvent("pointerout", { relatedTarget: null, bubbles: true }));
    vi.advanceTimersByTime(CLOSE_DELAY);
    expect(out()).toBe(false);
    stops.forEach((stop) => stop());
    stops = [];
    point(0);
    vi.advanceTimersByTime(OPEN_DELAY * 4);
    expect(out()).toBe(false);
  });
});
