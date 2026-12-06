/**
 * **The screenplay's Tab order, for View ▸ Hotkeys** (the toolbox survey, 1f):
 * the glance itself is the application's now (`app/src/screens/hotkeys-dialog.ts`),
 * read from the one registry for whichever workspace is on screen. What is
 * the Editor's is this drawing, which follows its surface's keys there
 * (`WorkspaceKeyTable.glance`).
 *
 * A row each for Tab and Shift+Tab, then the loop they step a line's element
 * type round, read from the surface's own Tab order
 * (`Surface.elements.tabOrder`). Its own section and its own helper, so it
 * can be taken out whole.
 */
import { FIRST_SURFACE, type HostedSurface } from "../../surfaces/index.ts";
import { chordHint, element, keysDrawn, onMac, type KeyGlance } from "../../toolbox/index.ts";

/** The element types Tab steps through, by the names the surface gives them. */
export function tabCircuit(surface: HostedSurface = FIRST_SURFACE): readonly string[] {
  return surface.elements.tabOrder.map((type) => surface.elements.numbered.find((each) => each.id === type)?.label ?? type);
}

/** A key, drawn as the menus draw theirs beside a command: plain, dim text, for reading, not for pressing. */
const keyHint = (hint: string): HTMLElement => element("span", { className: "shortcuts__key" }, keysDrawn(hint));

/**
 * The Tab order as View ▸ Hotkeys draws it after the surface's keys, and how
 * tall it is: one blank row, Next and Previous, one blank row, and a row for
 * each type.
 */
export function tabOrderGlance(surface: HostedSurface = FIRST_SURFACE): KeyGlance {
  return { draw: () => drawTabOrder(surface), rows: tabCircuit(surface).length + 4 };
}

/** A piece of the loop's drawing: lines and arrowheads, which a screen reader skips. */
const drawn = (className: string): HTMLElement => element("span", { className, ariaHidden: "true" });

/** A curve with an arrowhead on its end, drawn whole: the arrowhead is its child. */
const arrow = (className: string, head: string): HTMLElement =>
  element("span", { className, ariaHidden: "true" }, [drawn(head)]);

/**
 * The Tab order: the element types top to bottom, drawn as a loop. On the right, a
 * short arrow of its own for each step, out of one name and into the next,
 * with a gap before the next arrow starts. On the left, one long arrow out of
 * the last and back into the first. A section of its own, so dropping it is
 * deleting this and its call.
 */
export function drawTabOrder(surface: HostedSurface): HTMLElement {
  const circuit = tabCircuit(surface);
  const last = circuit.length - 1;
  const steps = circuit.map((label, at) =>
    element("li", { className: "shortcuts-loop__step" }, [
      element("span", { className: "shortcuts-loop__name", textContent: label }),
      // Every name but the last steps on to the next.
      ...(at === last ? [] : [arrow("shortcuts-loop__step-arrow", "shortcuts-loop__head")]),
    ]),
  );
  return element("section", { className: "shortcuts-tab-order" }, [
    // The two keys first, as rows like the rest, one straight after the other. Not commands: Tab and
    // Shift+Tab are the surface's own, so they are written here and not in the table.
    element("ul", { className: "shortcuts__rows shortcuts-tab-order__keys" }, [
      element("li", { className: "shortcuts__row" }, [element("span", { textContent: "Next element" }), keyHint(chordHint({ key: "Tab" }))]),
      element("li", { className: "shortcuts__row" }, [
        element("span", {}, [
          document.createTextNode("Previous element "),
          element("span", { className: "shortcuts__aside", textContent: "(reverse)" }),
        ]),
        keyHint(chordHint({ key: "Tab", shift: true })),
      ]),
    ]),
    element("div", { className: "shortcuts-loop" }, [
      arrow("shortcuts-loop__return", "shortcuts-loop__head shortcuts-loop__head--back"),
      element("ol", { className: "shortcuts-loop__steps", ariaLabel: onMac() ? "⇥ steps forward, ⇧⇥ back, and both go round" : "Tab steps forward, Shift+Tab back, and both go round" }, steps),
    ]),
  ]);
}

