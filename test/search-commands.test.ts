/**
 * Search commands, the rule (`src/search-commands.ts`, 2026-12-05): which box
 * starts with a command and which is plain text, and how a name with spaces is
 * read off the front of the rest — the longest on the list, else the first
 * word — and offered while it is typed.
 */
import { describe, expect, it } from "vitest";
import { commandTyped, nameRead, namesOffered, type SearchCommand } from "../src/search-commands.ts";
import { completions } from "../src/screenplay/autocomplete.ts";
import type { NameLists } from "../src/screenplay/names.ts";
import { MOST_OFFERED, normaliseName } from "../src/names/named-things.ts";

const nothing = () => ({ total: 0, matches: [] });
const COMMANDS: readonly SearchCommand[] = ["pg", "cm", "ac", "di", "sc", "by"].map((prefix) => ({ prefix, label: prefix, find: nothing }));
const prefixOf = (text: string): string | undefined => commandTyped(text, COMMANDS)?.command.prefix;

describe("a command at the start of the box", () => {
  it("is a prefix on the list and a colon, the rest searched with its spaces dropped from the front", () => {
    expect(commandTyped("ac: the lamp", COMMANDS)).toMatchObject({ command: { prefix: "ac" }, rest: "the lamp" });
    expect(commandTyped("pg:23", COMMANDS)).toMatchObject({ command: { prefix: "pg" }, rest: "23" });
    expect(commandTyped("by:   MARGO LANE lamp", COMMANDS)?.rest).toBe("MARGO LANE lamp");
    // Typed in capitals, it is the same command.
    expect(prefixOf("AC: lamp")).toBe("ac");
    expect(prefixOf("Di: hello")).toBe("di");
  });

  it("is plain text otherwise: an unknown prefix, a colon later in the words, a space before it", () => {
    for (const plain of ["Note: this", "NOTE: the lamp", "zz: lamp", "ch: one", "a: lamp", "lamp ac: x", " ac: lamp", "ac lamp", "ac;lamp", "12: noon", ""]) {
      expect(prefixOf(plain), plain).toBeUndefined();
    }
  });
});

describe("a name read off the front", () => {
  const CAST = ["MARGO", "MARGO LANE", "THE FERRYMAN", "TOBIAS"];

  it("is the longest name on the list the words begin with, whole words only", () => {
    expect(nameRead("MARGO LANE the lamp", CAST)).toEqual({ name: "MARGO LANE", query: "the lamp", known: true });
    expect(nameRead("margo lane the lamp", CAST)).toEqual({ name: "MARGO LANE", query: "the lamp", known: true });
    expect(nameRead("MARGO the lamp", CAST)).toEqual({ name: "MARGO", query: "the lamp", known: true });
    expect(nameRead("the ferryman  waits  here", CAST)).toEqual({ name: "THE FERRYMAN", query: "waits here", known: true });
    // MARGOT is not MARGO: a name ends at a space.
    expect(nameRead("MARGOT lamp", CAST)).toEqual({ name: "MARGOT", query: "lamp", known: false });
  });

  it("is the name alone when nothing follows it", () => {
    expect(nameRead("TOBIAS", CAST)).toEqual({ name: "TOBIAS", query: "", known: true });
    expect(nameRead("  ", CAST)).toEqual({ name: "", query: "", known: false });
  });

  it("falls back to the first word when no name on the list fits, so a cue taken off the list is still found", () => {
    expect(nameRead("ZED the lamp", CAST)).toEqual({ name: "ZED", query: "the lamp", known: false });
    expect(nameRead("ZED", [])).toEqual({ name: "ZED", query: "", known: false });
  });

  it("is offered while it is typed: the names it begins, until it is finished", () => {
    expect(namesOffered("MAR", CAST)).toEqual(["MARGO", "MARGO LANE"]);
    expect(namesOffered("margo", CAST)).toEqual(["MARGO LANE"]);
    expect(namesOffered("margo l", CAST)).toEqual(["MARGO LANE"]);
    expect(namesOffered("MARGO LANE", CAST)).toEqual([]);
    expect(namesOffered("MAR ", CAST)).toEqual([]);
    // A space ends the name: the words searched for come next.
    expect(namesOffered("margo ", CAST)).toEqual([]);
    expect(namesOffered("", CAST)).toEqual([]);
    expect(namesOffered("Q", CAST)).toEqual([]);
  });

  /** Noah's retest (2026-12-05): `by:` offers as a cue on the paper does. */
  it("offers the best three in the list's order, the names a cue being typed on the paper is offered", () => {
    const crowd = ["MAE", "MARA", "MARGO", "MARGO LANE", "MARTA", "TOBIAS"];
    expect(MOST_OFFERED).toBe(3);
    expect(namesOffered("ma", crowd)).toEqual(["MAE", "MARA", "MARGO"]);
    expect(namesOffered("mar", crowd)).toEqual(["MARA", "MARGO", "MARGO LANE"]);
    expect(namesOffered("marg", crowd)).toEqual(["MARGO", "MARGO LANE"]);
    expect(namesOffered("t", crowd)).toEqual(["TOBIAS"]);
    // The paper's offer for a cue, by the same rule over the same list.
    const lists = { startingWith: (_kind: string, prefix: string) => crowd.filter((name) => name.startsWith(normaliseName(prefix))) } as unknown as NameLists;
    for (const typed of ["ma", "mar", "marg", "margo", "margo l", "MARGO LANE", "t", "q"]) {
      expect(namesOffered(typed, crowd), typed).toEqual(completions("character", typed, lists)?.choices ?? []);
    }
  });
});
