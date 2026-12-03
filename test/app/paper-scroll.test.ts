/**
 * Scroll Down and Scroll Up (Ctrl+Down, Ctrl+Up) bring the caret along
 * (`paper-scroll.ts`): the paper moves a line, and the caret is never left
 * under a fade or off the window. Played on a laid-out stand-in for the paper —
 * one line of the script a position, 20px a line, a window 400px high with a
 * 40px fade at each end — because jsdom draws nothing; the real paper was
 * checked in headless Chrome (the pull request says how).
 */
import { describe, expect, it } from "vitest";
import { scrollWithCaret, type ScrollingPaper } from "../../app/src/workspaces/editor/paper-scroll.ts";
import { commandById, commandForKey, isRebindable, keyTakenAway, COMMANDS } from "../../app/src/workspaces/editor/commands.ts";

const LINE = 20;
const WINDOW = 400;
const FADE = 40;
/** The paper's own room above its first line and below its last. */
const MARGIN = 60;

/** A script of `lines` lines in a window, the caret on `caret`, scrolled `top` down. */
function paper(lines: number, caret = 0, top = 0) {
  const state = { caret, top, moves: 0 };
  const furthest = Math.max(0, MARGIN * 2 + lines * LINE - WINDOW);
  const lineTop = (at: number): number => MARGIN + at * LINE - state.top;
  const stand: ScrollingPaper = {
    caret: () => ({ top: lineTop(state.caret), bottom: lineTop(state.caret) + LINE, left: 100 }),
    band: () => ({ top: FADE, bottom: WINDOW - FADE }),
    scrollBy: (pixels) => {
      const from = state.top;
      state.top = Math.min(furthest, Math.max(0, state.top + pixels));
      return state.top - from;
    },
    positionAt: (_left, y) => Math.min(lines - 1, Math.max(0, Math.floor((y + state.top - MARGIN) / LINE))),
    putCaret: (position) => {
      state.caret = position;
      state.moves += 1;
    },
  };
  const inSight = (): boolean => stand.caret().top >= FADE && stand.caret().bottom <= WINDOW - FADE;
  return { stand, state, inSight, furthest };
}

describe("Scroll Down and Scroll Up", () => {
  it("move the paper a line, and leave the caret alone while it is in sight", () => {
    const { stand, state } = paper(200, 5);
    expect(scrollWithCaret(stand, 1)).toBe(true);
    expect(state.top).toBe(LINE);
    expect(state.caret).toBe(5);
    expect(state.moves).toBe(0);
  });

  it("keep the caret in sight after press on press, all the way down and back up", () => {
    const { stand, state, inSight, furthest } = paper(200);
    for (let press = 0; press < 300; press += 1) {
      scrollWithCaret(stand, 1);
      expect(inSight()).toBe(true);
    }
    expect(state.top).toBe(furthest);
    for (let press = 0; press < 300; press += 1) {
      scrollWithCaret(stand, -1);
      expect(inSight()).toBe(true);
    }
    expect(state.top).toBe(0);
  });

  it("drag the caret along a line at a time, on the line nearest the edge it left by", () => {
    const { stand, state } = paper(200, 0);
    // The caret on the first line sits at 60px; two lines down it would be under the top fade.
    scrollWithCaret(stand, 1);
    expect(state.caret).toBe(0);
    scrollWithCaret(stand, 1);
    expect(state.caret).toBe(1);
    scrollWithCaret(stand, 1);
    expect(state.caret).toBe(2);
  });

  it("do nothing at the top of the script going up, or at its foot going down", () => {
    const top = paper(200, 3);
    expect(scrollWithCaret(top.stand, -1)).toBe(false);
    expect([top.state.top, top.state.caret, top.state.moves]).toEqual([0, 3, 0]);
    const foot = paper(200, 199, Number.POSITIVE_INFINITY);
    foot.state.top = foot.furthest;
    expect(scrollWithCaret(foot.stand, 1)).toBe(false);
    expect([foot.state.top, foot.state.caret, foot.state.moves]).toEqual([foot.furthest, 199, 0]);
  });

  it("do nothing in a script shorter than the window", () => {
    const short = paper(5, 4);
    expect(scrollWithCaret(short.stand, 1)).toBe(false);
    expect(scrollWithCaret(short.stand, -1)).toBe(false);
    expect(short.state.caret).toBe(4);
  });

  it("bring back a caret the wheel had left far off the window", () => {
    const { stand, state, inSight } = paper(400, 10, 3000);
    expect(inSight()).toBe(false);
    scrollWithCaret(stand, 1);
    expect(inSight()).toBe(true);
    const below = paper(400, 390, 0);
    scrollWithCaret(below.stand, 1);
    expect(below.inSight()).toBe(true);
    expect(below.state.caret).toBeLessThan(390);
  });
});

describe("their keys", () => {
  const press = (key: string, shiftKey = false) => ({ key, ctrlKey: true, altKey: false, metaKey: false, shiftKey });

  it("are Ctrl+Down and Ctrl+Up on the paper, the writer's to rebind", () => {
    expect(commandForKey(press("ArrowDown"), "editor")?.id).toBe("scroll-down");
    expect(commandForKey(press("ArrowUp"), "editor")?.id).toBe("scroll-up");
    expect(isRebindable(commandById("scroll-down")!)).toBe(true);
    expect(isRebindable(commandById("scroll-up")!)).toBe(true);
    // One registry: no other command of the Editor's has either key.
    const claims = COMMANDS.filter((command) => commandForKey(press("ArrowDown"), command.keys ?? "editor", [command]) !== undefined);
    expect(claims.map((command) => command.id)).toEqual(["scroll-down"]);
  });

  it("leave Ctrl+Shift+Down and Ctrl+Shift+Up to the webview, which selects with them", () => {
    expect(commandForKey(press("ArrowDown", true), "editor")).toBeUndefined();
    expect(keyTakenAway(press("ArrowDown", true), "editor")).toBe(false);
    expect(commandForKey(press("ArrowUp", true), "editor")).toBeUndefined();
  });
});
