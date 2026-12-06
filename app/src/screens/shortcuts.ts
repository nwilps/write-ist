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
  /**
   * The key's place on the keyboard (`KeyF`, `Digit1`), read only on a Mac
   * with Option held, where `key` is the character Option types (`ƒ`, `¡`).
   */
  readonly code?: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /** Read by a chord that names Shift, and by a command that leaves its key with Shift to someone else (`Command.notWithShift`). */
  readonly shiftKey?: boolean;
}

/**
 * **Which keyboard the chords are for** (2026-12-06): a Mac's, or every
 * other's.
 *
 * On a Mac, `mod` is ⌘ alone and Control is a modifier of its own: Control and
 * a letter is the system's text editing everywhere (Control+K deletes to the
 * end of the line, Control+E goes to its end), so a chord that took Ctrl as
 * well as ⌘ took those from the writer. Option and a letter or digit types a
 * character (`ƒ`, `¡`, Option+E then E is `é`), so a chord with Option is read
 * by the key's place, never by what it typed. A chord may name the chord a
 * Mac uses instead (`Chord.mac`), where its own would take one of the Mac's
 * keys: ⌘M minimizes, ⌘, opens Settings, Option+Left moves a word. Hints are
 * drawn the Mac's way: `⌘S`, `⌥⌘↩`, `⌃⇥`.
 *
 * Set once, as the application starts (`main.ts`), from the platform the
 * webview reports. The tests run as every other keyboard unless one says.
 */
export type Keyboard = "mac" | "other";

let keyboard: Keyboard = "other";

/** Answer to this keyboard from now on. */
export function useKeyboard(kind: Keyboard): void {
  keyboard = kind;
}

/** The keyboard a platform has (`navigator.platform`), as ProseMirror reads it: `MacIntel` is a Mac's. */
export const keyboardOf = (platform: string): Keyboard => (/Mac|iP(hone|[oa]d)/.test(platform) ? "mac" : "other");

/** Whether the chords are a Mac's now. */
export const onMac = (): boolean => keyboard === "mac";

/** The chord this keyboard answers to: its Mac chord on a Mac, where it names one, else itself. */
export function forThisKeyboard(chord: Chord): Chord {
  return keyboard === "mac" && chord.mac !== undefined ? chord.mac : chord;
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
  /** Ctrl, or ⌘ on a Mac. */
  readonly mod?: true;
  /** Alt, or Option on a Mac. */
  readonly alt?: true;
  /**
   * The Control key on a Mac, where it is not `mod` (`Keyboard`). Every other
   * keyboard has one Ctrl, and reads this as `mod`.
   */
  readonly ctrl?: true;
  /**
   * Shift: `true`, held; `false`, not held; unnamed, either, so a capital still
   * finds its command.
   */
  readonly shift?: boolean;
  /** The chord a Mac answers to instead, where this one would take a key the Mac keeps for itself (`Keyboard`). */
  readonly mac?: Chord;
}

/** Whether Ctrl and Alt may be held together with this key: a named key, never a character. */
export const ctrlAltAllowed = (key: string): boolean => [...key].length > 1;

/** What a key at this place is called with nothing held (`KeyF` is `f`, `Digit1` is `1`), or nothing for any other place. */
function plainKeyAt(code: string | undefined): string | undefined {
  if (code === undefined) return undefined;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter !== null) return letter[1]!.toLowerCase();
  const digit = /^Digit([0-9])$/.exec(code);
  return digit === null ? undefined : digit[1];
}

/**
 * Whether a key press is exactly this chord, on this keyboard: the key (or
 * another name it arrives under), in either case, with the modifiers the
 * chord names and no others. Shift counts only where the chord names it, so
 * a capital still finds its command.
 *
 * Every other keyboard: Ctrl or Cmd together with Alt matches only a chord
 * that names both (Ctrl+Alt+Enter); for any other it is the window manager's,
 * or AltGr typing, and matches nothing. A Mac: ⌘, Control and Option each
 * exactly as the chord names them, and with Option held a letter or digit is
 * read by its place (`KeyPress.code`).
 */
