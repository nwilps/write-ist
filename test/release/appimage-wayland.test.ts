/**
 * `scripts/appimage-wayland.sh prepare`: the GTK plugin's AppRun hook, which
 * forced `GDK_BACKEND=x11` on every AppImage, chooses native Wayland when
 * there is a Wayland display and X11 otherwise, and keeps a GDK_BACKEND set
 * before launch. Run here against a plugin shaped as the real one is: the hook
 * is written from a quoted heredoc, so its lines reach the AppImage as written.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "../../scripts/appimage-wayland.sh");

const PLUGIN = `#! /usr/bin/env bash
HOOKFILE="$APPDIR/apprun-hooks/linuxdeploy-plugin-gtk.sh"
cat > "$HOOKFILE" <<\\EOF
#! /usr/bin/env bash
export GTK_THEME="$APPIMAGE_GTK_THEME" # Custom themes are broken
export GDK_BACKEND=x11 # Crash with Wayland backend on Wayland - We tested it without it and ended up with this: https://github.com/tauri-apps/tauri/issues/8541
export XDG_DATA_DIRS="$APPDIR/usr/share:/usr/share:$XDG_DATA_DIRS"
EOF
`;

let cache: string | undefined;
afterEach(() => {
  if (cache !== undefined) rmSync(cache, { recursive: true, force: true });
  cache = undefined;
});

/** A tools folder holding `plugin` as the bundler's cached GTK plugin. */
function toolsWith(plugin: string): { env: NodeJS.ProcessEnv; plugin: string } {
  cache = mkdtempSync(join(tmpdir(), "write-ist-appimage-"));
  mkdirSync(join(cache, "tauri"));
  const path = join(cache, "tauri", "linuxdeploy-plugin-gtk.sh");
  writeFileSync(path, plugin);
  return { env: { ...process.env, XDG_CACHE_HOME: cache }, plugin: path };
}

/** The hook the plugin writes, as the AppImage gets it: the heredoc's lines. */
function hookOf(plugin: string): string {
  const text = readFileSync(plugin, "utf8");
  return text.slice(text.indexOf("<<\\EOF\n") + "<<\\EOF\n".length, text.lastIndexOf("\nEOF"));
}

/** GDK_BACKEND after the hook runs with only `env` set. */
function backendAfter(hook: string, env: Record<string, string>): string {
  return execFileSync("bash", ["-c", `${hook}\nprintf %s "$GDK_BACKEND"`], { env: { PATH: process.env.PATH ?? "", ...env } }).toString();
}

describe.skipIf(process.platform === "win32")("the AppImage chooses Wayland or X11", () => {
  it("replaces the forced X11 line, and only that line", () => {
    const { env, plugin } = toolsWith(PLUGIN);
    execFileSync("bash", [SCRIPT, "prepare"], { env });
    const hook = hookOf(plugin);
    expect(hook).not.toMatch(/^export GDK_BACKEND=x11/m);
    expect(hook).toContain('export GTK_THEME="$APPIMAGE_GTK_THEME"');
    expect(hook).toContain('export XDG_DATA_DIRS="$APPDIR/usr/share:/usr/share:$XDG_DATA_DIRS"');
  });

  it("is Wayland (with X11 behind it) on a Wayland display, X11 otherwise, and keeps a GDK_BACKEND already set", () => {
    const { env, plugin } = toolsWith(PLUGIN);
    execFileSync("bash", [SCRIPT, "prepare"], { env });
    const hook = hookOf(plugin);
    expect(backendAfter(hook, { WAYLAND_DISPLAY: "wayland-1", DISPLAY: ":0" })).toBe("wayland,x11");
    expect(backendAfter(hook, { DISPLAY: ":0" })).toBe("x11");
    expect(backendAfter(hook, {})).toBe("x11");
    expect(backendAfter(hook, { WAYLAND_DISPLAY: "wayland-1", GDK_BACKEND: "x11" })).toBe("x11");
    expect(backendAfter(hook, { DISPLAY: ":0", GDK_BACKEND: "wayland" })).toBe("wayland");
  });

  it("changes a plugin once, however often it runs", () => {
    const { env, plugin } = toolsWith(PLUGIN);
    execFileSync("bash", [SCRIPT, "prepare"], { env });
    const once = readFileSync(plugin, "utf8");
    execFileSync("bash", [SCRIPT, "prepare"], { env });
    expect(readFileSync(plugin, "utf8")).toBe(once);
  });

  it("fails, and says so, when the plugin no longer has the line", () => {
    const { env, plugin } = toolsWith(PLUGIN.replace(/^export GDK_BACKEND=x11.*$/m, ""));
    const run = spawnSync("bash", [SCRIPT, "prepare"], { env });
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("no longer has one 'export GDK_BACKEND=x11' line");
    expect(readFileSync(plugin, "utf8")).not.toContain("Write-ist");
  });
});
