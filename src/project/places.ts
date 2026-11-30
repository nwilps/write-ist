/**
 * Where the writer left the caret in each project, and in each of its drafts,
 * so reopening one puts them back there.
 *
 * **Not the writer's work, and not in the bundle.** The manuscript and the
 * marker are the writer's files (ADR-0020); a caret is the application's
 * memory of a session. So it lives above every bundle, in `appLocalDataDir()`
 * beside the ledger (ADR-0016), keyed by the project's id (ADR-0015) — the id
 * says *which* project, so a project renamed or moved keeps its place.
 *
 * Format: one line per draft's file, tab-separated, in plain sight:
 *
 *   <projectId>\t<element>\t<offset>\t<elements>\t<file>
 *
 * **The trunk's open draft (`manuscript.fountain`) has no fifth field**
 * (amended 2026-11-29): its line is the one-place-per-project line written
 * before drafts, so an older file reads as every project's place in its trunk,
 * and a file holding only those is still one an older Write-ist reads. Any
 * other file — a branch's open draft, `manuscript 2a.fountain`, or a locked
 * draft the writer has read, `drafts/1.fountain` — is named in the fifth.
 * A draft the caret has never been in has no line.
 *
 * Written whole, through the port's temp-flush-rename (ADR-0008 rule 5).
 * **A file that will not read is never written over** (ADR-0008 rule 3): it
 * may hold every other project's place, so the caret simply starts at the top
 * of the script and the file is left for whoever looks at it. Losing a place
 * costs the writer a scroll, never a word.
 */
import type { CaretPlace } from "../screenplay/caret-place.ts";
import { MANUSCRIPT_FILE } from "./bundle.ts";
import type { Filesystem } from "./filesystem.ts";
import { join } from "./filesystem.ts";

/** The file's name inside `appLocalDataDir()`. */
export const PLACES_FILE = "places.txt";

export interface Places {
  /**
   * The place remembered in one of a project's drafts — its file in the
   * bundle, the trunk's open draft when not said — or `undefined` when there
   * is none or it cannot be read.
   */
  recall(projectId: string, file?: string): Promise<CaretPlace | undefined>;
  /** Remember a place in one of a project's drafts. Rejects, writing nothing, when the file there will not read. */
  remember(projectId: string, place: CaretPlace, file?: string): Promise<void>;
}

/** A line's key: the project's id, and the draft's file unless it is the trunk's. */
const keyOf = (projectId: string, file: string = MANUSCRIPT_FILE): string =>
  file === MANUSCRIPT_FILE ? projectId : `${projectId}\t${file}`;

export function openPlaces(filesystem: Filesystem, directory: string): Places {
  const path = join(directory, PLACES_FILE);
  // One write at a time, so two quick ones cannot each read the file before
  // the other has written it.
  let queue: Promise<unknown> = Promise.resolve();

  /** Every place on disk; an empty map when there is no file yet. Rejects when it will not read. */
  async function read(): Promise<Map<string, CaretPlace>> {
    if (!(await filesystem.exists(path))) return new Map();
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await filesystem.readFile(path));
    const places = parsePlaces(text);
    if (places === undefined) throw new Error(`${PLACES_FILE} is not a list of places Write-ist can read.`);
    return places;
  }

  return {
    async recall(projectId, file) {
      try {
        return (await read()).get(keyOf(projectId, file));
      } catch {
        return undefined;
      }
    },
    remember(projectId, place, file) {
      const write = queue.then(async () => {
        const places = await read();
        places.set(keyOf(projectId, file), place);
        await filesystem.createDirectory(directory);
        await filesystem.writeFile(path, new TextEncoder().encode(serialisePlaces(places)));
      });
      queue = write.catch(() => {});
      return write;
    },
  };
}

const COUNT = /^\d+$/;

/**
 * The places a file holds, or `undefined` when any line is not one. Keyed by
 * the project's id alone for the trunk's open draft, and by the id, a tab and
 * the file for any other.
 */
export function parsePlaces(text: string): Map<string, CaretPlace> | undefined {
  const places = new Map<string, CaretPlace>();
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const fields = line.split("\t");
    if (fields.length !== 4 && fields.length !== 5) return undefined;
    const [id, element, offset, elements, file] = fields as [string, string, string, string, string | undefined];
    if (id === "" || file === "" || ![element, offset, elements].every((field) => COUNT.test(field))) return undefined;
    places.set(keyOf(id, file), { element: Number(element), offset: Number(offset), elements: Number(elements) });
  }
  return places;
}

export function serialisePlaces(places: ReadonlyMap<string, CaretPlace>): string {
  return [...places]
    .map(([key, place]) => {
      const [id, file] = key.split("\t") as [string, string | undefined];
      return `${id}\t${place.element}\t${place.offset}\t${place.elements}${file === undefined ? "" : `\t${file}`}\n`;
    })
    .join("");
}
