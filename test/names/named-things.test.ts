/**
 * The toolbox's named things (`src/names/named-things.ts`, ADR-0046): lists of
 * any kinds a caller declares, assuming nothing of a name's shape, and the
 * names file written for those kinds. The screenplay's two kinds are tested
 * where they are read (`test/screenplay/names.test.ts`, the names file's own
 * tests); here a caller declares three, one of them nothing like a person or a
 * place.
 */
import { describe, expect, it } from "vitest";
import { NamedThings, parseByHand, serialiseByHand, type NamedKind } from "../../src/names/named-things.ts";

type Kind = "creature" | "ship" | "chapter";
const KINDS: readonly NamedKind<Kind>[] = [
  { id: "creature", heading: "creatures", removedHeading: "removed creatures" },
  { id: "ship", heading: "ships", removedHeading: "removed ships", olderRemovedHeadings: ["sunk ships"] },
  { id: "chapter", heading: "chapters", removedHeading: "removed chapters" },
];
const ids = KINDS.map((kind) => kind.id);

describe("named things, of kinds the caller declares", () => {
  it("counts what it is fed, under each kind, and offers by prefix in capitals", () => {
    const things = NamedThings.ofEntries(ids, [
      { kind: "creature", name: "Kraken" },
      { kind: "ship", name: "the  Nautilus" },
      { kind: "chapter", name: "LATER:" },
      { kind: "creature", name: "KRAKEN" },
    ]);
    expect(things.list("creature")).toEqual(["KRAKEN"]);
    expect(things.uses("creature", "kraken")).toBe(2);
    expect(things.list("ship")).toEqual(["THE NAUTILUS"]);
    // No shape is assumed: a name that is only punctuation and a word is a name.
    expect(things.list("chapter")).toEqual(["LATER:"]);
    expect(things.startingWith("ship", "the n")).toEqual(["THE NAUTILUS"]);
  });

  it("keeps a name removed by hand off its list until it is typed again, and one added by hand on it", () => {
    const things = NamedThings.ofEntries(ids, [{ kind: "ship", name: "Nautilus" }], { added: { creature: ["Selkie"] }, removed: { ship: ["Nautilus"] } });
    expect(things.list("ship")).toEqual([]);
    expect(things.list("creature")).toEqual(["SELKIE"]);
    expect(things.typed("ship", "nautilus")).toBe(true);
    expect(things.list("ship")).toEqual(["NAUTILUS"]);
    expect(things.remove("creature", "Selkie")).toBe(true);
    expect(things.list("creature")).toEqual([]);
  });

  it("writes the names file in the order the kinds are declared, and reads it back, older headings as removed", () => {
    const text = serialiseByHand(KINDS, {
      creature: ["selkie"],
      ship: [],
      chapter: ["prologue", "Epilogue"],
      removed: { creature: [], ship: ["Nautilus"], chapter: [] },
    });
    expect(text).toBe("creatures\n  SELKIE\nchapters\n  EPILOGUE\n  PROLOGUE\nremoved ships\n  NAUTILUS\n");
    expect(parseByHand(KINDS, text)).toEqual({
      creature: ["SELKIE"],
      ship: [],
      chapter: ["EPILOGUE", "PROLOGUE"],
      removed: { creature: [], ship: ["NAUTILUS"], chapter: [] },
    });
    expect(parseByHand(KINDS, "sunk ships\n  ARGO\t3\nwhales\n  MOBY\n")).toEqual({
      creature: [],
      ship: [],
      chapter: [],
      removed: { creature: [], ship: ["ARGO"], chapter: [] },
    });
  });
});
