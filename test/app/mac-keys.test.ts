/**
 * **A Mac's keyboard** (`Keyboard` in `app/src/screens/shortcuts.ts`,
 * 2026-12-06): ⌘ is the command key and nothing else is; Control is a
 * modifier of its own, whose letters are the system's text editing; Option
 * and a letter types a character. So on a Mac Write-ist's keys are ⌘'s, the
 * keys a Mac keeps for itself are left to it, and every hint is drawn the way
 * a Mac's menus draw one.
 *
 * Each claim was first seen on a Mac (macOS 27.2.1, M2): Option+Right in a
 * sentence switched to Notes, ⌘M added a comment instead of minimizing,
 * Control+⌘F opened Search instead of full screen, and Option+F typed `ƒ` into
 * the script instead of opening the File menu.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  asksForMenu,
  chordHint,
  chordMatches,
  chordName,
  chordOf,
  chordsOverlap,
  keyboardOf,
  keyName,
  menuChord,
  useKeyboard,
} from "../../app/src/screens/shortcuts.ts";
import {
  FIVE_LINES_DOWN,
  FIVE_LINES_UP,
  FULL_SCREEN_KEY,
  GLOBAL_KEYS,
  HOTKEYS_KEY,
  pageAnswersFullScreen,
  undoOrRedo,
} from "../../app/src/shell/hotkeys.ts";
import { NEXT_WORKSPACE, PREVIOUS_WORKSPACE, workspaceAsked, workspaceChord } from "../../app/src/shell/workspace-keys.ts";
import { commandById, commandForKey, hintOf } from "../../app/src/workspaces/editor/commands.ts";
import { keyBindingOf, sameBinding } from "../../src/settings/settings.ts";

type Held = Partial<Record<"alt" | "ctrl" | "meta" | "shift", true>>;

/** A key press as WebKit on a Mac reports it: `key` is what the key typed, `code` where it is. */
function press(key: string, held: Held = {}, code?: string) {
  return {
    key,
    ...(code === undefined ? {} : { code }),
    altKey: held.alt === true,
    ctrlKey: held.ctrl === true,
    metaKey: held.meta === true,
    shiftKey: held.shift === true,
  };
}

const TABS = [{ key: "1" }, { key: "2" }, { key: "3" }];

describe("which keyboard a platform has", () => {
  it("is a Mac's for what WebKit on a Mac reports, Apple Silicon included, and every other's otherwise", () => {
    expect(keyboardOf("MacIntel")).toBe("mac");
    expect(keyboardOf("Linux x86_64")).toBe("other");
    expect(keyboardOf("Win32")).toBe("other");
    expect(keyboardOf("")).toBe("other");
  });
});

