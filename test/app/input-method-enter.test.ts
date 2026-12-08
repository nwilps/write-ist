// @vitest-environment jsdom
/**
 * **Enter that picks an input method's word is not the writer's Enter**
 * (`composing` in `app/src/screens/shortcuts.ts`, 2026-12-06).
 *
 * Writing Chinese, Japanese or Korean, a word is composed and then Enter
 * picks it. Safari, and WebKit on a Mac, end the composition *before* that
 * Enter, so the keydown has `isComposing` false and only `keyCode` 229 says
 * whose it is. Read as the writer's Enter, it submitted a dialog on the word
 * and moved a card's title on to its description. WebKitGTK reports
 * `isComposing`, so Linux never showed it.
 */
import { afterEach, describe, expect, it } from "vitest";
import { dialogKeys, enterSubmits } from "../../app/src/screens/dialog-keys.ts";
import { composing } from "../../app/src/screens/shortcuts.ts";

afterEach(() => {
  document.body.replaceChildren();
});

/** Enter as WebKit sends it: the writer's own, or the one that picks a composed word. */
function enter(picksAWord: boolean): KeyboardEvent {
  return new KeyboardEvent("keydown", { key: "Enter", keyCode: picksAWord ? 229 : 13, bubbles: true, cancelable: true });
}

/** A dialog with one text field in a form, as New Project's is, counting its submits. */
function dialogWithField(): { readonly field: HTMLInputElement; readonly submits: () => number } {
  const modal = document.createElement("dialog");
  const form = document.createElement("form");
  const field = document.createElement("input");
  form.append(field);
  modal.append(form);
  document.body.append(modal);
  let submitted = 0;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitted += 1;
  });
  dialogKeys(modal, [[field]]);
  enterSubmits(modal, form);
  return { field, submits: () => submitted };
}

describe("a key press that belongs to a word being composed", () => {
  it("is one while composing, and the Enter just after it that WebKit marks 229", () => {
    expect(composing({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(composing({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(composing({ isComposing: false, keyCode: 13 })).toBe(false);
  });
});

describe("a dialog's Enter, in a field being typed in", () => {
  it("submits on the writer's Enter", () => {
    const { field, submits } = dialogWithField();
    field.focus();
    field.dispatchEvent(enter(false));
    field.dispatchEvent(enter(false));
    expect(submits()).toBe(1);
  });

  it("does not submit on the Enter that picks a composed word, and does on the writer's after it", () => {
    const { field, submits } = dialogWithField();
    field.focus();
    // Into the field, as the writer's first Enter does (`dialogKeys`).
    field.dispatchEvent(enter(false));
    field.value = "東京";
    field.dispatchEvent(enter(true));
    expect(submits()).toBe(0);
    field.dispatchEvent(enter(false));
    expect(submits()).toBe(1);
  });
});
