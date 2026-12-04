/**
 * **Ctrl+A, never the whole window** (Noah, pre-MVP polish, 2026-12-03).
 *
 * Select All is one of the application's fixed keys (`TEXT_EDITING_KEYS`):
 * the webview's own, never the writer's to rebind. Where the keys are in
 * something that takes text — the paper, a note, a field, a box, anything
 * editable — it is left to the webview, as it always was. Anywhere else, the
 * webview would select the whole window: the bar, the pills, the menus' words.
 * Instead:
 *
 * - **A workspace with words of its own selects them** (`MountedWorkspace.selectAll`):
 *   the Editor the manuscript on the paper, a locked draft's included (a
 *   selection writes nothing); Notes the open note.
 * - **Anywhere else it does nothing**, quietly: a workspace with nothing to
 *   select (Plan), Home, and a dialog whose keys are not in a field.
 *
 * Never a key Settings is recording, never while a word is being composed
 * (an IME), and a held Ctrl+A selects once. Heard once, here, for the whole
 * window, on the way down, before anything else hears it.
 */
import { chordMatches, isCapturedKey } from "../screens/shortcuts.ts";
import { TEXT_EDITING_KEYS } from "./hotkeys.ts";

const SELECT_ALL = TEXT_EDITING_KEYS.find((key) => key.id === "select-all")!.chord;

/** The `<input>` types that take no typed text: their Ctrl+A would be the window's. */
const NOT_TEXT = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

/** What selects the words of whatever is on screen, the latest given first. */
const selecting: (() => void)[] = [];

/**
 * From now on, Ctrl+A off a field asks `act` to select the words on screen,
 * until the call this answers is made. The shell gives one for the
 * workspace on screen; with none given, Ctrl+A does nothing there.
 */
export function selectAllWith(act: () => void): () => void {
  selecting.push(act);
  return () => {
    const at = selecting.lastIndexOf(act);
    if (at !== -1) selecting.splice(at, 1);
  };
}

/** Whether the keys are in something that takes text, whose own Ctrl+A is the webview's. */
export function takesText(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.has(target.type);
  if (target instanceof HTMLElement && target.isContentEditable === true) return true;
  // jsdom has no `isContentEditable`: the attribute, as the webview reads it.
  const editable = target.closest("[contenteditable]");
  return editable !== null && editable.getAttribute("contenteditable") !== "false";
}

/**
 * Answer Ctrl+A for the window, if it is Ctrl+A and nothing that takes text
 * has the keys: the window's own select-all is refused, and the screen's
 * words are selected, or nothing is. Answers whether the press was used.
 */
export function answerSelectAll(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || !chordMatches(SELECT_ALL, event)) return false;
  // A word being composed, and a key Settings is recording, are not commands.
  if (event.isComposing || event.keyCode === 229 || isCapturedKey(event)) return false;
  if (takesText(event.target)) return false;
  event.preventDefault();
  // Under a dialog nothing is selected: the dialog has the writer's attention.
  if (event.repeat || document.querySelector("dialog[open]") !== null) return true;
  selecting.at(-1)?.();
  return true;
}

const hearing = new WeakSet<Window>();

/** Hear Ctrl+A for this window, once however often it is asked: at launch, and by every shell put up. */
export function hearSelectAll(into: Window = window): void {
  if (hearing.has(into)) return;
  hearing.add(into);
  into.addEventListener("keydown", answerSelectAll, true);
}
