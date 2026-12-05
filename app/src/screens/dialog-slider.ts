/**
 * A dialog's slider (2026-12-05; first for Settings ▸ Background contrast): a
 * native `<input type="range">`, drawn with the switch's colours, and the
 * value beside it as a percentage.
 *
 * **Left and Right move it** a step, Home and End to either end, and it says
 * so with `preventDefault`, so `dialogKeys` leaves them alone; Up and Down
 * still move between the dialog's rows, as they do from every other control.
 * The pointer drags it as any slider. While it moves, `onInput` is told each
 * value, for a live preview; `onChange` once it comes to rest — the pointer
 * let go, or a key — for keeping. Nothing is said: no toast, no note.
 */
import { element } from "./element.ts";

export interface DialogSliderSpec {
  /** The slider's id, for its `<label>`. */
  readonly id: string;
  readonly least: number;
  readonly most: number;
  readonly step: number;
  /** Each value as it moves. */
  readonly onInput: (value: number) => void;
  /** The value it came to rest at. */
  readonly onChange: (value: number) => void;
}

export interface DialogSlider {
  /** The slider and its value, side by side. */
  readonly element: HTMLElement;
  readonly control: HTMLInputElement;
  readonly value: () => number;
  /** Show this value, without counting as the writer's choice. */
  readonly set: (value: number) => void;
}

export function dialogSlider({ id, least, most, step, onInput, onChange }: DialogSliderSpec): DialogSlider {
  const control = element("input", { id, type: "range", className: "dialog-slider" });
  control.min = String(least);
  control.max = String(most);
  control.step = String(step);
  const said = element("span", { className: "dialog-slider__value", ariaHidden: "true" });
  const value = (): number => Number(control.value);
  // The value's words are changed in place, never the node (STANDARDS: redraw a control in place).
  const show = (): void => {
    const text = `${value()}%`;
    if (said.firstChild === null) said.append(text);
    else if (said.firstChild.nodeValue !== text) said.firstChild.nodeValue = text;
    control.setAttribute("aria-valuetext", text);
  };
  const set = (next: number): void => {
    control.value = String(next);
    show();
  };

  control.addEventListener("input", () => {
    show();
    onInput(value());
  });
  control.addEventListener("change", () => onChange(value()));
  control.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const to =
      event.key === "ArrowLeft" ? value() - step
      : event.key === "ArrowRight" ? value() + step
      : event.key === "Home" ? least
      : event.key === "End" ? most
      : undefined;
    if (to === undefined) return;
    event.preventDefault();
    const next = Math.min(most, Math.max(least, to));
    if (next === value()) return;
    set(next);
    onInput(next);
    onChange(next);
  });

  set(least);
  return { element: element("span", { className: "dialog-slider__box" }, [control, said]), control, value, set };
}
