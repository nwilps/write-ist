// @vitest-environment jsdom
/**
 * On-demand spellcheck, as the view runs it (slice 2, step 10; ADR-0032).
 *
 * The dictionary is a fake (`test/support/spell-engine.ts`): this file is about
 * what the editor does with a verdict — what is underlined, what is left alone,
 * what the engine is and is not asked, and that **nothing in the text moves**.
 * The English itself is tested against the real dictionary in Rust.
 */
import { describe, expect, it, vi } from "vitest";
import { plainSpelling, watchedEngine } from "../../src/spelling/plain.ts";
import { undo } from "prosemirror-history";
import { TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { editorStateFor, manuscriptOf } from "../../src/screenplay/editing.ts";
import { exportScreenplay } from "../../src/screenplay/import.ts";
import { parse } from "../../src/screenplay/parse.ts";
import { Spellcheck } from "../../src/screenplay/spellcheck.ts";
import { serialise } from "../../src/screenplay/serialise.ts";
import { ENGLISH, fakeEngine, type FakeEngine } from "../support/spell-engine.ts";

/**
 * MICHAEL five times, a misspelling of him once, MARY twice, ZORBLAX twice;
 * KITCHEN three times, HOSPITAL ROOM three times. The fake dictionary knows
 * `kitchen`, `hospital` and `room`, and none of the names.
 */
const SCRIPT = [
  "INT. KITCHEN - DAY",
  "",
  "@MICHAEL",
  "Hello.",
  "",
  "@MARY",
  "Hello.",
  "",
  "INT. KITCHEN - NIGHT",
  "",
  "@MICHAEL",
  "Hello.",
  "",
  "@ZORBLAX",
  "Hello.",
  "",
  "INT. HOSPITAL ROOM - DAY",
  "",
  "@MICHAEL",
  "Hello.",
  "",
  "@ZORBLAX",
  "Hello.",
  "",
  "INT. KITCHEN - DAY",
  "",
  "She walks into the kitchne and looks around.",
  "",
  "@MICHEAL",
  "Goodbye.",
  "",
  "@MARY",
  "Hello.",
  "",
  "INT. HOSPITAL ROOM - NIGHT",
  "",
  "@MICHAEL",
  "Hello.",
  "",
  "INT. HOSPITAL ROOM - DAY",
  "",
  "@MICHAEL",
  "Hello.",
  "",
  "INT. KITCHNE - NIGHT",
  "",
  "The dog barks loudly.",
].join("\n");

/** An editor with a real view and a spellcheck pass on a fake dictionary. No name lists: spellcheck has none. */
function open(fountain = SCRIPT, engine: FakeEngine = fakeEngine()) {
  const document = parse(fountain);
  const spell = new Spellcheck({ engine, pause: 0 });
  const state = editorStateFor(document, { spellcheck: spell });
  const view: EditorView = new EditorView(window.document.createElement("div"), {
    state,
    dispatchTransaction: (transaction) => view.updateState(view.state.apply(transaction)),
  });
  return { view, spell, engine, document };
}

type Opened = ReturnType<typeof open>;

/** The underlined words, as the writer sees them, in order. */
const underlined = ({ view, spell }: Opened): string[] =>
  spell.issues(view.state).map((issue) => view.state.doc.textBetween(issue.from, issue.to));

/** Where a word's first occurrence in the document starts. */
function find(view: EditorView, text: string, nth = 0): number {
  let seen = 0;
  let found = -1;
  view.state.doc.descendants((node, pos) => {
    if (!node.isText || found >= 0) return;
    let at = node.text!.indexOf(text);
    while (at >= 0) {
      if (seen === nth) {
        found = pos + at;
        return;
      }
      seen += 1;
      at = node.text!.indexOf(text, at + 1);
    }
  });
  if (found < 0) throw new Error(`no "${text}" in the document`);
  return found;
}

describe("off by default", () => {
  it("draws nothing and asks the engine nothing until it is toggled on", async () => {
    const editor = open();
    expect(editor.spell.isOn(editor.view.state)).toBe(false);
    await editor.spell.flush(editor.view);
    // Typing with the pass off costs the engine nothing too.
    editor.view.dispatch(editor.view.state.tr.insertText("xx", find(editor.view, "Goodbye")));
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toEqual([]);
    expect(editor.engine.asked).toEqual([]);
  });

  it("toggles on to underlines and off to none, and the state is not in the file", async () => {
    const editor = open();
    expect(editor.spell.toggle(editor.view)).toBe(true);
    await editor.spell.flush(editor.view);
    expect(underlined(editor).length).toBeGreaterThan(0);

    expect(editor.spell.toggle(editor.view)).toBe(false);
    expect(underlined(editor)).toEqual([]);
    expect(serialise(manuscriptOf(editor.view.state.doc))).toBe(serialise(editor.document));
  });
});

describe("nothing is ever changed in the text", () => {
  it("leaves the document, the model and the file as they were", async () => {
    const editor = open();
    const before = editor.view.state.doc;
    const bytes = exportScreenplay(manuscriptOf(before));

    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor).length).toBeGreaterThan(0);

    // The very same document: a decoration is not a change to it.
    expect(editor.view.state.doc).toBe(before);
    expect(manuscriptOf(editor.view.state.doc)).toEqual(manuscriptOf(before));
    expect(exportScreenplay(manuscriptOf(editor.view.state.doc))).toEqual(bytes);
  });

  it("puts no marker in what is copied", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    const from = find(editor.view, "She walks");
    const to = find(editor.view, "around") + "around".length;
    editor.view.dispatch(
      editor.view.state.tr.setSelection(TextSelection.create(editor.view.state.doc, from, to)),
    );
    expect(underlined(editor)).toContain("kitchne");

    const { dom, text } = editor.view.serializeForClipboard(editor.view.state.selection.content());
    expect(text).toBe("She walks into the kitchne and looks around");
    expect(dom.innerHTML).not.toContain("spell");
  });
});

