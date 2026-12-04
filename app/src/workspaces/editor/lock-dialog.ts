/**
 * Lock this Draft… (File menu, and the Draft Tree's button): the open draft
 * copied aside under a name, never to change again, while the writer goes on
 * in the open draft (ADR-0002, ADR-0014; amended 2026-11-26).
 *
 * **The choice is made here, after the writing, never before it.** The first
 * lock on a line has one name and asks nothing. After that the writer chooses
 * Revision or New Draft, and the dialog says the exact name either one locks
 * as — in its one line, *Lock as 1.1?*, and on the button — so nothing is
 * guessed. Nothing else is said: no sentence about what locking does
 * (amended 2026-11-29, Noah: quieter).
 *
 * After a draft's last revision, .99, there is no Revision to offer: the lock
 * is a New Draft, said by name, with nothing to choose (amended 2026-11-29).
 *
 * The note is a box tall enough for all `NOTE_MAX` characters at once, with
 * a dim `used/max` in its corner; typing and pasting stop at the cap,
 * quietly, and a line break pasted in is a space, the note being one line.
 *
 * *Carry comments forward* (ADR-0018, amended): on for a revision and off for
 * a new draft, changed whenever the choice is, and the writer's to flip
 * either way. The locked copy keeps its comments whatever it says; off takes
 * them out of the open draft only.
 *
 * Edit Project Details' look and manners (`confirm-dialog.ts`): a modal
 * `<dialog>`, Esc cancels, Cancel on the left and the action [Enter] on the
 * right, a failure said inside it, and nothing to press twice while the disk
 * is answering.
 */
import { lockNameByDefault, NOTE_MAX, type LockNames } from "../../../../src/project/drafts.ts";
import { chevron, confirmDialog, dialogSelect, dialogToggle, element, field } from "../../toolbox/index.ts";

/** What the writer chose. */
export interface LockChoice {
  readonly name: string;
  /** Leave the comments in the open draft (`true`) or take them out of it. */
  readonly carry: boolean;
  /** One line, or empty. */
  readonly note: string;
}

export interface LockDialogOptions {
  /** What locking this open draft would call it (`lockNames`). */
  readonly names: LockNames;
  /** Lock. Words for the writer when it could not be done; nothing when it was, and the dialog closes. */
  readonly lock: (choice: LockChoice) => Promise<string | undefined>;
  readonly closed: () => void;
}

/** How many lines the note's box shows: enough for `NOTE_MAX` characters of the widest letters. */
const NOTE_LINES = 4;

/** The two choices, by the value the drop-down keeps. */
type Kind = "revision" | "new";

export function openLockDialog(into: HTMLElement, { names, lock, closed }: LockDialogOptions): HTMLDialogElement {
  const choosing = names.kind === "choose";
  const nameFor = (kind: Kind): string =>
    names.kind !== "choose" ? names.name : kind === "revision" ? names.revision : names.newDraft;

  // The name it locks as by default is `lockNameByDefault`'s — the draft pill
  // says the same name before the dialog is opened — so the choice it starts
  // on is the one that names that.
  const byDefault = lockNameByDefault(names);
  const kind = dialogSelect({
    id: "lock-kind",
    label: "Draft or Revision",
    choices:
      names.kind === "choose"
        ? [
            { value: "revision", label: `Revision · ${names.revision}` },
            { value: "new", label: `Draft · ${names.newDraft}` },
            // The default first: the drop-down starts on its first choice.
          ].sort((one, other) => Number(nameFor(other.value as Kind) === byDefault) - Number(nameFor(one.value as Kind) === byDefault))
        : [{ value: names.kind === "new" ? "new" : "revision", label: names.name }],
    onChange: () => {
      // Each choice has its own default; the writer may still flip it after.
      carry.set(chosen() === "revision");
      redraw();
    },
  });
  const chosen = (): Kind => (names.kind === "new" || kind.value() === "new" ? "new" : "revision");

  const carry = dialogToggle({ id: "lock-carry", onChange: () => {} });
  // On for a revision, and for a first lock: everything carries by default (ADR-0018). Off for a new draft.
  carry.set(chosen() === "revision");

  const note = element("textarea", {
    id: "lock-note",
    className: "new-project-dialog__input lock-draft__note",
    placeholder: "Optional",
    rows: NOTE_LINES,
    spellcheck: false,
  });
  // At most NOTE_MAX, quietly: typing and pasting stop there.
  note.maxLength = NOTE_MAX;
  const used = element("span", { className: "lock-draft__count", ariaHidden: "true" });
  const count = (): void => void (used.textContent = `${note.value.length}/${NOTE_MAX}`);
  note.addEventListener("input", () => {
    // One line: a break pasted in is a space, and the caret stays where it was.
    if (/[\r\n]/.test(note.value)) {
      const at = note.selectionStart;
      note.value = note.value.replace(/\r\n?|\n/g, " ").slice(0, NOTE_MAX);
      note.setSelectionRange(at, at);
    }
    count();
  });
  count();

  const lead = element("p", { className: "project-dialog__line project-dialog__line--lead" });
  const message = element("div", { className: "project-dialog__message" }, [lead]);

  const shown = confirmDialog(into, {
    label: "Lock this Draft",
    body: [
      message,
      ...(choosing ? [field("Draft or Revision", kind.control, [chevron(), kind.tray])] : []),
      element("div", { className: "settings__switch" }, [
        element("label", { htmlFor: carry.control.id, className: "new-project-dialog__label", textContent: "Carry comments forward" }),
        carry.control,
      ]),
      field("Note", note, [used]),
    ],
    stops: [...(choosing ? [kind.control] : []), carry.control, note],
    confirm: "Lock",
    ready: () => true,
    attempt: () => lock({ name: nameFor(chosen()), carry: carry.on(), note: note.value }),
    failed: "Nothing was locked, and your draft is as it was.",
    resume: () => shown.confirm.focus(),
    onClose: closed,
  });
  shown.modal.classList.add("lock-draft");

  /** The name, said exactly, in the line and on the button: `1.1`, never `Draft 1.1`. */
  function redraw(): void {
    const name = nameFor(chosen());
    lead.textContent = `Lock as ${name}?`;
    const label = [...shown.confirm.children].find((part) => !part.hasAttribute("aria-hidden"));
    if (label !== undefined) label.textContent = `Lock as ${name}`;
  }
  redraw();

  // The decision first, when there is one to make; otherwise the button that says the name.
  if (choosing) kind.control.focus();
  else shown.confirm.focus();
  return shown.modal;
}
