/**
 * **The sheets of paper, each drawn on its own** (Noah's retest of polish
 * pass 2, 2026-12-05).
 *
 * The paper is one column (`editor.css`), and it used to be painted as one: a
 * single box in the paper's colour, with each strip of desk between two sheets
 * painted back over it in the desk's flat colour (`sheets.css`). So the gap was
 * a band of flat colour exactly as wide as the paper, and the background moving
 * behind the desk never showed in it.
 *
 * Now the column paints nothing of its own, not even a shadow: its shadow ran
 * down both sides of the whole script past every gap (Noah's third look, the
 * same day). Behind the manuscript lies a layer of sheets, one rounded box per
 * sheet, each with its own shadow all round it that ends at it
 * (`--shadow-sheet`), and the strips between them are left empty: the gap is
 * a hole in the paper, through to whatever is behind the desk.
 *
 * Where a sheet ends is where its strip of desk is, as drawn. The webview wraps
 * the lines, so a sheet is not always exactly 11in on screen (ADR-0024), and
 * the boxes are measured from the strips rather than counted. Measured once a
 * frame after the paper changed or was resized, and written only when a sheet
 * moved — a keystroke inside a sheet moves none, and costs a read.
 *
 * Until the first measure (and in a DOM with no layout) the column keeps its
 * old fill and shadow, so the paper is never drawn without its colour.
 */
import { element } from "../../toolbox/index.ts";

export interface PaperSheets {
  /** Measure now, rather than in the next frame. */
  readonly measure: () => void;
  /** Stop watching the paper, and take the sheets away. */
  readonly stop: () => void;
}

/** Where each sheet starts and ends, top to bottom, in the paper's own pixels. */
export interface SheetSpan {
  readonly top: number;
  readonly bottom: number;
}

/**
 * The sheets between the strips of desk: the first from the paper's top, the
 * last to its foot, each other one from the strip above it to the strip below.
 */
export function sheetSpans(height: number, strips: readonly SheetSpan[]): SheetSpan[] {
  const spans: SheetSpan[] = [];
  let top = 0;
  for (const strip of strips) {
    spans.push({ top, bottom: strip.top });
    top = strip.bottom;
  }
  spans.push({ top, bottom: height });
  return spans;
}

/** Draw the sheets behind the manuscript on this paper, and keep them where the strips are. */
export function drawPaperSheets(page: HTMLElement): PaperSheets {
  const view = page.ownerDocument.defaultView;
  const layer = element("div", { className: "page__sheets" });
  layer.setAttribute("aria-hidden", "true");
  page.prepend(layer);

  let drawn = "";
  let frame: number | undefined;

  const measure = (): void => {
    if (frame !== undefined) view?.cancelAnimationFrame(frame);
    frame = undefined;
    const box = page.getBoundingClientRect();
    // Behind another workspace, or no layout at all: nothing to measure by.
    if (box.height === 0) return;
    // The sheets are inside the paper's zoom, so they are placed in its own pixels.
    const zoom = Number.parseFloat(view?.getComputedStyle(page).zoom ?? "") || 1;
    const strips = [...page.querySelectorAll(".sheet-break__desk")].map((strip) => {
      const at = strip.getBoundingClientRect();
      return { top: (at.top - box.top) / zoom, bottom: (at.bottom - box.top) / zoom };
    });
    const spans = sheetSpans(box.height / zoom, strips);
    const key = spans.map((span) => `${span.top} ${span.bottom}`).join(",");
    if (key === drawn) return;
    drawn = key;
    while (layer.children.length > spans.length) layer.lastElementChild!.remove();
    while (layer.children.length < spans.length) layer.append(element("div", { className: "page__sheet" }));
    spans.forEach((span, index) => {
      const sheet = layer.children[index] as HTMLElement;
      sheet.style.setProperty("--sheet-top", String(span.top));
      sheet.style.setProperty("--sheet-height", String(span.bottom - span.top));
    });
    page.classList.add("page--sheets");
  };

  const schedule = (): void => {
    if (frame !== undefined) return;
    if (view === null || typeof view.requestAnimationFrame !== "function") return;
    frame = view.requestAnimationFrame(measure);
  };

  // Anything in the paper changing may move a strip: a seam drawn again, a
  // line wrapping, a draft put on it. The sheets' own changes move nothing.
  const MutationObserverOf = view?.MutationObserver;
  const changes =
    MutationObserverOf === undefined
      ? undefined
      : new MutationObserverOf((records) => {
          if (records.some((record) => !layer.contains(record.target))) schedule();
        });
  changes?.observe(page, { childList: true, subtree: true, characterData: true });
  // The window resized, the zoom changed, or a line grew the paper.
  const ResizeObserverOf = (view as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver;
  const resizes = ResizeObserverOf === undefined ? undefined : new ResizeObserverOf(schedule);
  resizes?.observe(page);
  schedule();

  return {
    measure,
    stop: () => {
      if (frame !== undefined) view?.cancelAnimationFrame(frame);
      frame = undefined;
      changes?.disconnect();
      resizes?.disconnect();
      layer.remove();
      page.classList.remove("page--sheets");
    },
  };
}