describe("what is underlined", () => {
  it("underlines a name the dictionary does not know, however often the script uses it", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    const words = underlined(editor);

    // The character and location lists play no part (Noah, 2026-11-22): five
    // MICHAEL cues do not make MICHAEL a word, and a typo of him is one too.
    expect(words.filter((word) => word === "MICHAEL")).toHaveLength(5);
    expect(words).toContain("MICHEAL");
    expect(words.filter((word) => word === "ZORBLAX")).toHaveLength(2);
    expect(words.filter((word) => word === "MARY")).toHaveLength(2);
    // A place's words the dictionary knows are left alone; a misspelt one is not.
    expect(words).not.toContain("KITCHEN");
    expect(words).not.toContain("HOSPITAL");
    expect(words).not.toContain("ROOM");
    expect(words).toContain("KITCHNE");
  });

  it("underlines a misspelt word inside a heading, and offers the dictionary's fix", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);

    const at = find(editor.view, "KITCHNE");
    const issue = editor.spell.issueAt(editor.view.state, at + 2)!;
    expect(issue.word).toBe("KITCHNE");
    expect(issue.verdict).toEqual({ kind: "misspelled" });

    const offered = await editor.spell.suggestionsAt(editor.view.state, at + 2);
    expect(offered).toContainEqual({ text: "KITCHEN" });
  });

  it("fixes a misspelt cue in one undo step", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);

    const at = find(editor.view, "MICHEAL");
    const issue = editor.spell.issueAt(editor.view.state, at)!;
    expect(issue.verdict).toEqual({ kind: "misspelled" });

    const before = editor.view.state.doc;
    editor.spell.replaceWord(editor.view, issue, "MICHAEL");
    expect(editor.view.state.doc.textBetween(issue.from, issue.to)).toBe("MICHAEL");

    // One undo step puts the typo back, whole.
    undo(editor.view.state, editor.view.dispatch);
    expect(editor.view.state.doc.eq(before)).toBe(true);
  });

  it("does not check notes, the boneyard or the title page", async () => {
    const editor = open(
      [
        "Title: Zzyzx",
        "",
        "INT. HALL - DAY",
        "",
        "[[a notte to self]]",
        "",
        "/*",
        "A cutt scene.",
        "*/",
        "",
        "She walks.",
      ].join("\n"),
    );
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toEqual([]);
    expect(editor.engine.asked.flat()).not.toContain("notte");
    expect(editor.engine.asked.flat()).not.toContain("cutt");
    expect(editor.engine.asked.flat()).not.toContain("Zzyzx");
  });

  it("knows the screenplay's own terms, and a name only as the dictionary knows it", async () => {
    const editor = open(
      [
        "INT./EXT. HALL - DAY",
        "",
        "@MICHAEL (V.O.)",
        "Hello.",
        "",
        "@MICHAEL (O.S.)",
        "Hello.",
        "",
        "@MICHAEL (CONT'D)",
        "Hello.",
        "",
        "Michael's dog barks.",
      ].join("\n"),
    );
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    // V.O., O.S., CONT'D and INT./EXT. are never flagged. MICHAEL is not a
    // dictionary word, so each cue and the possessive are, list or no list.
    expect(underlined(editor)).toEqual(["MICHAEL", "MICHAEL", "MICHAEL", "Michael's"]);
  });
});

