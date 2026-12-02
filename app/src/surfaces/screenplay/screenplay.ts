/**
 * **The screenplay surface, whole**: its windowless parts (`src/screenplay/surface.ts`)
 * and the one extra hook that is window code, the title page's dialog
 * (ADR-0046, *Extra hooks*). The Editor opens the dialog's frame over the
 * paper and dispatches what it saves; what is in it is the screenplay's.
 *
 * Window code of a surface imports nothing of the application's but the
 * toolbox's public module, as a workspace's does (ADR-0045);
 * `test/app/toolbox.test.ts` holds this folder to that.
 */
import { screenplaySurface, type ScreenplayTypes } from "../../../../src/screenplay/surface.ts";
import { setTitlePage, titlePageOf } from "../../../../src/screenplay/title-page-editing.ts";
import type { Surface } from "../../../../src/surface.ts";
import { openTitlePageDialog } from "../../workspaces/editor/title-page-dialog.ts";

export const screenplay: Surface<ScreenplayTypes> = {
  ...screenplaySurface,
  hooks: {
    // Edit Title Page and View Title Page: edited in a form and viewed as it
    // prints, never on the paper. Save is one transaction, so autosave sees it
    // as any edit and Undo takes it back in one step.
    titlePage: {
      open: (into, { state, save, closed, opensOn }) =>
        void openTitlePageDialog(into, {
          titlePage: titlePageOf(state().doc),
          save: (titlePage) => save(setTitlePage(state(), titlePage)),
          closed,
          opensOn,
        }),
    },
  },
};
