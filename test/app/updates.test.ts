/**
 * Updates, only when the writer asks: Settings ▸ General ▸ About, and the one
 * store behind it (`app/src/updates.ts`).
 *
 * The updater is a fake that keeps a log of every call, so the tests can say
 * not only what the About group shows but that **nothing reached the update
 * server without a click**: making the store, opening Settings and showing
 * General's About make no check, no download and no install. What the fake
 * stands in for is Rust's state (`src-tauri/src/updates.rs`, with its own tests).
 */
// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { openSettingsDialog, type SettingsDialogOptions } from "../../app/src/screens/settings.ts";
import { createUpdates, type UpdateStatus, type UpdaterClient, type Updates } from "../../app/src/updates.ts";
import { DEFAULT_SETTINGS } from "../../src/settings/settings.ts";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};

/**
 * The updater, faked as Rust's state behaves: what the next check finds, and
 * whether this copy can replace itself. `asksForPassword` is a `.deb` with
 * `pkexec`; `passwordNotGiven` is that password box cancelled, after which
 * Rust leaves the update to the releases page. `calls` is every call, in order.
 */
function fakeUpdater({
  finds = undefined as string | undefined,
  installable = true,
  asksForPassword = false,
  passwordNotGiven = false,
  checkFails = false,
  downloadFails = false,
  downloaded = false,
  progress = [] as number[],
} = {}) {
  const calls: string[] = [];
  let status: UpdateStatus = { current: "0.1.0", state: "unchecked", installable, ...(asksForPassword ? { asksForPassword } : {}) };
  let found: string | undefined;
  let fetched = false;
  const set = (next: Partial<UpdateStatus> & Pick<UpdateStatus, "state">): UpdateStatus => {
    const { version: _v, percent: _p, failed: _f, ...rest } = status;
    status = { ...rest, ...(found === undefined ? {} : { version: found }), ...next };
    return status;
  };
  if (downloaded && finds !== undefined) {
    found = finds;
    fetched = true;
    set({ state: "ready" });
  }
  const client: UpdaterClient = {
    status: vi.fn(async () => {
      calls.push("status");
      return status;
    }),
    check: vi.fn(async () => {
      calls.push("check");
      if (checkFails) return set({ state: "failed", failed: "check" });
      found = finds;
      return set({ state: finds === undefined ? "up-to-date" : fetched ? "ready" : "available" });
    }),
    download: vi.fn(async () => {
      calls.push("download");
      if (found === undefined) throw new Error("There is no update to install.");
      if (fetched) return status;
      for (const percent of progress) {
        set({ state: "downloading", percent });
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      if (downloadFails) return set({ state: "failed", failed: "download" });
      fetched = true;
      return set({ state: "ready" });
    }),
    install: vi.fn(async () => {
      calls.push("install");
      if (passwordNotGiven) {
        const { asksForPassword: _a, ...rest } = status;
        status = { ...rest, installable: false };
        set({ state: "failed", failed: "install" });
        throw new Error("The password was not entered. You can download the new version from the releases page.");
      }
      set({ state: "installing" });
    }),
  };
  return { client, calls, networked: () => calls.filter((call) => call !== "status") };
}

function openWith(updates: Updates | undefined, overrides: Partial<SettingsDialogOptions> = {}) {
  const into = document.createElement("div");
  document.body.append(into);
  return openSettingsDialog(into, {
    settings: () => DEFAULT_SETTINGS,
    change: async () => undefined,
    shortcuts: { commands: [], reserved: [] },
    dictionary: { words: async () => [], add: async () => true, remove: async () => true },
    graveyard: { list: async () => [], recover: async () => undefined, exile: async () => undefined },
    workspaces: [],
    closed: () => {},
    ...(updates === undefined ? {} : { updates }),
    ...overrides,
  });
}

const about = (modal: HTMLElement) => modal.querySelector<HTMLElement>('[aria-label="About Write-ist"]')!;
const button = (modal: HTMLElement, label: string) =>
  [...about(modal).querySelectorAll<HTMLButtonElement>("button")].find((each) => each.textContent!.includes(label))!;
const lines = (modal: HTMLElement) =>
  [...about(modal).querySelectorAll('[role="status"]')].map((line) => line.textContent);

describe("no update check without a click", () => {
  it("makes no call at all when the store is made, as `main.ts` makes it at launch", () => {
    const updater = fakeUpdater({ finds: "0.1.1" });
    createUpdates({ client: updater.client, saveFirst: async () => undefined });
    expect(updater.calls).toEqual([]);
  });

  it("opening Settings, and General's About with it, only reads where things stand", async () => {
    const updater = fakeUpdater({ finds: "0.1.1" });
    const updates = createUpdates({ client: updater.client, saveFirst: async () => undefined });
    const modal = openWith(updates);
    await settle();
    expect(about(modal)).not.toBeNull();
    expect(updater.networked()).toEqual([]);
    expect(updater.client.check).not.toHaveBeenCalled();
    expect(updater.client.download).not.toHaveBeenCalled();
    expect(updater.client.install).not.toHaveBeenCalled();
    // Closed and opened again: still nothing.
    modal.close();
    openWith(updates);
    await settle();
    expect(updater.networked()).toEqual([]);
  });

  it("checks once per click on Check for Updates, and never by itself", async () => {
    vi.useFakeTimers();
    const updater = fakeUpdater();
    const updates = createUpdates({ client: updater.client, saveFirst: async () => undefined });
    const modal = openWith(updates);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(updater.networked()).toEqual([]);
    button(modal, "Check for Updates").click();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(updater.networked()).toEqual(["check"]);
  });
});

describe("Settings ▸ General ▸ About", () => {
  it("is the first group in General: About, then Author, Goals and Appearance", async () => {
    const modal = openWith(createUpdates({ client: fakeUpdater().client, saveFirst: async () => undefined }));
    const panel = modal.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!;
    expect([...panel.querySelectorAll(".settings__subheading")].map((heading) => heading.textContent)).toEqual([
      "About",
      "Author",
      "Goals",
      "Appearance",
    ]);
    // Right from the section list steps onto Check for Updates, the first thing in it.
    (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(button(modal, "Check for Updates"));
  });

  it("has no About group when no store is given", () => {
    const modal = openWith(undefined);
    expect(about(modal)).toBeNull();
  });

  it("shows the version the app reports, and Update unavailable before any check", async () => {
    const modal = openWith(createUpdates({ client: fakeUpdater().client, saveFirst: async () => undefined }));
    await settle();
    expect(about(modal).querySelector(".settings__row-name")!.textContent).toBe("Write-ist 0.1.0");
    expect(button(modal, "Check for Updates").disabled).toBe(false);
    expect(button(modal, "Update Write-ist").disabled).toBe(true);
    expect(lines(modal)).toEqual(["", "Saves your work and restarts in the new version"]);
  });

  it("says You're up to date, and keeps Update unavailable", async () => {
    const modal = openWith(createUpdates({ client: fakeUpdater().client, saveFirst: async () => undefined }));
    button(modal, "Check for Updates").click();
    await settle();
    expect(lines(modal)[0]).toBe("You're up to date");
    expect(button(modal, "Update Write-ist").disabled).toBe(true);
  });

  it("says which version is available, and offers Update", async () => {
    const modal = openWith(createUpdates({ client: fakeUpdater({ finds: "0.1.1" }).client, saveFirst: async () => undefined }));
    button(modal, "Check for Updates").click();
    await settle();
    expect(lines(modal)).toEqual(["Version 0.1.1 is available", "Saves your work and restarts in version 0.1.1"]);
    expect(button(modal, "Update Write-ist").disabled).toBe(false);
  });

  it("says calmly, in place, when it could not check", async () => {
    const modal = openWith(createUpdates({ client: fakeUpdater({ checkFails: true }).client, saveFirst: async () => undefined }));
    button(modal, "Check for Updates").click();
    await settle();
    expect(lines(modal)[0]).toBe("Couldn't check just now. Are you online?");
    expect(button(modal, "Update Write-ist").disabled).toBe(true);
    // No trouble panel, no toast: only the line.
    expect(document.querySelector(".trouble")).toBeNull();
  });

  it("shows the download's progress in the line beside Update", async () => {
    const updater = fakeUpdater({ finds: "0.1.1", progress: [10, 60] });
    const updates = createUpdates({ client: updater.client, saveFirst: async () => "stop here", pollEvery: 1 });
    const modal = openWith(updates);
    button(modal, "Check for Updates").click();
    await settle();
    const seen: string[] = [];
    updates.listen(() => seen.push(lines(modal)[1]!));
    button(modal, "Update Write-ist").click();
    // The fake download steps on real timers: wait for its last step to be
    // said, not for a time a busy runner might not keep to.
    await vi.waitFor(() => expect(seen).toContain("Downloading… 60%"));
    expect(seen).toContain("Downloading…");
    // Busy while it runs: neither button can be pressed twice.
    expect(updater.calls.filter((call) => call === "download")).toHaveLength(1);
  });

  it("saves the writer's work first, and only then installs and restarts", async () => {
    const order: string[] = [];
    const updater = fakeUpdater({ finds: "0.1.1" });
    const updates = createUpdates({
      client: updater.client,
      saveFirst: async () => {
        order.push(`save (after ${updater.networked().join(", ")})`);
        return undefined;
      },
    });
    const modal = openWith(updates);
    button(modal, "Check for Updates").click();
    await settle();
    button(modal, "Update Write-ist").click();
    await settle();
    expect(order).toEqual(["save (after check, download)"]);
    expect(updater.networked()).toEqual(["check", "download", "install"]);
    expect(lines(modal)[1]).toBe("Installing, then restarting…");
  });

  it("does not restart when the work could not be saved, and says so in place", async () => {
    const updater = fakeUpdater({ finds: "0.1.1" });
    const updates = createUpdates({
      client: updater.client,
      saveFirst: async () => "Your work could not be saved, so Write-ist has not restarted.",
    });
    const modal = openWith(updates);
    button(modal, "Check for Updates").click();
    await settle();
    button(modal, "Update Write-ist").click();
    await settle();
    expect(updater.client.install).not.toHaveBeenCalled();
    expect(lines(modal)[1]).toBe("Your work could not be saved, so Write-ist has not restarted.");
    // Ready for another try once the trouble is put right.
    expect(button(modal, "Update Write-ist").disabled).toBe(false);
  });

  it("restarts into an update already downloaded without downloading it again", async () => {
    const updater = fakeUpdater({ finds: "0.1.1", downloaded: true });
    const saveFirst = vi.fn(async () => undefined);
    const modal = openWith(createUpdates({ client: updater.client, saveFirst }));
    await settle();
    expect(lines(modal)[1]).toBe("Downloaded. Saves your work and restarts in version 0.1.1");
    button(modal, "Update Write-ist").click();
    await settle();
    expect(updater.client.download).not.toHaveBeenCalled();
    expect(saveFirst).toHaveBeenCalledOnce();
    expect(updater.networked()).toEqual(["install"]);
  });

  it("says when the download failed, and lets Update try again", async () => {
    const modal = openWith(createUpdates({ client: fakeUpdater({ finds: "0.1.1", downloadFails: true }).client, saveFirst: async () => undefined }));
    button(modal, "Check for Updates").click();
    await settle();
    button(modal, "Update Write-ist").click();
    await settle();
    expect(lines(modal)[1]).toBe("Couldn't download the update. Try again in a moment.");
    expect(button(modal, "Update Write-ist").disabled).toBe(false);
  });

  it("on a copy that cannot replace itself (an .rpm, or a .deb with no pkexec), says where the new version is and never offers Update", async () => {
    const updater = fakeUpdater({ finds: "0.1.1", installable: false });
    const modal = openWith(createUpdates({ client: updater.client, saveFirst: async () => undefined }));
    await settle();
    expect(lines(modal)[1]).toBe("This copy is updated from the releases page");
    button(modal, "Check for Updates").click();
    await settle();
    expect(lines(modal)).toEqual(["Version 0.1.1 is available", "Download the new version from the releases page"]);
    const update = button(modal, "Update Write-ist");
    expect(update.disabled).toBe(true);
    update.click();
    await settle();
    expect(updater.networked()).toEqual(["check"]);
  });

  it("on a .deb, says before the click that the computer will ask for the password", async () => {
    const updater = fakeUpdater({ finds: "0.1.1", asksForPassword: true });
    const order: string[] = [];
    const modal = openWith(createUpdates({
      client: updater.client,
      saveFirst: async () => {
        order.push(`save (after ${updater.networked().join(", ")})`);
        return undefined;
      },
    }));
    button(modal, "Check for Updates").click();
    await settle();
    expect(lines(modal)).toEqual([
      "Version 0.1.1 is available",
      "Saves your work, then your computer will ask for your password to finish the update",
    ]);
    expect(button(modal, "Update Write-ist").disabled).toBe(false);
    button(modal, "Update Write-ist").click();
    await settle();
    expect(order).toEqual(["save (after check, download)"]);
    expect(updater.networked()).toEqual(["check", "download", "install"]);
    expect(lines(modal)[1]).toBe("Your computer is asking for your password to finish the update…");
  });

  it("on a .deb already downloaded, still says the password will be asked for", async () => {
    const modal = openWith(createUpdates({
      client: fakeUpdater({ finds: "0.1.1", downloaded: true, asksForPassword: true }).client,
      saveFirst: async () => undefined,
    }));
    await settle();
    expect(lines(modal)[1]).toBe("Downloaded. Saves your work, then your computer will ask for your password to finish the update");
  });

  it("on a .deb whose password was not given, offers only the releases page from then on", async () => {
    const updater = fakeUpdater({ finds: "0.1.1", asksForPassword: true, passwordNotGiven: true });
    const installFailed = vi.fn();
    const modal = openWith(createUpdates({ client: updater.client, saveFirst: async () => undefined, installFailed }));
    button(modal, "Check for Updates").click();
    await settle();
    button(modal, "Update Write-ist").click();
    await settle();
    expect(installFailed).toHaveBeenCalledWith(
      "The password was not entered. You can download the new version from the releases page.",
    );
    expect(lines(modal)[1]).toBe("Download the new version from the releases page");
    const update = button(modal, "Update Write-ist");
    expect(update.disabled).toBe(true);
    update.click();
    await settle();
    expect(updater.networked()).toEqual(["check", "download", "install"]);
  });

  it("tells the window when the install failed after the work was saved", async () => {
    const updater = fakeUpdater({ finds: "0.1.1" });
    (updater.client.install as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("The disk is full."));
    const installFailed = vi.fn();
    const modal = openWith(createUpdates({ client: updater.client, saveFirst: async () => undefined, installFailed }));
    button(modal, "Check for Updates").click();
    await settle();
    button(modal, "Update Write-ist").click();
    await settle();
    expect(installFailed).toHaveBeenCalledWith("The disk is full.");
  });
});