describe("the custom dictionary", () => {
  it("makes an invented word right, in this project and after a restart", async () => {
    const store: string[] = [];
    const editor = open(SCRIPT, fakeEngine(undefined, store));
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toContain("ZORBLAX");

    await editor.spell.addToDictionary(editor.view, "ZORBLAX");
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).not.toContain("ZORBLAX");
    expect(store).toEqual(["ZORBLAX"]);

    // A restart: a new editor, a new pass, the same stored words.
    const again = open(SCRIPT, fakeEngine(undefined, store));
    again.spell.toggle(again.view);
    await again.spell.flush(again.view);
    expect(underlined(again)).not.toContain("ZORBLAX");
  });
});

describe("rechecking", () => {
  it("sends only words it has not seen, and an edit with seen words sends none", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    const calls = editor.engine.asked.length;
    const lookedUp = editor.spell.spelling.wordsLookedUp;
    expect(lookedUp).toBe(editor.engine.sent());

    // A new sentence out of words already seen: the pass runs and asks nothing.
    editor.view.dispatch(editor.view.state.tr.insertText(" the dog barks", find(editor.view, "loudly") + 6));
    await editor.spell.flush(editor.view);
    expect(editor.engine.asked.length).toBe(calls);
    expect(editor.spell.spelling.wordsLookedUp).toBe(lookedUp);
  });

  it("after an edit in one scene, sends that scene's new word and no other scene's", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    const sentBefore = editor.engine.sent();

    editor.view.dispatch(editor.view.state.tr.insertText(" sloly", find(editor.view, "loudly") + 6));
    await editor.spell.flush(editor.view);

    expect(editor.engine.asked.slice(-1)[0]).toEqual(["sloly"]);
    expect(editor.engine.sent()).toBe(sentBefore + 1);
    expect(underlined(editor)).toContain("sloly");
  });

  it("checks the scene the caret is in first", async () => {
    const editor = open();
    const at = find(editor.view, "She walks");
    editor.view.dispatch(
      editor.view.state.tr.setSelection(TextSelection.create(editor.view.state.doc, at + 2)),
    );
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    // The first thing the engine heard about is the caret's scene.
    expect(editor.engine.asked[0]).toContain("kitchne");
  });

  it("makes a name right only through the dictionary, and redraws without asking about other words", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toContain("MARY");
    const sent = editor.engine.sent();

    await editor.spell.addToDictionary(editor.view, "MARY");
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).not.toContain("MARY");
    expect(underlined(editor)).toContain("MICHAEL");
    // Only MARY, in the case it was seen in, is asked about again.
    expect(editor.engine.sent() - sent).toBeLessThanOrEqual(1);
  });

  it("stops drawing when switched off mid-pass, and a later pass starts clean", async () => {
    const editor = open();
    editor.spell.toggle(editor.view);
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toEqual([]);
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor).length).toBeGreaterThan(0);
  });
});

