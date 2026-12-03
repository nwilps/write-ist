/**
 * @vitest-environment jsdom
 *
 * **The key timing log writes timing, never text** (2026-12-02;
 * `src/editing/key-timing.ts`). A diagnostic Noah runs on his own machine and
 * sends back: whatever he types while it is on, not a character of it, and
 * not a word of the script, may reach the file.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { keyLogNote, keyLogOn, nameOf, startKeyTiming } from "../../src/editing/key-timing.ts";

describe("the key timing log", () => {
  afterAll(() => vi.useRealTimers());

  it("is off until it is started", () => {
    expect(keyLogOn()).toBe(false);
  });

  it("names the keys that type nothing, and no other", () => {
    for (const named of ["Backspace", "Enter", "ArrowLeft", "Shift", "F5", "Delete"]) expect(nameOf(named)).toBe(named);
    for (const typed of ["a", "Q", "é", "é", "ß", "😀", "Dead", "Process", " ", "1", "あ"]) expect(nameOf(typed)).toBe("char");
  });

  it("writes when each key and input came, and nothing of what was typed", () => {
    vi.useFakeTimers();
    const written: string[] = [];
    startKeyTiming((lines) => written.push(lines));
    expect(keyLogOn()).toBe(true);

    const paper = document.body.appendChild(document.createElement("div"));
    const secret = "Rosebud";
    for (const key of [...secret, "é", "Backspace"]) {
      const down = new KeyboardEvent("keydown", { key, code: key === "Backspace" ? "Backspace" : "KeyR", bubbles: true, repeat: key === "Backspace" });
      paper.dispatchEvent(down);
      if (key === "Backspace") keyLogNote(down, { repeat: true, dropped: "pace" });
      paper.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data: key, bubbles: true }));
      paper.dispatchEvent(new KeyboardEvent("keyup", { key, code: down.code, bubbles: true }));
    }
    vi.advanceTimersByTime(1000);

    const file = written.join("");
    const lines = file.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines.filter((line) => line["type"] === "keydown")).toHaveLength(secret.length + 2);
    for (const letter of new Set([...secret.toLowerCase(), ..."é"])) expect(file.toLowerCase()).not.toContain(`"${letter}"`);
    expect(file).not.toContain(secret);
    expect(file).not.toContain("KeyR");
    expect(lines.some((line) => line["key"] === "Backspace" && line["dropped"] === true && line["held"] === true && line["why"] === "pace")).toBe(true);
    // Whether a key is the one before it, never which: the same "KeyR" each time, and its name nowhere.
    expect(lines.filter((line) => line["type"] === "keydown" && line["sameKey"] === true).length).toBeGreaterThan(0);
    expect(lines.filter((line) => line["inputType"] === "insertText")).toHaveLength(secret.length + 2);
    for (const line of lines) {
      expect(Object.keys(line).every((field) => ["type", "key", "repeat", "ts", "at", "lag", "wall", "cost", "dropped", "why", "held", "sameKey", "codeKnown", "composing", "process", "shifted", "inputType"].includes(field))).toBe(true);
    }
  });
});
