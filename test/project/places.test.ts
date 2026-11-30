/**
 * The Editor's caret in each draft, in the one place store (ADR-0045, amended
 * 2026-11-30): `workspace-places.txt` in app data, under the Editor's id, one
 * item for each draft's file. The older `places.txt`, the Editor's own file
 * until then, is read while the store holds no line of the Editor's, and is
 * never written; and the toolbox's earlier `places` call reads and writes the
 * same places.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { editorPlacesIn } from "../../src/project/places.ts";
import {
  EARLIER_PLACES_FILE,
  openWorkspacePlaces,
  parseEarlierPlaces,
  WORKSPACE_PLACES_FILE,
} from "../../src/project/workspace-places.ts";
import { caretPlaceFrom, type CaretPlace } from "../../src/screenplay/caret-place.ts";
import { nodeFilesystem, temporaryDirectory } from "../support/node-filesystem.ts";

const kitchen: CaretPlace = { element: 2, offset: 11, elements: 40 };
const harbour: CaretPlace = { element: 0, offset: 0, elements: 4 };

let temporary: { path: string; remove: () => void };
beforeEach(() => {
  temporary = temporaryDirectory();
  mkdirSync(temporary.path, { recursive: true });
});
afterEach(() => temporary.remove());

const earlierFile = () => join(temporary.path, EARLIER_PLACES_FILE);
const storeFile = () => join(temporary.path, WORKSPACE_PLACES_FILE);

describe("the Editor's older places.txt", () => {
  it("reads as the Editor's places: the trunk's line, which names no file, as manuscript.fountain", () => {
    const places = parseEarlierPlaces("id-kitchen\t2\t11\t40\nid-kitchen\t0\t0\t4\tdrafts/1.fountain\nid-kitchen\t1\t3\t40\tmanuscript 2a.fountain\n")!;
    expect([...places.keys()]).toEqual([
      'id-kitchen\teditor\t"manuscript.fountain"',
      'id-kitchen\teditor\t"drafts/1.fountain"',
      'id-kitchen\teditor\t"manuscript 2a.fountain"',
    ]);
    expect([...places.values()][0]).toEqual(kitchen);
  });

  it("will not read a broken line", () => {
    expect(parseEarlierPlaces("")).toEqual(new Map());
    expect(parseEarlierPlaces("id-kitchen\t2\t11\n")).toBeUndefined();
    expect(parseEarlierPlaces("id-kitchen\tnope\t11\t40\n")).toBeUndefined();
    expect(parseEarlierPlaces("id-kitchen\t2\t11\t40\t\n")).toBeUndefined();
    expect(parseEarlierPlaces("id-kitchen\t2\t11\t40\tdrafts/1.fountain\tmore\n")).toBeUndefined();
  });

  it("is read through the one store until the Editor keeps a place there, which carries every line across; it is never written", async () => {
    writeFileSync(earlierFile(), "id-kitchen\t2\t11\t40\nid-harbour\t0\t0\t4\n");
    const before = readFileSync(earlierFile());
    const store = openWorkspacePlaces(nodeFilesystem, temporary.path);
    // The old line is the trunk's open draft.
    expect(caretPlaceFrom(await store.recall("id-kitchen", "editor", "manuscript.fountain"))).toEqual(kitchen);
    // A draft the caret was never in has no place: it is not given the trunk's.
    expect(await store.recall("id-kitchen", "editor", "drafts/1.fountain")).toBeUndefined();
    // Not anyone else's: the older file is only ever the Editor's.
    expect(await store.recall("id-kitchen", "notes", "manuscript.fountain")).toBeUndefined();

    // Notes keeping a place carries the Editor's across too, as they are.
    await store.remember("id-kitchen", "notes", { open: 0 });
    await store.remember("id-kitchen", "editor", { ...harbour }, "drafts/1.fountain");
    expect(readFileSync(storeFile(), "utf8").split("\n").filter(Boolean).sort()).toEqual([
      'id-harbour\teditor\t"manuscript.fountain"\telement=0\toffset=0\telements=4',
      'id-kitchen\teditor\t"drafts/1.fountain"\telement=0\toffset=0\telements=4',
      'id-kitchen\teditor\t"manuscript.fountain"\telement=2\toffset=11\telements=40',
      "id-kitchen\tnotes\topen=0",
    ]);
    expect(readFileSync(earlierFile())).toEqual(before);

    // From then on the store alone is read: a line added to the old file later is not.
    writeFileSync(earlierFile(), "id-kitchen\t9\t9\t40\nid-later\t1\t1\t4\n");
    expect(caretPlaceFrom(await store.recall("id-kitchen", "editor", "manuscript.fountain"))).toEqual(kitchen);
    expect(await store.recall("id-later", "editor", "manuscript.fountain")).toBeUndefined();
  });

  it("is passed over when it will not read, and the store still keeps places", async () => {
    writeFileSync(earlierFile(), "this is not a list of places\n");
    const before = readFileSync(earlierFile());
    const store = openWorkspacePlaces(nodeFilesystem, temporary.path);
    expect(await store.recall("id-kitchen", "editor", "manuscript.fountain")).toBeUndefined();
    await store.remember("id-kitchen", "editor", { ...kitchen }, "manuscript.fountain");
    expect(caretPlaceFrom(await store.recall("id-kitchen", "editor", "manuscript.fountain"))).toEqual(kitchen);
    expect(readFileSync(earlierFile())).toEqual(before);
  });
});

describe("the toolbox's earlier places call", () => {
  it("reads and writes the Editor's places in the one store, the trunk's when no file is said", async () => {
    const store = openWorkspacePlaces(nodeFilesystem, temporary.path);
    const places = editorPlacesIn(store, "editor");
    await places.remember("id-kitchen", kitchen);
    await places.remember("id-kitchen", harbour, "drafts/1.fountain");
    expect(await places.recall("id-kitchen")).toEqual(kitchen);
    expect(await places.recall("id-kitchen", "manuscript.fountain")).toEqual(kitchen);
    expect(await places.recall("id-kitchen", "drafts/1.fountain")).toEqual(harbour);
    expect(await places.recall("id-missing")).toBeUndefined();
    expect(caretPlaceFrom(await store.recall("id-kitchen", "editor", "drafts/1.fountain"))).toEqual(harbour);
    // One store: no places.txt is made.
    expect(existsSync(earlierFile())).toBe(false);
  });

  it("answers nothing when the store will not read, and leaves it untouched", async () => {
    writeFileSync(storeFile(), "this is not a list of places\n");
    const before = readFileSync(storeFile());
    const places = editorPlacesIn(openWorkspacePlaces(nodeFilesystem, temporary.path), "editor");
    expect(await places.recall("id-kitchen")).toBeUndefined();
    await expect(places.remember("id-kitchen", kitchen)).rejects.toThrow(/places/i);
    expect(readFileSync(storeFile())).toEqual(before);
  });
});

describe("a caret place as the store gives it back (caret-place.ts)", () => {
  it("is three whole numbers, or not one at all", () => {
    expect(caretPlaceFrom({ element: 2, offset: 11, elements: 40 })).toEqual(kitchen);
    expect(caretPlaceFrom(undefined)).toBeUndefined();
    expect(caretPlaceFrom({ element: 2, offset: 11 })).toBeUndefined();
    expect(caretPlaceFrom({ element: "2", offset: 11, elements: 40 })).toBeUndefined();
    expect(caretPlaceFrom({ element: -1, offset: 11, elements: 40 })).toBeUndefined();
  });
});
