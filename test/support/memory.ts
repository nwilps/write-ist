/**
 * Place memory for a test that mounts a workspace with a context of its own
 * rather than through the shell: it recalls the one place it is given (none
 * when it is given none), and keeps nothing.
 */
import type { Toolbox } from "../../app/src/shell/workspace.ts";
import type { WorkspacePlace, WorkspacePlaces } from "../../src/project/workspace-places.ts";

export function forgetfulMemory(recalled?: WorkspacePlace): Toolbox["memory"] {
  return {
    recall: async () => recalled,
    remember: async () => true,
    forget: async () => {},
    openedAt: () => {},
    moved: () => {},
    keep: async () => {},
    stop: () => {},
  };
}

/** A place store for the shell, answering `recalled` for every place asked of it and keeping nothing. */
export function forgetfulPlaces(recalled?: WorkspacePlace): WorkspacePlaces {
  return { recall: async () => recalled, remember: async () => {}, forget: async () => {} };
}
