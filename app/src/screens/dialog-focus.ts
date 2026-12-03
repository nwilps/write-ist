/**
 * **The one focus rule** for everything that comes up over a screen — every
 * dialog, and the overlays that are not a `<dialog>` (Search). Written once,
 * here, so no dialog has a rule of its own (pre-MVP, keyboard and dialog feel).
 *
 * - **Focus goes back where it was.** Whatever had the keys when the dialog
 *   opened — the paper's caret, a note, a button on Home — has them again when
 *   it closes, however it closed: its own button, Escape, or a press outside.
 *   Only if the keys were lost: a dialog that hands them somewhere on purpose
 *   (the Editor's paper after a draft is moved to) is left alone, and a place
 *   that has gone, or is out of sight, is not focused.
 * - **Tab stays inside**, and Shift+Tab wraps. A `<dialog>` keeps it through
 *   `dialogKeys`, which walks its controls; an overlay keeps it here.
 * - **A press outside the panel is Cancel**: the same `cancel` the `<dialog>`
 *   fires for Escape, so a dialog that refuses Escape (busy with the disk)
 *   refuses this too, and focus goes back the same way. A press is a down and
 *   an up both outside: a drag from inside the panel that ends outside is not
 *   one. **Once the writer has typed into a field, a press outside does
 *   nothing**: words are never thrown away by a stray click. Escape and the
 *   dialog's own Cancel still do what they always did. No toast, either way.
 */

/** What a press outside the panel does. */
export type OutsidePress = "cancel" | "stay";

/** Whether the keys can be given back to this: there, on screen, and usable. */
export function canTakeFocus(node: Element | null): node is HTMLElement | SVGElement {
  if (!(node instanceof HTMLElement || node instanceof SVGElement) || !node.isConnected) return false;
  if (node === node.ownerDocument.body) return false;
  if (node.closest("[hidden], [inert]") !== null) return false;
  if (node.matches(":disabled")) return false;
  // Inside a dialog that has closed meanwhile.
  const dialog = node.closest("dialog");
  return dialog === null || dialog.hasAttribute("open");
}

/** Whether the keys are nowhere a writer could be: the window, or something taken away. */
function keysLost(document: Document, gone: Element): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || !active.isConnected || gone.contains(active);
}

/** Whether a press is outside the panel's box. */
function outsideOf(panel: Element, event: MouseEvent): boolean {
  const box = panel.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

/**
 * Remember where the keys are now, and give them back later. Answers the call
 * that gives them back, if they were lost meanwhile.
 */
export function rememberFocus(document: Document, from: Element): () => void {
  const opener = document.activeElement;
  return () => {
    if (keysLost(document, from) && canTakeFocus(opener)) opener.focus({ preventScroll: true });
  };
}

/**
 * Watch for a press on whatever is outside `panel`, heard on `surround`: down
 * and up both outside, and none of it a drag from inside. Answers a press.
 */
function pressesOutside(surround: HTMLElement, isOutside: (event: MouseEvent) => boolean, pressed: () => void): void {
  let downOutside = false;
  surround.addEventListener("mousedown", (event) => {
    downOutside = event.button === 0 && isOutside(event);
  });
  surround.addEventListener("click", (event) => {
    const was = downOutside;
    downOutside = false;
    if (was && event.button === 0 && isOutside(event)) pressed();
  });
}

/** Cancel a `<dialog>` as Escape does: its `cancel`, which may be refused, then closed. */
export function cancelDialog(modal: HTMLDialogElement): void {
  if (!modal.hasAttribute("open")) return;
  if (modal.dispatchEvent(new Event("cancel", { cancelable: true }))) modal.close();
}

/**
 * The rule, on a `<dialog>`. Call it before `showModal`, while the keys are
 * still where the writer was: `dialogKeys` does, so every dialog has it.
 */
export function dialogFocus(modal: HTMLDialogElement, { outside = "cancel" }: { readonly outside?: OutsidePress } = {}): void {
  const giveBack = rememberFocus(modal.ownerDocument, modal);
  let typed = false;
  modal.addEventListener("input", () => {
    typed = true;
  });
  // A press on the backdrop lands on the dialog itself, outside its own box.
  pressesOutside(
    modal,
    (event) => event.target === modal && outsideOf(modal, event),
    () => {
      if (outside === "cancel" && !typed) cancelDialog(modal);
    },
  );
  // Before anything the dialog does on closing, which may open the next one.
  modal.addEventListener("close", giveBack);
}

/**
 * The rule, on an overlay that is not a `<dialog>`: `veil` covers the screen
 * and holds `panel`. Tab stays on the panel's controls, a press on the veil is
 * `cancel`, and the answer gives the keys back — call it once the overlay has
 * gone.
 */
export function overlayFocus(veil: HTMLElement, panel: HTMLElement, cancel: () => void): () => void {
  const giveBack = rememberFocus(veil.ownerDocument, veil);
  pressesOutside(veil, (event) => event.target === veil || !panel.contains(event.target as Node), cancel);
  veil.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const stops = [...panel.querySelectorAll<HTMLElement>("input, textarea, button, [tabindex]:not([tabindex='-1'])")].filter(
      (stop) => !stop.matches(":disabled") && stop.closest("[hidden]") === null,
    );
    if (stops.length === 0) return;
    const at = stops.indexOf(event.target as HTMLElement);
    const by = event.shiftKey ? -1 : 1;
    stops[(at < 0 ? 0 : at + by + stops.length) % stops.length]!.focus();
  });
  return giveBack;
}