export function chordMatches(given: Chord, press: KeyPress): boolean {
  const chord = forThisKeyboard(given);
  if (keyboard === "mac") {
    if ((chord.mod === true) !== press.metaKey || (chord.ctrl === true) !== press.ctrlKey || (chord.alt === true) !== press.altKey) return false;
  } else {
    const mod = chord.mod === true || chord.ctrl === true;
    if (mod && chord.alt === true) {
      if (!press.altKey || (!press.ctrlKey && !press.metaKey)) return false;
    } else if (mod) {
      if (press.altKey || (!press.ctrlKey && !press.metaKey)) return false;
    } else if (chord.alt === true) {
      if (!press.altKey || press.ctrlKey || press.metaKey) return false;
    } else if (press.altKey || press.ctrlKey || press.metaKey) {
      return false;
    }
  }
  if (chord.shift !== undefined && chord.shift !== (press.shiftKey === true)) return false;
  const names = [chord.key, ...(chord.alsoKeys ?? [])].map((key) => key.toLowerCase());
  if (names.includes(press.key.toLowerCase())) return true;
  const placed = keyboard === "mac" && press.altKey ? plainKeyAt(press.code) : undefined;
  return placed !== undefined && names.includes(placed);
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

/** Keys a Mac names by the symbol printed on its keys and in its menus. */
const MAC_KEY_NAMES: Readonly<Record<string, string>> = {
  Escape: "Esc",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Enter: "↩",
  Tab: "⇥",
  Backspace: "⌫",
  Delete: "⌦",
  " ": "Space",
};

/** A key's own name, on this keyboard, with nothing held: `S`, `Enter` (`↩` on a Mac), `Esc`. */
export function keyName(key: string): string {
  return (keyboard === "mac" ? MAC_KEY_NAMES : KEY_NAMES)[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

/**
 * A chord's name, as a key chip shows it on this keyboard: `Ctrl + S`,
 * `Alt + Enter`, `Esc`; on a Mac, as its menus do, `⌘S`, `⌥↩`, `⇧⌘M`, the
 * modifiers in the Mac's order (Control, Option, Shift, ⌘).
 */
export function chordName(given: Chord): string {
  const chord = forThisKeyboard(given);
  const key = keyName(chord.key);
  if (keyboard === "mac") {
    return `${chord.ctrl === true ? "⌃" : ""}${chord.alt === true ? "⌥" : ""}${chord.shift === true ? "⇧" : ""}${chord.mod === true ? "⌘" : ""}${key}`;
  }
  const mod = chord.mod === true || chord.ctrl === true;
  return `${mod ? "Ctrl + " : ""}${chord.alt === true ? "Alt + " : ""}${chord.shift === true ? "Shift + " : ""}${key}`;
}

/** A chord as the desk shows it: `[Ctrl + S]`, `[Alt + Enter]`, `[Esc]`, `[Alt + Left]`; on a Mac `[⌘S]`. */
export function chordHint(chord: Chord): string {
  return `[${chordName(chord)}]`;
}

/**
 * Whether two chords would answer one key press on this keyboard: the same
 * modifiers, Shift where both name it, and a name in common (`alsoKeys`
 * included, either case).
 */
export function chordsOverlap(first: Chord, second: Chord): boolean {
  const one = forThisKeyboard(first);
  const other = forThisKeyboard(second);
  const modOf = (chord: Chord): boolean => chord.mod === true || (keyboard !== "mac" && chord.ctrl === true);
  if (modOf(one) !== modOf(other) || (one.alt === true) !== (other.alt === true)) return false;
  if (keyboard === "mac" && (one.ctrl === true) !== (other.ctrl === true)) return false;
  if (one.shift !== undefined && other.shift !== undefined && one.shift !== other.shift) return false;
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
 * `chordMatches` never counts it unless a chord names it; a single character
 * is kept in lower case.
 *
 * On a Mac, ⌘ is `mod` and Control is `ctrl` (`Keyboard`), and with Option
 * held a letter or digit is recorded by its place, so Option+F is `F`, not the
 * `ƒ` it types. ⌘ or Control with Option and a character is refused there too:
 * the binding is kept in `settings.json`, which may be read on another
 * keyboard, where Ctrl+Alt and a character is AltGr typing it.
 */
export function chordOf(press: KeyPress): Chord | undefined {
  if (MODIFIERS.has(press.key) || press.key === "" || press.key === "Unidentified") return undefined;
  const mac = keyboard === "mac";
  const key = (mac && press.altKey ? plainKeyAt(press.code) : undefined) ?? press.key;
  if (key === "Dead") return undefined;
  const mod = mac ? press.metaKey : press.ctrlKey || press.metaKey;
  const ctrl = mac && press.ctrlKey;
  if (!mod && !ctrl && !press.altKey) return undefined;
  if ((mod || ctrl) && press.altKey && !ctrlAltAllowed(key)) return undefined;
  return {
    key: key.length === 1 ? key.toLowerCase() : key,
    ...(mod ? { mod: true as const } : {}),
    ...(press.altKey ? { alt: true as const } : {}),
    ...(ctrl ? { ctrl: true as const } : {}),
  };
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
 * The chord that opens the menu with this letter: Alt and the letter, as the
 * desk shows it (`[Alt + F]`); on a Mac Control, Option and the letter
 * (`[⌃⌥F]`), since Option and a letter is the writer typing (`Keyboard`).
 */
export const menuChord = (letter: string): Chord => ({ key: letter, alt: true, mac: { key: letter, ctrl: true, alt: true } });

/** Whether a key press opens the menu with this letter (`menuChord`). */
export function asksForMenu(press: KeyPress, letter: string): boolean {
  return chordMatches(menuChord(letter), press);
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
