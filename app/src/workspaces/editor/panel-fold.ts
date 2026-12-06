/**
 * When a folded side column slides out, and when it folds again
 * (Settings ▸ Fold side panels, `panels.css`).
 *
 * CSS `:hover` could not do it: the hit area was only the strip showing, and
 * it moved as the column slid, so the column flapped in and out at the strip's
 * edge, and a pointer flung to the screen's edge missed it. So the pointer is
 * measured against **the window's edges and the column's own size**, never
 * against where the column is drawn, which cannot flicker:
 *
 * - **Folded**, it opens once the pointer has been within `OPEN_REACH` of its
 *   edge of the window, the edge itself included, at any height, for
 *   `OPEN_DELAY`. That is the
 *   strip and a little inward, not so wide that the writer opens it by
 *   accident while writing near the paper's edge.
 * - **Out**, it stays while the pointer is over it or within `STAY_MARGIN`
 *   around it, or at the edge, and folds `CLOSE_DELAY` after the pointer leaves
 *   those. The stay-out area holds the whole open area and more, so there is no in and out at
 *   a boundary.
 *
 * The keys still hold a column out through `:focus-within` (Alt+F opens File
 * in it). Outside a folded desk the class this sets is read by nothing.
 */

/** How long the pointer rests at the edge before the column slides out. */
export const OPEN_DELAY = 200;
/** How long after the pointer leaves before the column folds again. */
export const CLOSE_DELAY = 300;
/** How far in from the window's edge counts as at the strip: the strip's 28px and a little more. */
export const OPEN_REACH = 40;
/** How far around the slid-out column the pointer may wander and keep it out. */
export const STAY_MARGIN = 48;

/** The class that slides a folded column out (`panels.css`). */
export const OUT = "desk__column--out";

/** Where a column is when out, in pixels: how far it reaches in from its edge of the window, and its top and bottom. */
export interface ColumnReach {
  readonly reach: number;
  readonly top: number;
  readonly bottom: number;
}

/** The column's reach as laid out: its width and the gap at the window's edge. Its sliding moves neither. */
function measured(column: HTMLElement): ColumnReach {
  const window = column.ownerDocument.defaultView;
  const gap = Number.parseFloat(window?.getComputedStyle(column).getPropertyValue("--space-panel-gap") ?? "");
  const rect = column.getBoundingClientRect();
  return { reach: rect.width + (Number.isFinite(gap) ? gap : 0), top: rect.top, bottom: rect.bottom };
}

/** Slide `column` out and back on the pointer. Returns what stops it. */
export function foldOnHover(
  column: HTMLElement,
  side: "left" | "right",
  measure: (column: HTMLElement) => ColumnReach = measured,
): () => void {
  const document = column.ownerDocument;
  const window = document.defaultView!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: boolean | undefined;

  const set = (out: boolean): void => {
    pending = undefined;
    timer = undefined;
    column.classList.toggle(OUT, out);
  };
  /** Head for `out` after `delay`, unless already there or already heading there. */
  const toward = (out: boolean, delay: number): void => {
    if (pending === out) return;
    clearTimeout(timer);
    timer = undefined;
    pending = undefined;
    if (column.classList.contains(OUT) === out) return;
    pending = out;
    timer = setTimeout(() => set(out), delay);
  };

  const moved = (event: PointerEvent): void => {
    const fromEdge = side === "left" ? event.clientX : window.innerWidth - event.clientX;
    const atEdge = fromEdge <= OPEN_REACH;
    if (column.classList.contains(OUT)) {
      // Everywhere that opens it also keeps it out, so it cannot open and close in turn.
      const { reach, top, bottom } = measure(column);
      const near =
        atEdge ||
        (event.target instanceof Node && column.contains(event.target)) ||
        (fromEdge <= reach + STAY_MARGIN && event.clientY >= top - STAY_MARGIN && event.clientY <= bottom + STAY_MARGIN);
      toward(near, CLOSE_DELAY);
    } else {
      toward(atEdge, OPEN_DELAY);
    }
  };
  /** The pointer left the window: nothing is pointed at. */
  const left = (event: PointerEvent): void => {
    if (event.relatedTarget === null) toward(false, CLOSE_DELAY);
  };

  document.addEventListener("pointermove", moved);
  document.addEventListener("pointerout", left);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("pointermove", moved);
    document.removeEventListener("pointerout", left);
  };
}
