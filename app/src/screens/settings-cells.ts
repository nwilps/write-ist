/**
 * The cells Settings' lists are drawn with (Settings ▸ Dictionary, Hotkeys),
 * which the Editor's Character and Location List dialogs are drawn with too:
 * a pill the width of the section for each row, its small buttons, the quiet
 * line an empty list shows, and Enter in a field being typed in.
 *
 * Shared pieces, so the toolbox's public module offers them to every
 * workspace (ADR-0046, PR 2, step 2).
 */
import { dialogAction } from "./dialog-action.ts";
import { element } from "./element.ts";
import { composing } from "./shortcuts.ts";

/** A quiet line where a list has nothing in it. */
export const emptyLine = (text: string): HTMLElement => element("p", { className: "settings__empty", textContent: text });

/** A row's small button, lit as every dialog button is, without the `>`. */
export const rowAction = (label: string): HTMLButtonElement => {
  const button = dialogAction(label, undefined, "button", { cursor: false });
  button.classList.add("settings__row-action");
  return button;
};

/** Whether a field is being typed in, as `dialogKeys` marks it. */
export const beingEdited = (node: EventTarget | null): boolean =>
  node instanceof HTMLElement && node.classList.contains("dialog-keys__editing");

/** Enter in a field being typed in: done with it. */
export function onEnterWhileEditing(input: HTMLInputElement, act: () => void): void {
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || composing(event) || event.altKey || event.ctrlKey || event.metaKey || !beingEdited(input)) return;
    event.preventDefault();
    act();
  });
}

/** One cell of a list: a pill the width of the section (`.settings__cell`). */
export const cell = (children: readonly Node[], className = ""): HTMLLIElement =>
  element("li", { className: `settings__cell ${className}`.trim() }, children);
