/**
 * A gesture, its letter, and what counts as asking for it.
 *
 * Every screen is a short menu of things the writer can do, each drawn as a
 * button with its letter shown beside it — v1's shape. One list per screen
 * holds all three facts about a gesture (its label, its letter, what it does),
 * so the letter on the page and the letter the window answers to cannot drift
 * apart.
 *
 * `#37`'s seam 4 leaves the window to the writer, so nothing here touches the
 * DOM: `test/app/shortcuts.test.ts` reaches the decision directly.
 */

/** One thing the writer can do on a screen. */
export interface Gesture {
  /** What the button says, without its letter. */
  readonly label: string;
  /** The letter shown beside it, lowercase. */
  readonly key: string;
  readonly act: () => void;
  /**
   * Drawn, and doing nothing — an import already running, say. Disabling the
   * button without disabling its letter would make the two disagree.
   */
  readonly unavailable?: boolean;
}

/**
 * **Whether a key press belongs to a word an input method is still writing**
 * (Chinese, Japanese and Korean; accents on some keyboards), and so is no
 * command: Enter there picks the word, Escape drops it. Safari, and WebKit on
 * a Mac, end the composition *before* the Enter that confirms it, and mark
 * that Enter only by `keyCode` 229, so `isComposing` alone took it for the
 * writer's Enter: a title confirmed into a description, a dialog submitted on
 * the word (2026-12-06). Every text field's own Enter and Escape ask this.
 */
export const composing = (event: Pick<KeyboardEvent, "isComposing" | "keyCode">): boolean => event.isComposing || event.keyCode === 229;

/** A key press, as much of one as any decision here needs. */
export interface KeyPress {
  readonly key: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /** Read only by a command that leaves its key with Shift to someone else (`Command.notWithShift`). */
  readonly shiftKey?: boolean;
}

/** How leaving a screen is asked for, everywhere. */
export const LEAVE = "escape";

/**
 * What the writer asked for, or nothing.
 *
 * A letter only counts with no modifier held: with Ctrl, Meta or Alt down the
 * writer is talking to the browser or the window manager. v1 asked only
 * whether the key was one character long, so `Ctrl+O` arrived as `o`.
 *
 * Enter, Tab and the space bar belong to whatever button has focus, and are
 * never a shortcut — real buttons already do the right thing with them, which
 * is also what keeps a screen reader working.
 */
export function shortcutOf(press: KeyPress): string | undefined {
  if (press.ctrlKey || press.metaKey || press.altKey) return undefined;
  if (press.key === "Escape") return LEAVE;
  if (press.key.length !== 1) return undefined;
  if (press.key === " ") return undefined;
  return press.key.toLowerCase();
}

/**
 * A key that does something while a modifier is held, as data.
 *
 * `mod` is Ctrl, or Cmd on a Mac. A chord is never a bare letter: a bare
 * letter is the writer typing, which is why `shortcutOf` cannot answer for
 * one. The one exception is Escape, which is how a screen is left.
 *
 * **Ctrl and Alt together only with a named key** (Enter, an arrow, F5…),
 * never with a character: on many keyboards Ctrl+Alt and a letter is AltGr
 * typing a character (`@`, `€`), which is the writer writing, not asking.
 * `ctrlAltAllowed` is the one place that says so.
 */
export interface Chord {
  /** The key, as `KeyboardEvent.key` names it: `s`, `;`, `Enter`, `Escape`. */
  readonly key: string;
  /**
   * Other names the same key arrives under, which the hint does not show. `=`
   * with Shift held is `+` on a US keyboard, and the number pad's plus is `+`
   * (`Add` in older webviews): one key to the writer, three to the window.
   */
  readonly alsoKeys?: readonly string[];
  /** Ctrl or Cmd. */
  readonly mod?: true;
  readonly alt?: true;
}

/** Whether Ctrl and Alt may be held together with this key: a named key, never a character. */
export const ctrlAltAllowed = (key: string): boolean => [...key].length > 1;

/**
 * Whether a key press is exactly this chord: the key (or another name it
 * arrives under), in either case, with the
 * modifiers the chord names and no others. Shift is never counted, so a
 * capital still finds its command. Ctrl or Cmd together with Alt matches only
 * a chord that names both (Ctrl+Alt+Enter); for any other it is the window
 * manager's, or AltGr typing, and matches nothing.
 */
export function chordMatches(chord: Chord, press: KeyPress): boolean {
  if (chord.mod === true && chord.alt === true) {
    if (!press.altKey || (!press.ctrlKey && !press.metaKey)) return false;
  } else if (chord.mod === true) {
    if (press.altKey || (!press.ctrlKey && !press.metaKey)) return false;
  } else if (chord.alt === true) {
    if (!press.altKey || press.ctrlKey || press.metaKey) return false;
  } else if (press.altKey || press.ctrlKey || press.metaKey) {
    return false;
  }
  const pressed = press.key.toLowerCase();
  return [chord.key, ...(chord.alsoKeys ?? [])].some((key) => key.toLowerCase() === pressed);
}

/** Keys the hint names more shortly than `KeyboardEvent.key` does. */
const KEY_NAMES: Readonly<Record<string, string>> = {
  Escape: "Esc",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  " ": "Space",
};

/** A chord's name, as a key chip shows it: `Ctrl + S`, `Alt + Enter`, `Esc`. */
export function chordName(chord: Chord): string {
  const key = KEY_NAMES[chord.key] ?? (chord.key.length === 1 ? chord.key.toUpperCase() : chord.key);
  const modifier = `${chord.mod === true ? "Ctrl + " : ""}${chord.alt === true ? "Alt + " : ""}`;
  return `${modifier}${key}`;
}

