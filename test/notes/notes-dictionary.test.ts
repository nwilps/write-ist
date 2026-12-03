/**
 * **Notes hears the dictionary change, wherever it changed** (pre-MVP trust
 * fixes, 2026-12-02): a word Settings ▸ Dictionary takes out is underlined
 * in a note again at once, and one it puts in stops being. Notes' pass is
 * `plainSpelling`, over the application's one watched engine.
 */
import { describe, expect, it, vi } from "vitest";
import { plainSpelling, watchedEngine } from "../../src/spelling/plain.ts";
import { fakeEngine } from "../support/spell-engine.ts";

const TEXT = "Ferry at night, the zorblax hums.";
const flagged = (pass: ReturnType<typeof plainSpelling>) => pass.misspelt(TEXT).map((found) => found.word);

describe("a note's spellcheck, when the dictionary changes elsewhere", () => {
  it("follows Settings adding and taking out a word, without the note being typed in", async () => {
    const dictionary = watchedEngine(fakeEngine(["ferry", "at", "night", "the", "hums"]));
    let redrawn = 0;
    const pass = plainSpelling(dictionary, () => (redrawn += 1));
    await pass.setOn(true, TEXT);
    expect(flagged(pass)).toEqual(["zorblax"]);

    const before = redrawn;
    await dictionary.addWord("zorblax");
    await vi.waitFor(() => expect(flagged(pass)).toEqual([]));
    expect(redrawn).toBeGreaterThan(before);

    await dictionary.removeWord("zorblax");
    await vi.waitFor(() => expect(flagged(pass)).toEqual(["zorblax"]));
    pass.dispose();
  });

  it("asks nothing once the note is closed", async () => {
    const engine = fakeEngine(["ferry"]);
    const dictionary = watchedEngine(engine);
    const pass = plainSpelling(dictionary, () => {});
    await pass.setOn(true, TEXT);
    pass.dispose();
    const asked = engine.asked.length;
    await dictionary.addWord("zorblax");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(engine.asked.length).toBe(asked);
  });
});
