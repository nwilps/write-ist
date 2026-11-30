/**
 * The pill that says a locked draft is on the paper (ADR-0002, amended
 * 2026-11-29): Lucide's Lock, the draft's name, and the two ways on from it —
 * `🔒 Draft 1.1 · Return to live · Branch from here`. The shell floats it just
 * right of the workspace bar (`pills.setBesideBar`); the Editor fills it.
 *
 * **The day it was locked and its note are not on the pill.** They are on a
 * card of Write-ist's own, the Draft Tree's (`lockedDetails`, the same three
 * lines in the same three steps of lightness), which comes up under the pill
 * while the pointer is on the lock and the name — never the system's tooltip.
 * The lock and the name are a stop for the keys too, before the two buttons,
 * and the card comes up while the keys are on them, as a node's does in the
 * tree; a screen reader hears it as their description.
 *
 * **The lock and the name open the Draft Tree** (amended 2026-11-29): a click
 * on them, or Enter or Space while the keys are on them. The two buttons do
 * only what they say.
 */
import { createElement, Lock } from "lucide";
import type { LockedDraft } from "../../../../src/project/drafts.ts";
import { element } from "../../screens/element.ts";
import { lockedDetails } from "./draft-tree-dialog.ts";

export interface LockedPill {
  readonly element: HTMLElement;
  /** Say this draft. */
  readonly show: (draft: LockedDraft) => void;
}

export function lockedDraftPill({
  back,
  branch,
  openTree,
}: {
  readonly back: () => void;
  readonly branch: () => void;
  readonly openTree: () => void;
}): LockedPill {
  const icon = createElement(Lock, { class: "locked-draft__icon" });
  icon.setAttribute("aria-hidden", "true");
  const name = element("span", { className: "locked-draft__name" });
  const card = element("div", { className: "locked-draft__card", role: "tooltip", id: "locked-draft-card", hidden: true });
  const identity = element("span", { className: "locked-draft__identity", tabIndex: 0, role: "button" }, [icon, name]);
  identity.setAttribute("aria-describedby", card.id);
  identity.setAttribute("aria-haspopup", "dialog");
  identity.addEventListener("click", openTree);
  identity.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    event.preventDefault();
    openTree();
  });

  // On hover, or while the keys are on it; either one keeps it up.
  let hovered = false;
  let focused = false;
  const drawCard = (): void => void (card.hidden = !hovered && !focused);
  identity.addEventListener("mouseenter", () => ((hovered = true), drawCard()));
  identity.addEventListener("mouseleave", () => ((hovered = false), drawCard()));
  identity.addEventListener("focus", () => ((focused = true), drawCard()));
  identity.addEventListener("blur", () => ((focused = false), drawCard()));

  const dot = (): HTMLElement => element("span", { className: "locked-draft__dot", ariaHidden: "true", textContent: "·" });
  const action = (label: string, act: () => void): HTMLButtonElement => {
    const button = element("button", { type: "button", className: "locked-draft__action", textContent: label });
    button.addEventListener("click", act);
    return button;
  };

  const pill = element("section", { className: "locked-draft", ariaLabel: "Locked draft" }, [
    identity,
    dot(),
    action("Return to live", back),
    dot(),
    action("Branch from here", branch),
    card,
  ]);

  return {
    element: pill,
    show: (draft) => {
      const { title, note, day } = lockedDetails(draft);
      name.textContent = title;
      // Always the three lines, a missing one left empty, as in the tree.
      card.replaceChildren(
        element("p", { className: "draft-tree__card-title", textContent: title }),
        element("p", { className: "draft-tree__card-note", textContent: note }),
        element("p", { className: "draft-tree__card-day", textContent: day }),
      );
      hovered = false;
      focused = document.activeElement === identity;
      drawCard();
    },
  };
}
