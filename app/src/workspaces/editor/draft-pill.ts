/**
 * What the draft pill says (pre-MVP polish, 2026-12-03; Noah: "A way to see
 * which Draft you are in at a glance"): the draft on the paper, by name, on
 * every draft.
 *
 * - **A locked draft**: a lock, and its name — `Draft 1.1`, as the Draft
 *   Tree's card names it.
 * - **An open draft**: a question mark, and the name **its lock will take** if
 *   the writer locks it and changes nothing in Lock this Draft…
 *   (`lockNameByDefault`): the revision when there is a choice, the one name
 *   when there is not. The dialog starts on that same name, from the same
 *   function, so the pill and the lock can never disagree.
 *
 * The floating pill beside the workspace bar (`locked-pill.ts`) still carries
 * a locked draft's two ways on; this one only says where the writer is, and,
 * like its neighbours, opens something when pressed: the Draft Tree.
 */
import { lockedDraftFile, lockNameByDefault, lockNames, type Drafts } from "../../../../src/project/drafts.ts";
import type { OnPaper } from "../../../../src/project/draft-desk.ts";
import type { ExportDraft } from "./export-dialog.ts";
import type { DraftPill } from "../../toolbox/index.ts";

export function draftPillFor(showing: OnPaper, drafts: Drafts): DraftPill {
  if (showing.kind === "locked") {
    const text = `Draft ${showing.draft.name}`;
    return { text, locked: true, label: `Locked draft: ${text}. Open the Draft Tree` };
  }
  const text = `Draft ${lockNameByDefault(lockNames(drafts, showing.open))}`;
  return { text, locked: false, label: `Open draft, to be locked as ${text}. Open the Draft Tree` };
}

/**
 * The drafts Export As offers (2026-12-03), each named as the pill names it:
 * the open drafts, then the locked ones, the latest first. The Editor knows
 * each by its file.
 */
export function exportDrafts(drafts: Drafts): ExportDraft[] {
  const open = drafts.open.map((each): ExportDraft => {
    const { text } = draftPillFor({ kind: "open", open: each }, drafts);
    return { value: each.file, label: `${text} · open`, name: text };
  });
  const locked = [...drafts.locked].reverse().map((draft): ExportDraft => {
    const { text } = draftPillFor({ kind: "locked", draft, live: drafts.active }, drafts);
    return { value: lockedDraftFile(draft.name), label: `${text} · locked`, name: text };
  });
  return [...open, ...locked];
}
