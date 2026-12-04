/**
 * What the draft pill says (pre-MVP polish, 2026-12-03; Noah: "A way to see
 * which Draft you are in at a glance"): the draft on the paper, by name, on
 * every draft.
 *
 * - **A locked draft**: a lock, and its name — `1.1`, as the Draft Tree's
 *   card names it, without the word "Draft" (Noah, 2026-12-03): the icon says
 *   what the name is.
 * - **An open draft**: a question mark, and the name **its lock will take** if
 *   the writer locks it and changes nothing in Lock this Draft…
 *   (`lockNameByDefault`): the revision when there is a choice, the one name
 *   when there is not. The dialog starts on that same name, from the same
 *   function, so the pill and the lock can never disagree.
 *
 * Its words for a screen reader, and its tooltip, say it in full: `Open
 * draft, will lock as Draft 1.1`.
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
  const text = draftName(showing, drafts);
  return showing.kind === "locked"
    ? { text, locked: true, label: `Locked draft: Draft ${text}. Open the Draft Tree` }
    : { text, locked: false, label: `Open draft, will lock as Draft ${text}. Open the Draft Tree` };
}

/** A draft's bare name, as the pill shows it: a locked one's own, an open one's the name its lock will take. */
function draftName(showing: OnPaper, drafts: Drafts): string {
  return showing.kind === "locked" ? showing.draft.name : lockNameByDefault(lockNames(drafts, showing.open));
}

/**
 * The drafts Export As offers (2026-12-03), each by the name the pill shows,
 * with the word "Draft" before it (`Draft 1.1`, in the list, the file's name
 * and the title page): the open drafts, then the locked ones, the latest
 * first. The Editor knows each by its file.
 */
export function exportDrafts(drafts: Drafts): ExportDraft[] {
  const open = drafts.open.map((each): ExportDraft => {
    const text = `Draft ${draftName({ kind: "open", open: each }, drafts)}`;
    return { value: each.file, label: `${text} · open`, name: text };
  });
  const locked = [...drafts.locked].reverse().map((draft): ExportDraft => {
    const text = `Draft ${draftName({ kind: "locked", draft, live: drafts.active }, drafts)}`;
    return { value: lockedDraftFile(draft.name), label: `${text} · locked`, name: text };
  });
  return [...open, ...locked];
}
