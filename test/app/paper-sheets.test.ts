/**
 * The sheets of paper drawn one by one behind the manuscript, so the gap
 * between two is a hole the background shows through (`paper-sheets.ts`;
 * Noah's retest of polish pass 2, 2026-12-05).
 *
 * jsdom lays nothing out, so the paper's strips are given their places here,
 * as the webview would report them; what is checked is the sheets drawn from
 * them. The look is `drop-shadows.test.ts`; the real app was measured by eye
 * and by pixel (the pull request).
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawPaperSheets, sheetSpans } from "../../app/src/workspaces/editor/paper-sheets.ts";

/** A box at these heights, as `getBoundingClientRect` gives one. */
const box = (top: number, bottom: number, width = 816): DOMRect =>
  ({ top, bottom, height: bottom - top, left: 0, right: width, width, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

/** A paper this tall, scrolled so its top is at `top`, with a strip of desk at each of these heights. */
function paper(height: number, strips: readonly number[], top = -300, gap = 12): HTMLElement {
  const page = document.createElement("div");
  page.className = "page";
  page.getBoundingClientRect = () => box(top, top + height);
  for (const at of strips) {
    const strip = document.createElement("div");
    strip.className = "sheet-break__desk";
    strip.getBoundingClientRect = () => box(top + at, top + at + gap);
    page.append(strip);
  }
  document.body.append(page);
  return page;
}

const drawn = (page: HTMLElement): [number, number][] =>
  [...page.querySelectorAll<HTMLElement>(".page__sheet")].map((sheet) => [
    Number(sheet.style.getPropertyValue("--sheet-top")),
    Number(sheet.style.getPropertyValue("--sheet-height")),
  ]);

afterEach(() => {
  document.body.replaceChildren();
});

describe("the sheets between the strips", () => {
  it("run from the paper's top to the first strip, strip to strip, and from the last to its foot", () => {
    expect(sheetSpans(2148, [{ top: 1056, bottom: 1068 }, { top: 2124, bottom: 2136 }])).toEqual([
      { top: 0, bottom: 1056 },
      { top: 1068, bottom: 2124 },
      { top: 2136, bottom: 2148 },
    ]);
  });

  it("are one sheet when there is no strip", () => {
    expect(sheetSpans(500, [])).toEqual([{ top: 0, bottom: 500 }]);
  });
});

describe("drawing them", () => {
  it("draws a box for each sheet, at the strips as laid out, whatever their length", () => {
    // The second sheet a row longer than 11in, as the webview's wrapping makes one.
    const page = paper(2300, [1056, 2140]);
    const sheets = drawPaperSheets(page);
    sheets.measure();
    expect(drawn(page)).toEqual([
      [0, 1056],
      [1068, 1072],
      [2152, 148],
    ]);
    expect(page.classList.contains("page--sheets")).toBe(true);
    // Nothing is drawn in the gaps: the strips are left as they are.
    for (const strip of page.querySelectorAll<HTMLElement>(".sheet-break__desk")) {
      expect(strip.getAttribute("style")).toBeNull();
      expect(strip.childElementCount).toBe(0);
    }
    sheets.stop();
  });

  it("is out of reach of a screen reader and the pointer, and in the paper behind its text", () => {
    const page = paper(1056, []);
    const sheets = drawPaperSheets(page);
    const layer = page.querySelector(".page__sheets")!;
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(page.firstElementChild).toBe(layer);
    sheets.stop();
  });

  it("places the sheets in the paper's own pixels under a zoom", () => {
    const page = paper(2148 * 1.5, [1056 * 1.5, 2124 * 1.5], -300, 12 * 1.5);
    page.style.setProperty("zoom", "1.5");
    const sheets = drawPaperSheets(page);
    sheets.measure();
    expect(drawn(page)).toEqual([
      [0, 1056],
      [1068, 1056],
      [2136, 12],
    ]);
    sheets.stop();
  });

  it("writes nothing when no sheet has moved, and only then", () => {
    const page = paper(2148, [1056, 2124]);
    const sheets = drawPaperSheets(page);
    sheets.measure();
    const first = page.querySelectorAll(".page__sheet")[1] as HTMLElement;
    const write = vi.spyOn(first.style, "setProperty");
    sheets.measure();
    expect(write).not.toHaveBeenCalled();
    // A line more on the first sheet: the strip below it moves, and the sheets follow.
    const strip = page.querySelector<HTMLElement>(".sheet-break__desk")!;
    strip.getBoundingClientRect = () => box(-300 + 1072, -300 + 1084);
    sheets.measure();
    expect(drawn(page)).toEqual([
      [0, 1072],
      [1084, 1040],
      [2136, 12],
    ]);
    sheets.stop();
  });

  it("draws one less sheet when a strip goes", () => {
    const page = paper(2148, [1056, 2124]);
    const sheets = drawPaperSheets(page);
    sheets.measure();
    page.querySelectorAll(".sheet-break__desk")[1]!.remove();
    sheets.measure();
    expect(drawn(page)).toEqual([
      [0, 1056],
      [1068, 1080],
    ]);
    sheets.stop();
  });

  it("leaves the paper's own fill alone while it cannot be measured, behind another workspace", () => {
    const page = paper(0, []);
    const sheets = drawPaperSheets(page);
    sheets.measure();
    expect(page.classList.contains("page--sheets")).toBe(false);
    expect(drawn(page)).toEqual([]);
    sheets.stop();
  });

  it("takes the sheets away and gives the paper its fill back when stopped", () => {
    const page = paper(1056, []);
    const sheets = drawPaperSheets(page);
    sheets.measure();
    sheets.stop();
    expect(page.querySelector(".page__sheets")).toBeNull();
    expect(page.classList.contains("page--sheets")).toBe(false);
  });
});
