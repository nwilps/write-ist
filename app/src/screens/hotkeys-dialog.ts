/**
 * **View ▸ Hotkeys** (the toolbox survey, 1f): a glance at the keys that
 * matter where the writer is. Opened and closed with Ctrl+K — one of the
 * application's global keys, heard wherever focus is, in every workspace and
 * on Home — and from the Editor's View menu.
 *
 * **Contextual, and read from the one registry** (`glanceAt`, `hotkeys.ts`):
 * the keys of the workspace on screen, then those of the surfaces it hosts,
 * each under its heading, then the keys that are the same everywhere — the
 * application's own and its global keys. Titled for the workspace
 * ("Hotkeys: Plan"). Nothing here is a list of its own, so a workspace added
 * is listed by itself, and this cannot say a key the registry does not
 * answer. Every key the writer may change is shown as they have it now; the
 * locked typing keys are not, and "All Hotkeys in Settings" opens Settings ▸
 * Hotkeys, where every key is.
 *
 * Read-only. Application-only core: no workspace draws it. The sections are
 * laid in two columns, each into the shorter, so neither runs long; a
 * table's own drawing (the Editor's Tab order) follows its rows.
 */
import { glanceAt, type KeyGroup } from "../shell/hotkeys.ts";
import { dialogAction } from "./dialog-action.ts";
import { dialogKeys } from "./dialog-keys.ts";
import { keysDrawn } from "./drawn.ts";
import { element } from "./element.ts";
import { chordHint } from "./shortcuts.ts";

export interface HotkeysDialogOptions {
  /** The workspace on screen, whose keys are listed first; none on Home. */
  readonly workspace?: { readonly id: string; readonly name: string } | undefined;
  /** Open Settings ▸ Hotkeys, over the same place. */
  readonly openSettings: (closed: () => void) => void;
  /** It closed, and Settings was not opened from it. */
  readonly closed: () => void;
}

/** The dialog's title: "Hotkeys: Notes", or "Hotkeys" where no workspace is on screen. */
export const hotkeysTitle = (workspace: HotkeysDialogOptions["workspace"]): string =>
  workspace === undefined ? "Hotkeys" : `Hotkeys: ${workspace.name}`;

/** How tall a section is, in rows: its label, its rows and anything drawn after them. */
const rowsTall = (section: KeyGroup): number => 1 + section.rows.length + (section.glance?.rows ?? 0);

/**
 * The sections in two columns, in order, each going into whichever is shorter
 * so far. **The last section may run on into the other column** (2026-12-05),
 * under its heading again, when it is rows only, stacks under another, and
 * would otherwise leave its column more than a row the taller: the Editor's keys grew past what the
 * app's first window holds, and Everywhere's last rows now sit at the foot of
 * the other column instead. At least two rows go each way.
 */
export function columnsOf(sections: readonly KeyGroup[]): readonly (readonly KeyGroup[])[] {
  const columns: KeyGroup[][] = [[], []];
  const heights = [0, 0];
  sections.forEach((section, index) => {
    const at = heights[1]! < heights[0]! ? 1 : 0;
    const other = 1 - at;
    const tall = rowsTall(section);
    if (index === sections.length - 1 && heights[at]! > 0 && section.glance === undefined && heights[at]! + tall > heights[other]! + 1) {
      // Each column as near half of everything as rows allow, the run-on's heading counted.
      const first = Math.floor((heights[0]! + heights[1]! + tall + 1) / 2) - heights[at]! - 1;
      if (first >= 2 && section.rows.length - first >= 2) {
        columns[at]!.push({ ...section, rows: section.rows.slice(0, first) });
        columns[other]!.push({ ...section, rows: section.rows.slice(first) });
        return;
      }
    }
    columns[at]!.push(section);
    heights[at]! += tall;
  });
  return columns.filter((column) => column.length > 0);
}

/** A key, drawn as the menus draw theirs beside a command: plain, dim text, for reading, not for pressing. */
const keyHint = (hint: string): HTMLElement => element("span", { className: "shortcuts__key" }, keysDrawn(hint));

function drawSection(section: KeyGroup): HTMLElement {
  return element("section", { className: "shortcuts__group" }, [
    element("h2", { className: "new-project-dialog__label shortcuts__label", textContent: section.heading }),
    element(
      "ul",
      { className: "shortcuts__rows" },
      section.rows.map((row) =>
        element("li", { className: "shortcuts__row" }, [
          element("span", { textContent: row.label }),
          element("span", { className: "shortcuts__keys" }, row.chords.map((chord) => keyHint(chordHint(chord)))),
        ]),
      ),
    ),
    ...(section.glance === undefined ? [] : [section.glance.draw()]),
  ]);
}

/** The open glance, if there is one. */
const openGlance = (): HTMLDialogElement | null => document.querySelector<HTMLDialogElement>("dialog.shortcuts[open]");

/**
 * What Ctrl+K and View ▸ Hotkeys do: close the glance if it is open; else open
 * it, unless another dialog has the writer's attention. Answers whether
 * anything happened.
 */
export function toggleHotkeysDialog(into: HTMLElement, options: HotkeysDialogOptions): boolean {
  const open = openGlance();
  if (open !== null) {
    open.close();
    return true;
  }
  if (document.querySelector("dialog[open]") !== null) return false;
  openHotkeysDialog(into, options);
  return true;
}

export function openHotkeysDialog(into: HTMLElement, options: HotkeysDialogOptions): HTMLDialogElement {
  const title = hotkeysTitle(options.workspace);
  const columns = columnsOf(glanceAt(options.workspace?.id)).map((column) =>
    element("div", { className: "shortcuts__column" }, column.map(drawSection)),
  );
  const drawn = columns.length < 2 ? columns : [columns[0]!, element("div", { className: "shortcuts__divider", role: "separator", ariaOrientation: "vertical" }), columns[1]!];

  const toSettings = dialogAction("All Hotkeys in Settings", undefined, "button");
  toSettings.classList.add("shortcuts__to-settings");
  // Esc, because it closes from anywhere; the dialog's own key is in the list.
  const close = dialogAction("Close", "Esc", "button");
  const modal = element("dialog", { className: `new-project-dialog shortcuts${columns.length < 2 ? " shortcuts--single" : ""}`, ariaLabel: title }, [
    element("div", { className: "new-project-dialog__form" }, [
      element("h1", { className: "new-project-dialog__label shortcuts__title", textContent: title }),
      element("div", { className: `shortcuts__columns${columns.length < 2 ? " shortcuts__columns--single" : ""}` }, drawn),
      element("div", { className: "new-project-dialog__actions shortcuts__actions" }, [toSettings, close]),
    ]),
  ]);
  dialogKeys(modal, [[toSettings, close]]);

  let settingsNext = false;
  toSettings.addEventListener("click", () => {
    settingsNext = true;
    modal.close();
  });
  close.addEventListener("click", () => modal.close());
  modal.addEventListener("close", () => {
    modal.remove();
    if (settingsNext) options.openSettings(options.closed);
    else options.closed();
  });

  into.append(modal);
  modal.showModal();
  // Nothing is assumed: no control lit, and the focus still inside the dialog.
  modal.focus();
  return modal;
}