describe("on a Mac", () => {
  beforeEach(() => useKeyboard("mac"));
  afterEach(() => useKeyboard("other"));

  describe("⌘ is the command key, and Control is not", () => {
    it("answers ⌘ and the key, and not Control and the key, nor both", () => {
      const save = { key: "s", mod: true } as const;
      expect(chordMatches(save, press("s", { meta: true }))).toBe(true);
      expect(chordMatches(save, press("s", { ctrl: true }))).toBe(false);
      expect(chordMatches(save, press("s", { ctrl: true, meta: true }))).toBe(false);
    });

    it("leaves Control+K to the Mac, which deletes to the end of the line with it, and opens Hotkeys on ⌘K", () => {
      expect(GLOBAL_KEYS.matches(HOTKEYS_KEY, press("k", { ctrl: true }))).toBe(false);
      expect(GLOBAL_KEYS.matches(HOTKEYS_KEY, press("k", { meta: true }))).toBe(true);
    });

    it("leaves Control+⌘F to the Mac, which goes full screen with it, and searches on ⌘F", () => {
      expect(commandForKey(press("f", { ctrl: true, meta: true }), "window")?.id).toBeUndefined();
      expect(commandForKey(press("f", { ctrl: true }), "window")?.id).toBeUndefined();
      expect(commandForKey(press("f", { meta: true }), "window")?.id).toBe("search");
    });

    it("sets an element type with ⌘ and its number, as on every Mac screenwriting app, and not with Control", () => {
      expect(commandForKey(press("1", { meta: true }), "editor")?.label).toBe("Scene Heading");
      expect(commandForKey(press("1", { ctrl: true }), "editor")).toBeUndefined();
    });
  });

  describe("the keys a Mac keeps for itself are left to it", () => {
    it("⌘M minimizes the window: Add Comment is ⇧⌘M", () => {
      expect(commandForKey(press("m", { meta: true }), "window")).toBeUndefined();
      expect(commandForKey(press("M", { meta: true, shift: true }), "window")?.id).toBe("add-comment");
      expect(hintOf(commandById("add-comment")!)).toBe("[⇧⌘M]");
    });

    it("Full Screen is ⌃⌘F, as every Mac's View menu has it, and the page leaves it to that menu; F11 shows the desktop", () => {
      expect(chordHint(FULL_SCREEN_KEY)).toBe("[⌃⌘F]");
      expect(chordMatches(FULL_SCREEN_KEY, press("f", { ctrl: true, meta: true }))).toBe(true);
      expect(pageAnswersFullScreen(press("f", { ctrl: true, meta: true }))).toBe(false);
      expect(pageAnswersFullScreen(press("F11"))).toBe(false);
    });

    it("Search is Find, ⌘F, first and in its hint, as in every Mac app; ⌥↩ still searches", () => {
      expect(hintOf(commandById("search")!)).toBe("[⌘F]");
      expect(commandForKey(press("f", { meta: true }), "window")?.id).toBe("search");
      expect(commandForKey(press("Enter", { alt: true }), "window")?.id).toBe("search");
    });

    it("⌘, opens Settings: Previous and Next Scene are ⇧⌘, and ⇧⌘., however the webview names the shifted key", () => {
      expect(commandForKey(press(",", { meta: true }), "editor")).toBeUndefined();
      expect(commandForKey(press(".", { meta: true }), "editor")).toBeUndefined();
      expect(commandForKey(press(",", { meta: true, shift: true }), "editor")?.id).toBe("previous-scene");
      expect(commandForKey(press("<", { meta: true, shift: true }), "editor")?.id).toBe("previous-scene");
      expect(commandForKey(press(">", { meta: true, shift: true }), "editor")?.id).toBe("next-scene");
      expect(hintOf(commandById("previous-scene")!)).toBe("[⇧⌘,]");
    });

    it("⌘Up and ⌘Down go to the start and end of the text: five lines is ⌥⌘Up and ⌥⌘Down", () => {
      expect(chordMatches(FIVE_LINES_UP.chord, press("ArrowUp", { meta: true }))).toBe(false);
      expect(chordMatches(FIVE_LINES_DOWN.chord, press("ArrowDown", { meta: true }))).toBe(false);
      expect(chordMatches(FIVE_LINES_UP.chord, press("ArrowUp", { meta: true, alt: true }))).toBe(true);
      expect(chordMatches(FIVE_LINES_DOWN.chord, press("ArrowDown", { meta: true, alt: true }))).toBe(true);
      expect(chordName(FIVE_LINES_UP.chord)).toBe("⌥⌘↑");
    });

    it("Option+Left and Option+Right move the caret a word, with or without Shift: no tab is asked for", () => {
      expect(workspaceAsked(TABS, 1, press("ArrowLeft", { alt: true }))).toBeUndefined();
      expect(workspaceAsked(TABS, 1, press("ArrowRight", { alt: true }))).toBeUndefined();
      expect(workspaceAsked(TABS, 1, press("ArrowRight", { alt: true, shift: true }))).toBeUndefined();
    });

    it("Option and a digit types a character (¡, ™, £): no tab is asked for", () => {
      expect(workspaceAsked(TABS, 0, press("™", { alt: true }, "Digit2"))).toBeUndefined();
    });

    it("Redo is ⇧⌘Z, as in every Mac app; ⌘Z undoes; ⌘Y, the webview's own, is swallowed", () => {
      expect(undoOrRedo(press("z", { meta: true, shift: true }))).toBe("redo");
      expect(undoOrRedo(press("z", { meta: true }))).toBe("undo");
      expect(undoOrRedo(press("y", { meta: true }))).toBe("taken-away");
      expect(undoOrRedo(press("z", { ctrl: true }))).toBeUndefined();
      expect(GLOBAL_KEYS.hint("redo")).toBe("[⇧⌘Z]");
    });
  });

  describe("the tabs, by Control, as a Mac steps through any app's tabs", () => {
    it("Control and a tab's key chooses it", () => {
      expect(workspaceAsked(TABS, 0, press("2", { ctrl: true }))).toBe(1);
      expect(workspaceAsked(TABS, 0, press("3", { ctrl: true }))).toBe(2);
      expect(chordName(workspaceChord("1"))).toBe("⌃1");
    });

    it("Control+Tab steps right and Control+Shift+Tab left, going round at the ends", () => {
      expect(workspaceAsked(TABS, 2, press("Tab", { ctrl: true }))).toBe(0);
      expect(workspaceAsked(TABS, 0, press("Tab", { ctrl: true, shift: true }))).toBe(2);
      expect(workspaceAsked(TABS, 1, press("Tab"))).toBeUndefined();
      expect(chordName(NEXT_WORKSPACE)).toBe("⌃⇥");
      expect(chordName(PREVIOUS_WORKSPACE)).toBe("⌃⇧⇥");
    });
  });

  describe("the File, Edit and View menus, by Control and Option", () => {
    it("open on Control+Option and the letter, read by its place whatever Option made it", () => {
      expect(asksForMenu(press("f", { ctrl: true, alt: true }, "KeyF"), "f")).toBe(true);
      expect(asksForMenu(press("ƒ", { ctrl: true, alt: true }, "KeyF"), "f")).toBe(true);
      expect(asksForMenu(press("Dead", { ctrl: true, alt: true }, "KeyE"), "e")).toBe(true);
      expect(chordHint(menuChord("v"))).toBe("[⌃⌥V]");
    });

    it("never on Option and the letter, which is the writer typing ƒ, or é after Option+E", () => {
      expect(asksForMenu(press("ƒ", { alt: true }, "KeyF"), "f")).toBe(false);
      expect(asksForMenu(press("Dead", { alt: true }, "KeyE"), "e")).toBe(false);
    });
  });

  describe("every hint is drawn as a Mac's menus draw one", () => {
    it("by symbol, the modifiers in the Mac's order: Control, Option, Shift, ⌘", () => {
      expect(chordHint({ key: "s", mod: true })).toBe("[⌘S]");
      expect(chordName({ key: "Enter", mod: true, alt: true })).toBe("⌥⌘↩");
      expect(chordName({ key: "Enter", alt: true })).toBe("⌥↩");
      expect(chordName({ key: "a", mod: true, alt: true, ctrl: true, shift: true })).toBe("⌃⌥⇧⌘A");
      expect(chordName({ key: "Escape" })).toBe("Esc");
      expect(chordName({ key: "F7" })).toBe("F7");
    });

    it("names the keys a Mac's keyboard prints a symbol on", () => {
      expect(keyName("Enter")).toBe("↩");
      expect(keyName("Tab")).toBe("⇥");
      expect(keyName("Backspace")).toBe("⌫");
      expect(keyName("ArrowLeft")).toBe("←");
    });

    it("calls the delete key what a Mac calls it: Delete Card is ⌫, and Fn+⌫ still deletes", () => {
      // Plan's table is the workspace's own; its chord is checked through the matcher.
      const deleteCard = { key: "Delete", alsoKeys: ["Backspace"], mac: { key: "Backspace", alsoKeys: ["Delete"] } } as const;
      expect(chordName(deleteCard)).toBe("⌫");
      expect(chordMatches(deleteCard, press("Backspace"))).toBe(true);
      expect(chordMatches(deleteCard, press("Delete"))).toBe(true);
    });
  });

  describe("a key recorded in Settings", () => {
    it("is ⌘'s as mod and Control's as its own", () => {
      expect(chordOf(press("k", { meta: true }))).toEqual({ key: "k", mod: true });
      expect(chordOf(press("k", { ctrl: true }))).toEqual({ key: "k", ctrl: true });
    });

    it("with Option, is the key's place, never the character Option typed", () => {
      expect(chordOf(press("ƒ", { alt: true }, "KeyF"))).toEqual({ key: "f", alt: true });
      expect(chordOf(press("Dead", { alt: true }, "KeyE"))).toEqual({ key: "e", alt: true });
    });

    it("is refused with ⌘ or Control and Option and a character, as another keyboard reading settings.json would read it as AltGr", () => {
      expect(chordOf(press("ƒ", { meta: true, alt: true }, "KeyF"))).toBeUndefined();
      expect(chordOf(press("ƒ", { ctrl: true, alt: true }, "KeyF"))).toBeUndefined();
      expect(chordOf(press("Enter", { meta: true, alt: true }))).toEqual({ key: "Enter", mod: true, alt: true });
    });

    it("is kept in settings.json with its Control and its Shift, and read back the same", () => {
      const kept = keyBindingOf(JSON.parse(JSON.stringify({ key: "m", mod: true, shift: true })));
      expect(kept).toEqual({ key: "m", mod: true, shift: true });
      expect(keyBindingOf({ key: "j", ctrl: true })).toEqual({ key: "j", ctrl: true });
      expect(sameBinding({ key: "m", mod: true }, { key: "m", mod: true, shift: true })).toBe(false);
    });

    it("overlaps another only where both could answer one press", () => {
      expect(chordsOverlap({ key: "k", mod: true }, { key: "k", ctrl: true })).toBe(false);
      expect(chordsOverlap({ key: "m", mod: true, shift: true }, { key: "m", mod: true, shift: false })).toBe(false);
      expect(chordsOverlap({ key: "m", mod: true }, { key: "m", mod: true, shift: true })).toBe(true);
    });
  });
});

