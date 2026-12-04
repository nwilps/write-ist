/**
 * The project's name pill, at the left of the desk's foot (the desk design,
 * §2.3), **capped** (pre-MVP polish, 2026-12-03, Noah: "Pill can't grow
 * beyond, extra text fades away at edge").
 *
 * It is never wider than `--count-project-pill-chars` characters (one
 * constant, in `tokens.css`; about 18), so a long name never grows it or
 * pushes the pills beside it. A name that does not fit fades out at the
 * pill's right edge; while the pointer or the keys are on the pill it slides
 * slowly to its end, rests, and comes back to the start, round again until
 * they leave — and not at all for a writer who asked for less motion. It
 * never moves on its own while the writer is writing: that is the quiet
 * choice (Noah's list asked for a periodic scroll; see the PR).
 *
 * The whole name is always the button's accessible name. There is no system
 * tooltip: the pills carry none (`bottom-pills.test.ts`).
 */
import { element } from "../screens/element.ts";

export interface NamePill {
  readonly element: HTMLButtonElement;
  /** Say this name now: a rename. */
  readonly rename: (name: string) => void;
  /** Stop listening to the window. */
  readonly dispose: () => void;
}

/** A length token's value in pixels, or 0 where there is no stylesheet. */
function tokenPixels(from: HTMLElement, name: string): number {
  const value = Number.parseFloat(getComputedStyle(from).getPropertyValue(name));
  return Number.isFinite(value) ? value : 0;
}

const lessMotion = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function namePill(name: string): NamePill {
  const text = element("span", { className: "pill__name-text" });
  const room = element("span", { className: "pill__name" }, [text]);
  const pill = element("button", { className: "pill pill--project", type: "button" }, [room]);

  /**
   * How far past its room the name runs, in pixels; 0 when it fits. The two
   * widths are whole pixels, each rounded its own way, so a name that just
   * fits can measure a pixel over (seen at 1.16x text): a pixel is not an
   * overflow.
   */
  const overflow = (): number => {
    const past = text.scrollWidth - room.clientWidth;
    return past > 1 ? past : 0;
  };

  /** Whether the end fades: measured again whenever the name or the room may have changed. */
  const measure = (): number => {
    const past = overflow();
    if (past > 0) pill.dataset["overflowing"] = "true";
    else delete pill.dataset["overflowing"];
    return past;
  };

  let held = 0;
  const start = (): void => {
    held++;
    const past = measure();
    if (past === 0 || lessMotion()) return;
    // Far enough that the last letter comes clear of the fade.
    pill.style.setProperty("--project-pill-shift", `-${past + tokenPixels(pill, "--size-project-pill-fade")}px`);
    pill.dataset["scrolling"] = "true";
  };
  const stop = (): void => {
    held = Math.max(0, held - 1);
    if (held > 0) return;
    // The shift stays set; without `scrolling` nothing reads it.
    delete pill.dataset["scrolling"];
  };
  pill.addEventListener("mouseenter", start);
  pill.addEventListener("mouseleave", stop);
  pill.addEventListener("focus", start);
  pill.addEventListener("blur", stop);

  const rename = (now: string): void => {
    text.textContent = now;
    pill.setAttribute("aria-label", now);
    measure();
  };
  rename(name);

  const remeasure = (): void => void measure();
  window.addEventListener("resize", remeasure);
  // The fonts arriving change the name's width.
  void document.fonts?.ready.then(remeasure);
  // Once it is in the window.
  requestAnimationFrame(remeasure);

  return { element: pill, rename, dispose: () => window.removeEventListener("resize", remeasure) };
}
