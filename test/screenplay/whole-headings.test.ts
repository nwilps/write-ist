/**
 * **Whole scene headings** (ADR-0046, decided 2026-12-01; fixed 2026-12-02): a
 * standalone scene heading such as `LATER:` — no `INT.` or `EXT.`, and no place
 * — is a heading in its own right. It is off the Location List, still a scene
 * in *Jump to*, and offered whole by autocomplete at the start of a heading,
 * beside `INT.` and `EXT.`, which it never disturbs. `LATER` and `LATER:` behave
 * the same. Other standalone headings the writer has used are read the same
 * way, from the script itself: one that ends with a colon (`MONTAGE:`), or that
 * is only a time of day (`MOMENTS LATER`). A forced heading that names a place
 * (`.KITCHEN`) is still a place.
 *
 * The bug these hold, as ADR-0046 measured it on `main`: `locationName`
 * stripped no prefix and found no time of day in `LATER:` (the colon kept
 * `LATER` from matching), so it went on the Location List, and `INT. LA`
 * offered `LATER: - ` as a place. Invented script; never the writer's.
 */
import { EditorState, TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import { sceneHeadings } from "../../app/src/workspaces/editor/scene-jump.ts";
import { accept, completions, offerAt } from "../../src/screenplay/autocomplete.ts";
import { exportScreenplay, importScreenplay } from "../../src/screenplay/import.ts";
import { NameLists, nameOf, type NameLine } from "../../src/screenplay/names.ts";
import { namesOf } from "../../src/screenplay/names-sync.ts";
import { screenplaySurface } from "../../src/screenplay/surface.ts";

const heading = (text: string): NameLine => ({ type: "scene-heading", text });

/** An invented script: two places, and three standalone headings between them. */
const SCRIPT = [
  "INT. LIGHTHOUSE - NIGHT",
  "",
  "Waves on the rocks.",
  "",
  ".LATER:",
  "",
  "The lamp turns.",
  "",
  "EXT. LANDING - DAY",
  "",
  "Gulls.",
  "",
  ".MOMENTS LATER",
  "",
  "More gulls.",
  "",
  ".MONTAGE:",
  "",
  "Boats, nets, rope.",
  "",
  ".KITCHEN",
  "",
  "A kettle.",
  "",
].join("\n");

const bytes = new TextEncoder().encode(SCRIPT);

describe("a standalone scene heading", () => {
  it.each([
    ["LATER:", "LATER:"],
    ["LATER", "LATER"],
    ["Later:", "LATER:"],
    ["MOMENTS LATER", "MOMENTS LATER"],
    ["MONTAGE:", "MONTAGE:"],
    ["BACK TO SCENE:", "BACK TO SCENE:"],
    ["LATER: #12#", "LATER:"],
  ])("%j names no place: it is a whole scene heading, %j", (text, name) => {
    expect(nameOf(heading(text))).toEqual({ kind: "whole-heading", name });
  });

  it.each([
    ["INT. KITCHEN - DAY", "KITCHEN"],
    ["KITCHEN", "KITCHEN"],
    ["MONTAGE", "MONTAGE"],
    ["EXT. LANDING - LATER", "LANDING"],
  ])("a heading that names a place, %j, is still read as one", (text, name) => {
    expect(nameOf(heading(text))).toEqual({ kind: "location", name });
  });

  it("keeps LATER: off the Location List, and keeps it as a whole scene heading", () => {
    const lists = NameLists.of(["INT. LIGHTHOUSE - NIGHT", "LATER:", "LATER", "EXT. LANDING - DAY"].map(heading));
    expect(lists.list("location")).toEqual(["LANDING", "LIGHTHOUSE"]);
    expect(lists.list("whole-heading")).toEqual(["LATER", "LATER:"]);
  });

  it("reads the invented script's lists: two places and a kitchen; three whole headings", () => {
    const document = importScreenplay(bytes).document;
    const state = screenplaySurface.editing.stateFor(document, {} as never);
    const lists = namesOf(state.doc);
    expect(lists.list("location")).toEqual(["KITCHEN", "LANDING", "LIGHTHOUSE"]);
    expect(lists.list("whole-heading")).toEqual(["LATER:", "MOMENTS LATER", "MONTAGE:"]);
  });

  it("is still a scene in Jump to, as written", () => {
    const document = importScreenplay(bytes).document;
    const state = screenplaySurface.editing.stateFor(document, {} as never);
    const scenes = sceneHeadings(state.doc, screenplaySurface.jumpTo.startsRange).map((scene) => scene.text);
    expect(scenes).toEqual(["INT. LIGHTHOUSE - NIGHT", "LATER:", "EXT. LANDING - DAY", "MOMENTS LATER", "MONTAGE:", "KITCHEN"]);
  });

  it("goes back to the disk byte for byte", () => {
    expect(new TextDecoder().decode(exportScreenplay(importScreenplay(bytes).document))).toBe(SCRIPT);
  });
});

describe("autocomplete with whole scene headings", () => {
  const lists = NameLists.of(["INT. LIGHTHOUSE - NIGHT", "EXT. LANDING - DAY", "LATER:", "MOMENTS LATER"].map(heading));

  it("never offers LATER: as a place", () => {
    expect(completions("scene-heading", "INT. LA", lists)).toEqual({ piece: "location", start: 5, choices: ["LANDING - "] });
    expect(completions("scene-heading", "INT. LAT", lists)).toBeUndefined();
  });

  it("offers it whole at the start of a heading", () => {
    expect(completions("scene-heading", "LA", lists)).toEqual({ piece: "heading", start: 0, choices: ["LATER:"] });
    expect(completions("scene-heading", "mo", lists)).toEqual({ piece: "heading", start: 0, choices: ["MOMENTS LATER"] });
  });

  it("offers it beside INT. and EXT., which come first, and never disturbs them", () => {
    const withI = NameLists.of(["INT. LIGHTHOUSE - NIGHT", "INTERCUT:"].map(heading));
    expect(completions("scene-heading", "I", withI)?.choices).toEqual(["INT. ", "INT./EXT. ", "I/E. "]);
    expect(completions("scene-heading", "INTE", withI)).toEqual({ piece: "heading", start: 0, choices: ["INTERCUT:"] });
    expect(completions("scene-heading", "E", lists)?.choices.slice(0, 2)).toEqual(["EXT. ", "EXT./INT. "]);
  });

  it("offers nothing once it is typed, with its colon or without", () => {
    expect(completions("scene-heading", "LATER:", lists)).toBeUndefined();
    expect(completions("scene-heading", "LATER", lists)).toBeUndefined();
  });

  it("writes it as it stands when accepted", () => {
    const document = importScreenplay(new TextEncoder().encode(".LA\n")).document;
    let state = screenplaySurface.editing.stateFor(document, {} as never) as EditorState;
    state = state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)));
    const offer = offerAt(state, lists)!;
    expect(offer).toMatchObject({ piece: "heading", choices: ["LATER:"] });
    const after = state.apply(accept(state, { ...offer, selected: 0 }));
    const line = after.doc.lastChild!;
    expect([line.attrs["type"], line.textContent]).toEqual(["scene-heading", "LATER:"]);
    // Saved as the forced heading it is, and read back as one.
    const saved = new TextDecoder().decode(exportScreenplay(screenplaySurface.editing.manuscriptOf(after.doc)));
    expect(saved).toBe(".LATER:\n");
  });
});