describe("the census of a pass", () => {
  it("counts what was checked and what was flagged, by kind of element", async () => {
    const editor = open();
    const census = await editor.spell.census(editor.view.state.doc);
    expect(census.checked).toBeGreaterThan(census.distinct);
    expect(census.flagged).toBeGreaterThan(0);
    // A defect that flags every name would show here as flagged ≈ checked.
    expect(census.flagged).toBeLessThan(census.checked / 2);
    // KITCHNE in the heading, `kitchne` in the action, and every cue: none of
    // the names is a dictionary word (MICHAEL ×5, MICHEAL, MARY ×2, ZORBLAX ×2).
    expect(census.flaggedByType["scene-heading"]).toBe(1);
    expect(census.flaggedByType["character"]).toBe(10);
    expect(census.flaggedByType["action"]).toBe(1);
  });
});

/**
 * **Typing must never slow down** (the spec's 16 ms, and Slice 1's 0.07 ms).
 *
 * A script the size of the corpus, with the pass on and drawn. A keystroke maps
 * the underlines through the edit and restarts the pause timer; the engine is
 * not asked. The figure is the whole loop over the keystrokes, the real
 * `EditorView.dispatch` included — jsdom does the DOM work a browser would, so
 * it overstates the cost if anything. Measuring the measurer
 * (`docs/STANDARDS.md`): the two clock reads are inside the loop.
 */
describe("the keystroke budget, with a pass running", () => {
  const BUDGET = 16;
  const KEYSTROKES = 500;

  function script(): string {
    const speech = "She walks into the room and looks around slowly, and the light follows her to the far wall. ";
    const out: string[] = [];
    let bytes = 0;
    for (let scene = 0; bytes < 170_000; scene++) {
      // A misspelling in every scene, so the pass has underlines to carry.
      const text = [
        `INT. ROOM - DAY`,
        "",
        speech.repeat(1 + (scene % 4)).trim() + " sloly",
        "",
        `@SPEAKER ${["ONE", "TWO", "THREE"][scene % 3]}`,
        "(quietly)",
        speech.repeat(2 + (scene % 5)).trim(),
        "",
      ].join("\n");
      out.push(text);
      bytes += text.length + 1;
    }
    return out.join("\n") + "\n";
  }

  it(`stays under ${BUDGET} ms a keystroke, and does not ask the engine`, async () => {
    const editor = open(script(), fakeEngine([...ENGLISH_FOR_BUDGET]));
    editor.view.dispatch(
      editor.view.state.tr.setSelection(
        TextSelection.create(editor.view.state.doc, Math.floor(editor.view.state.doc.content.size / 2)),
      ),
    );
    // A pause long enough that no pass starts inside the loop; the keystroke
    // is what is measured, and the pass is off its path.
    const slow = new Spellcheck({ engine: editor.engine, pause: 60_000 });
    const state = editorStateFor(editor.document, { spellcheck: slow });
    const view = new EditorView(window.document.createElement("div"), {
      state,
      dispatchTransaction: (transaction) => view.updateState(view.state.apply(transaction)),
    });
    const passStarted = performance.now();
    slow.setOn(view, true);
    await slow.flush(view);
    const firstPass = performance.now() - passStarted;
    const underlines = slow.issues(view.state).length;
    expect(underlines).toBeGreaterThan(100);

    const asked = editor.engine.asked.length;
    const caret = Math.floor(view.state.doc.content.size / 2);
    const keystroke = (): void => {
      view.dispatch(view.state.tr.insertText("a", caret));
    };
    for (let index = 0; index < 50; index++) keystroke();

    const samples: number[] = [];
    const from = performance.now();
    for (let index = 0; index < KEYSTROKES; index++) {
      const before = performance.now();
      keystroke();
      samples.push(performance.now() - before);
    }
    const measured = (performance.now() - from) / KEYSTROKES;
    const askedByKeystrokes = editor.engine.asked.length;
    // Off the keystroke path: the pass after the writer pauses, on the edited scene.
    const recheckStarted = performance.now();
    await slow.flush(view);
    const recheck = performance.now() - recheckStarted;
    const sorted = [...samples].sort((a, b) => a - b);
    console.log(
      [
        `first full pass (fake engine, in-process): ${firstPass.toFixed(1)} ms; recheck after a pause: ${recheck.toFixed(1)} ms`,
        `${underlines} underlines drawn, ${view.state.doc.childCount} elements`,
        `keystroke with a pass on, including the measurement: ${measured.toFixed(4)} ms (budget ${BUDGET} ms)`,
        `keystroke samples: median ${sorted[Math.floor(sorted.length / 2)]!.toFixed(4)} ms, ` +
          `worst ${sorted[sorted.length - 1]!.toFixed(4)} ms`,
      ].join("\n  "),
    );

    expect(measured).toBeLessThan(BUDGET);
    // The keystrokes asked the engine nothing, and the underlines are still drawn.
    expect(askedByKeystrokes).toBe(asked);
    expect(slow.issues(view.state).length).toBeGreaterThanOrEqual(underlines);
    slow.setOn(view, false);
    view.destroy();
  });
});

