/**
 * `places`, one of the toolbox's earlier calls (ADR-0045): where the writer
 * left the caret in each of a project's drafts, by the draft's file — the
 * trunk's open draft when none is said.
 *
 * **Not a store of its own any more** (ADR-0045, amended 2026-11-30). Until
 * then the Editor kept its caret here, in `places.txt`, while every other
 * workspace kept its place in `workspace-places.txt`: two stores, written
 * twice. Now there is one (`workspace-places.ts`), and the Editor reaches it
 * as every workspace does, through `toolbox.memory`, each draft an item named
 * by its file. This call is kept only because it is part of toolbox version 1
 * and removing it would raise the version: it reads and writes the same
 * places, under the Editor's id. Nothing in Write-ist calls it.
 */
import { caretPlaceFrom, type CaretPlace } from "../screenplay/caret-place.ts";
import { MANUSCRIPT_FILE } from "./bundle.ts";
import type { WorkspacePlaces } from "./workspace-places.ts";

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

/** The Editor's places in the one store, as the earlier call answered them. `workspaceId` is the Editor's. */
export function editorPlacesIn(store: WorkspacePlaces, workspaceId: string): Places {
  return {
    recall: async (projectId, file = MANUSCRIPT_FILE) => caretPlaceFrom(await store.recall(projectId, workspaceId, file)),
    remember: (projectId, place, file = MANUSCRIPT_FILE) =>
      store.remember(projectId, workspaceId, { element: place.element, offset: place.offset, elements: place.elements }, file),
  };
}