/** A chord as the desk shows it: `[Ctrl + S]`, `[Alt + Enter]`, `[Esc]`, `[Alt + Left]`. */
export function chordHint(chord: Chord): string {
  return `[${chordName(chord)}]`;
}

/**
 * Whether two chords would answer one key press: the same modifier, and a
 * name in common (`alsoKeys` included, either case).
 */
export function chordsOverlap(one: Chord, other: Chord): boolean {
  if ((one.mod === true) !== (other.mod === true) || (one.alt === true) !== (other.alt === true)) return false;
  const names = new Set([one.key, ...(one.alsoKeys ?? [])].map((key) => key.toLowerCase()));
  return [other.key, ...(other.alsoKeys ?? [])].some((key) => names.has(key.toLowerCase()));
}

/** Keys that are only a modifier, which a chord is never made of on their own. */
const MODIFIERS = new Set(["Control", "Alt", "Shift", "Meta", "AltGraph", "OS", "Super", "Hyper", "CapsLock", "Fn"]);

/**
 * The chord a key press makes, as Settings records one, or `undefined` when
 * it makes none: a modifier alone, a bare key (the writer typing), or Ctrl and
 * Alt together with a character (AltGr typing it; `ctrlAltAllowed`). Ctrl and
 * Alt with a named key is a chord (Ctrl+Alt+Enter). Shift is never counted, as
 * `chordMatches` never counts it; a single character is kept in lower case.
 */
export function chordOf(press: KeyPress): Chord | undefined {
  if (MODIFIERS.has(press.key) || press.key === "" || press.key === "Unidentified" || press.key === "Dead") return undefined;
  const mod = press.ctrlKey || press.metaKey;
  if (!mod && !press.altKey) return undefined;
  if (mod && press.altKey && !ctrlAltAllowed(press.key)) return undefined;
  const key = press.key.length === 1 ? press.key.toLowerCase() : press.key;
  return { key, ...(mod ? { mod: true as const } : {}), ...(press.altKey ? { alt: true as const } : {}) };
}

/**
 * Marks an element that is listening for a new key (Settings ▸ Keyboard
 * Shortcuts, while a key is being recorded). Whoever answers keys from the
 * whole window leaves such a press alone, so the key is recorded and not run.
 */
export const CAPTURES_KEYS = "data-captures-keys";

/** Whether a key press is being recorded, not asked for (`CAPTURES_KEYS`). */
export function isCapturedKey(event: Event): boolean {
  return event.target instanceof Element && event.target.closest(`[${CAPTURES_KEYS}]`) !== null;
}

/**
 * Whether a key press opens a menu: Alt and the menu's letter, as the desk
 * shows it (`[Alt + F]`). Ctrl and Meta are somebody else's.
 */
export function asksForMenu(press: KeyPress, letter: string): boolean {
  return chordMatches({ key: letter, alt: true }, press);
}

/**
 * Whether a key press asks for the right-click menu at the caret (ADR-0034):
 * the Menu key or Shift+F10, as a native menu opens on — the same in every
 * workspace — or one of `chords`, the workspace's own Right-Click Menu key as
 * the writer has it now (`DeclaredHotkeys.chordsOf`). One helper, so every
 * workspace that opens a menu at the caret opens it on the same keys (the
 * toolbox survey, 1b).
 */
export function asksForRightClickMenu(press: KeyPress & { readonly shiftKey: boolean }, chords: readonly Chord[] = []): boolean {
  if (press.key === "ContextMenu" || (press.key === "F10" && press.shiftKey)) return true;
  return chords.some((chord) => chordMatches(chord, press));
}

/** The gesture a key press chooses, if it chooses one. */
export function chosenBy(gestures: readonly Gesture[], press: KeyPress): Gesture | undefined {
  const shortcut = shortcutOf(press);
  if (shortcut === undefined) return undefined;
  return gestures.find((gesture) => gesture.key === shortcut && gesture.unavailable !== true);
}

/**
 * Where the highlight goes when an arrow key is pressed, or `undefined` for any
 * other key. Up and Down step to the next gesture that is available and wrap at
 * the ends; with nothing available the highlight stays where it is. Held
 * modifiers mean the writer is talking to the window, not the menu.
 */
export function stepped(
  gestures: readonly Gesture[],
  from: number,
  press: KeyPress,
): number | undefined {
  if (press.ctrlKey || press.metaKey || press.altKey) return undefined;
  const direction = press.key === "ArrowDown" ? 1 : press.key === "ArrowUp" ? -1 : 0;
  if (direction === 0) return undefined;
  const count = gestures.length;
  for (let step = 1; step <= count; step += 1) {
    const index = (((from + direction * step) % count) + count) % count;
    if (gestures[index]?.unavailable !== true) return index;
  }
  return from;
}

/**
 * What the window does with a key press: nothing while a modal dialog is up
 * (it is the writer's whole attention), else the screen's arrow keys and Enter,
 * else the letter beside a gesture. True when the press was used, and the
 * window should keep it from the browser.
 */
export function answerKey(
  press: KeyPress,
  screen: {
    readonly dialogOpen: boolean;
    readonly gestures: readonly Gesture[];
    readonly navigate?: ((press: KeyPress) => boolean) | undefined;
  },
): boolean {
  if (screen.dialogOpen) return false;
  if (screen.navigate?.(press) === true) return true;
  const gesture = chosenBy(screen.gestures, press);
  if (gesture === undefined) return false;
  gesture.act();
  return true;
}
