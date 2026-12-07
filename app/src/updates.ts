/**
 * Updates, **only when the writer asks**: Settings ▸ General ▸ About's Check
 * for Updates and Update Write-ist.
 *
 * Write-ist never contacts the update server on its own. Nothing here runs at
 * launch, on a timer or in the background; making the store calls nothing at
 * all. The one state is in Rust (`src-tauri/src/updates.rs`), reached through
 * four commands of the application's own, so the webview is given none of the
 * updater plugin's permissions. `update_status` only reads that state; only
 * `check` and `update` below go online, and only from a click.
 *
 * `main.ts` makes the one store and hands it to every Settings dialog, so a
 * dialog closed and opened again shows where things stand.
 */
import { invoke } from "@tauri-apps/api/core";
import { message } from "../../src/message.ts";

/** What `updates.rs` says (`Status`). */
export interface UpdateStatus {
  /** This copy's version. */
  readonly current: string;
  readonly state: "unchecked" | "checking" | "up-to-date" | "available" | "downloading" | "ready" | "installing" | "failed";
  /** The newer version, once a check has found one. */
  readonly version?: string;
  /** How much of it has arrived, while downloading, when the server says how big it is. */
  readonly percent?: number;
  /** Which step failed, when `state` is `failed`. */
  readonly failed?: "check" | "download" | "install";
  /** Whether this copy can replace itself: not a `.deb`, and not a build that was never bundled. */
  readonly installable: boolean;
}

/** The updater, as the store reaches it: `tauriUpdater`, or a fake in the tests. */
export interface UpdaterClient {
  /** Reads only; never goes online. */
  readonly status: () => Promise<UpdateStatus>;
  readonly check: () => Promise<UpdateStatus>;
  /** Fetch the update found, unless it is already fetched. */
  readonly download: () => Promise<UpdateStatus>;
  /** Install what was fetched and restart into it. Does not come back when it works. */
  readonly install: () => Promise<void>;
}

export const tauriUpdater: UpdaterClient = {
  status: () => invoke<UpdateStatus>("update_status"),
  check: () => invoke<UpdateStatus>("update_check"),
  download: () => invoke<UpdateStatus>("update_download"),
  install: () => invoke<void>("update_install"),
};

/** The state as the About group draws it: Rust's, and the one step that is the webview's own. */
export interface UpdatesView {
  /** None until the first read comes back. */
  readonly status: UpdateStatus | undefined;
  /** The writer's work is being saved before the restart. */
  readonly saving: boolean;
  /** Why the restart did not happen, in the writer's words, when it did not. */
  readonly trouble: string | undefined;
}

export interface Updates {
  readonly view: () => UpdatesView;
  /** Hear every change. Answers how to stop. */
  readonly listen: (heard: () => void) => () => void;
  /** Read where things stand. Never goes online. */
  readonly refresh: () => Promise<void>;
  /** Check for Updates. */
  readonly check: () => Promise<void>;
  /** Update Write-ist: fetch if needed, save the writer's work, then install and restart. */
  readonly update: () => Promise<void>;
}

export interface UpdatesOptions {
  readonly client: UpdaterClient;
  /**
   * Save the writer's work and close the project, as Quit does. Resolves to
   * words for the writer when it could not, and then nothing is installed.
   */
  readonly saveFirst: () => Promise<string | undefined>;
  /** The install failed after the work was saved: put the window right. */
  readonly installFailed?: (why: string) => void;
  /** How often the download's progress is read, in milliseconds. */
  readonly pollEvery?: number;
}

/** Whether Update Write-ist can be used now. */
export function canUpdate(view: UpdatesView): boolean {
  const status = view.status;
  if (status === undefined || !status.installable || view.saving || status.version === undefined) return false;
  return status.state === "available" || status.state === "ready" || status.state === "failed";
}

export function createUpdates(options: UpdatesOptions): Updates {
  let view: UpdatesView = { status: undefined, saving: false, trouble: undefined };
  const listeners = new Set<() => void>();
  const stateNow = (): UpdateStatus["state"] | undefined => view.status?.state;
  const set = (next: Partial<UpdatesView>): void => {
    view = { ...view, ...next };
    for (const heard of listeners) heard();
  };
  /** Ask Rust; a refusal is said as the state Rust is in after it. */
  const ask = async (step: () => Promise<UpdateStatus>): Promise<void> => {
    try {
      set({ status: await step() });
    } catch {
      set({ status: await options.client.status().catch(() => view.status) });
    }
  };

  return {
    view: () => view,
    listen: (heard) => {
      listeners.add(heard);
      return () => void listeners.delete(heard);
    },
    refresh: () => ask(options.client.status),
    check: async () => {
      if (view.saving) return;
      set({ trouble: undefined, ...(view.status === undefined ? {} : { status: { ...view.status, state: "checking" } }) });
      await ask(options.client.check);
    },
    update: async () => {
      if (!canUpdate(view)) return;
      set({ trouble: undefined });
      if (view.status?.state !== "ready") {
        // Progress is read while the download runs; the download answers when it is done.
        let fetching = true;
        const reading = setInterval(() => void options.client.status().then((status) => {
          if (fetching && status.state === "downloading") set({ status });
        }, () => {}), options.pollEvery ?? 250);
        set({ status: { ...view.status!, state: "downloading" } });
        try {
          await ask(options.client.download);
        } finally {
          fetching = false;
          clearInterval(reading);
        }
        // Read again: the download has changed it.
        if (stateNow() !== "ready") return;
      }
      set({ saving: true });
      let wrong: string | undefined;
      try {
        wrong = await options.saveFirst();
      } catch (error) {
        wrong = `Your work could not be saved, so Write-ist has not restarted. ${message(error)}`;
      }
      if (wrong !== undefined) {
        set({ saving: false, trouble: wrong });
        return;
      }
      set({ saving: false, status: { ...view.status!, state: "installing" } });
      try {
        await options.client.install();
      } catch (error) {
        await ask(options.client.status);
        options.installFailed?.(message(error));
      }
    },
  };
}

/** The line beside Check for Updates. Empty until the writer has checked. */
export function checkLine(view: UpdatesView): string {
  const status = view.status;
  if (status === undefined) return "";
  if (status.state === "checking") return "Checking…";
  if (status.state === "up-to-date") return "You're up to date";
  if (status.state === "failed" && status.failed === "check" && status.version === undefined) {
    return "Couldn't check just now. Are you online?";
  }
  if (status.version !== undefined) return `Version ${status.version} is available`;
  return "";
}

/** The line beside Update Write-ist. */
export function updateLine(view: UpdatesView): string {
  const status = view.status;
  if (view.trouble !== undefined) return view.trouble;
  if (view.saving) return "Saving your work…";
  if (status === undefined) return "";
  if (!status.installable) {
    return status.version === undefined
      ? "This copy is updated from the releases page"
      : "Download the new version from the releases page";
  }
  switch (status.state) {
    case "downloading":
      return status.percent === undefined ? "Downloading…" : `Downloading… ${status.percent}%`;
    case "installing":
      return "Installing, then restarting…";
    case "ready":
      return `Downloaded. Saves your work and restarts in version ${status.version}`;
    case "failed":
      if (status.failed === "download") return "Couldn't download the update. Try again in a moment.";
      if (status.failed === "install") return "Couldn't install the update. Your work is saved.";
      break;
  }
  return status.version === undefined
    ? "Saves your work and restarts in the new version"
    : `Saves your work and restarts in version ${status.version}`;
}