describe("on every other keyboard, nothing changes", () => {
  it("Ctrl and Cmd both are mod, Alt opens the menus and chooses the tabs, and the hints say Ctrl and Alt", () => {
    expect(GLOBAL_KEYS.matches(HOTKEYS_KEY, press("k", { ctrl: true }))).toBe(true);
    expect(asksForMenu(press("f", { alt: true }), "f")).toBe(true);
    expect(workspaceAsked(TABS, 0, press("ArrowRight", { alt: true }))).toBe(1);
    expect(commandForKey(press("m", { ctrl: true }), "window")?.id).toBe("add-comment");
    expect(undoOrRedo(press("y", { ctrl: true }))).toBe("redo");
    expect(chordHint(menuChord("f"))).toBe("[Alt + F]");
    expect(hintOf(commandById("add-comment")!)).toBe("[Ctrl + M]");
    expect(keyName("Enter")).toBe("Enter");
    expect(chordHint(FULL_SCREEN_KEY)).toBe("[F11]");
    expect(pageAnswersFullScreen(press("F11"))).toBe(true);
  });

  it("reads Control as mod in a binding recorded on a Mac, so the writer's key still works", () => {
    expect(chordMatches({ key: "j", ctrl: true }, press("j", { ctrl: true }))).toBe(true);
    expect(chordName({ key: "j", ctrl: true })).toBe("Ctrl + J");
  });
});