/** Words of the budget script that the dictionary knows (everything but "sloly" and the cue names). */
const ENGLISH_FOR_BUDGET = [
  ...ENGLISH,
  "speaker", "one", "two", "three",
];

/**
 * **One dictionary, heard everywhere at once** (pre-MVP trust fixes,
 * 2026-12-02). A pass keeps the verdicts it has been given, so a word taken
 * out in Settings ▸ Dictionary stayed right on the paper, and one added in
 * Notes stayed wrong there, until the project was opened again. The
 * application's engine is watched (`watchedEngine`) and every pass listens.
 */
describe("the dictionary changed somewhere else", () => {
  it("underlines a word again the moment Settings takes it out, and stops when Settings puts it in", async () => {
    const dictionary = watchedEngine(fakeEngine());
    const editor = open(SCRIPT, dictionary as FakeEngine);
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toContain("kitchne");

    // Settings ▸ Dictionary, adding: the same engine, not this pass.
    await dictionary.addWord("kitchne");
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).not.toContain("kitchne");

    // And taking it out again.
    await dictionary.removeWord("kitchne");
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).toContain("kitchne");
  });

  it("hears a word added by another workspace's pass", async () => {
    const dictionary = watchedEngine(fakeEngine());
    const editor = open(SCRIPT, dictionary as FakeEngine);
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    const notes = plainSpelling(dictionary, () => {});
    await notes.setOn(true, "The kitchne again.");
    expect(notes.misspelt("The kitchne again.").map((word) => word.word)).toEqual(["kitchne"]);

    await notes.addToDictionary("kitchne");
    await editor.spell.flush(editor.view);
    expect(underlined(editor)).not.toContain("kitchne");

    // An Undo of Add to Dictionary on the paper takes it out: Notes hears it too.
    await editor.spell.removeFromDictionary(editor.view, "kitchne");
    await vi.waitFor(() => expect(notes.misspelt("The kitchne again.").map((word) => word.word)).toEqual(["kitchne"]));
    notes.dispose();
  });

  it("stops listening when the paper is taken down", async () => {
    const dictionary = watchedEngine(fakeEngine());
    const editor = open(SCRIPT, dictionary as FakeEngine);
    editor.spell.toggle(editor.view);
    await editor.spell.flush(editor.view);
    editor.view.destroy();
    const asked = editor.engine.asked.length;
    await dictionary.addWord("kitchne");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(editor.engine.asked.length).toBe(asked);
  });
});
