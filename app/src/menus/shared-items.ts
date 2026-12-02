/**
 * **Menu items every workspace with a writing area offers alike** (the toolbox
 * survey, 1c and 1d): the spelling group and the Spellcheck switch, and the
 * clipboard's four. Each was built twice, by the Editor and by Notes; now each
 * is built here, once, and what it *does* stays the workspace's — the word
 * replaced in its own document, its own clipboard path.
 *
 * In the toolbox's public module (`app/src/toolbox/index.ts`).
 */
import { BookPlus, Redo2, SpellCheck, Undo2 } from "lucide";
import { GLOBAL_KEYS, SPELLCHECK_KEY, TEXT_EDITING_KEYS } from "../shell/hotkeys.ts";
import { chordHint } from "../screens/shortcuts.ts";
import type { MenuItem } from "./drop-menu.ts";

/** How many of the dictionary's suggestions a right-click menu offers. */
export const MAX_SUGGESTIONS = 5;

/** A misspelt word under a right-click, as the workspace that found it can act on it. */
export interface MisspeltWord {
  /** The dictionary's suggestions, best first. May reject: the menu opens without them. */
  readonly suggestions: () => Promise<readonly string[]>;
  /** Put this text in the word's place. */
  readonly replace: (text: string) => void;
  /** Make the word right from now on, everywhere (ADR-0032). */
  readonly addToDictionary: () => void;
}

/**
 * **The spelling group** at the head of a right-click menu on a misspelt word:
 * up to five suggestions — or "No Suggestions", greyed — then Add to
 * Dictionary.
 */
export async function spellingItems(word: MisspeltWord): Promise<MenuItem[]> {
  const suggestions = await word.suggestions().then(
    (found) => found.slice(0, MAX_SUGGESTIONS),
    // The dictionary could not answer; the menu still opens, with the rest.
    () => [] as string[],
  );
  const items: MenuItem[] =
    suggestions.length === 0
      ? [{ label: "No Suggestions", unavailable: true, act: () => {} }]
      : suggestions.map((text) => ({ label: text, act: () => word.replace(text) }));
  items.push({ label: "Add to Dictionary", icon: BookPlus, act: word.addToDictionary });
  return items;
}

/** The Spellcheck switch as a menu item: ticked while the pass is on, its hint the key as the writer has it now. */
export function spellcheckItem(spec: { readonly hint: () => string | undefined; readonly checked: () => boolean; readonly act: () => void }): MenuItem {
  return { label: SPELLCHECK_KEY.label, icon: SpellCheck, hint: spec.hint, checked: spec.checked, act: spec.act };
}

/** What the clipboard's items do in one workspace, and whether each would do anything now. */
export interface ClipboardActions {
  readonly cut: () => void;
  readonly copy: () => void;
  readonly paste: () => void;
  readonly selectAll: () => void;
  /** Something is selected: Cut and Copy need it. */
  readonly selected: boolean;
  /** The text may be changed: Cut and Paste need it. Default yes. */
  readonly writable?: boolean;
}

/** **The clipboard's items**, in their order, each with its icon and its key's hint; greyed where it would do nothing. */
export function clipboardItems(actions: ClipboardActions): MenuItem[] {
  const writable = actions.writable !== false;
  const can: Readonly<Record<(typeof TEXT_EDITING_KEYS)[number]["id"], boolean>> = {
    cut: writable && actions.selected,
    copy: actions.selected,
    paste: writable,
    "select-all": true,
  };
  const act = { cut: actions.cut, copy: actions.copy, paste: actions.paste, "select-all": actions.selectAll };
  return TEXT_EDITING_KEYS.map((key) => ({
    label: key.label,
    hint: chordHint(key.chord),
    ...("icon" in key ? { icon: key.icon } : {}),
    ...(can[key.id] ? {} : { unavailable: true }),
    act: act[key.id],
  }));
}

/**
 * **Undo and Redo as menu items** (the toolbox survey, 1e): their names,
 * icons and hints — the writer's one Undo and Redo key, the same in every
 * workspace (`GLOBAL_KEYS`). What a step is stays the workspace's: `undo` and
 * `redo` step through its own history.
 */
export function undoItems(acts: { readonly undo: () => void; readonly redo: () => void }): MenuItem[] {
  return [
    { label: "Undo", icon: Undo2, hint: () => GLOBAL_KEYS.hint("undo"), act: acts.undo },
    { label: "Redo", icon: Redo2, hint: () => GLOBAL_KEYS.hint("redo"), act: acts.redo },
  ];
}
