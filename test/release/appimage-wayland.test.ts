/**
 * `scripts/appimage-wayland.sh`: the changes to the bundler's tools that the
 * Linux AppImage is built with, and the check of the AppImage built.
 *
 * - The GTK plugin's AppRun hook, which forced `GDK_BACKEND=x11` on every
 *   AppImage, chooses native Wayland when there is a Wayland display and X11
 *   otherwise, and keeps a GDK_BACKEND set before launch.
 * - The hook's GIO_EXTRA_MODULES, the AppImage's own modules only, has the
 *   system's after them (their dconf backend is how GTK reads the desktop's
 *   text size), then any the writer set.
 * - The appimage plugin, which packs the AppDir, is wrapped so that the AppDir's
 *   libwayland-* are gone before it is packed (and so before it is signed).
 *
 * Run here against a plugin shaped as the real one is, and run as it is: the
 * hook is written from a quoted heredoc and then from unquoted ones, so the
 * hook tested is the one the plugin writes.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(import.meta.dirname, "../../scripts/appimage-wayland.sh");
const SYSTEM_GIO = "/usr/lib/gio/modules:/usr/lib/x86_64-linux-gnu/gio/modules:/usr/lib64/gio/modules";

const GIO_LINE = 'export GIO_EXTRA_MODULES="\\$APPDIR/${gio_extras_dir#"$APPDIR"/}"';

const PLUGIN = `#! /usr/bin/env bash
HOOKSDIR="$APPDIR/apprun-hooks"
HOOKFILE="$HOOKSDIR/linuxdeploy-plugin-gtk.sh"
mkdir -p "$HOOKSDIR"
cat > "$HOOKFILE" <<\\EOF
#! /usr/bin/env bash
export APPDIR="\${APPDIR:-"$(dirname "$(realpath "$0")")"}" # Workaround to run extracted AppImage
export GTK_THEME="$APPIMAGE_GTK_THEME" # Custom themes are broken
export GDK_BACKEND=x11 # Crash with Wayland backend on Wayland - We tested it without it and ended up with this: https://github.com/tauri-apps/tauri/issues/8541
export XDG_DATA_DIRS="$APPDIR/usr/share:/usr/share:$XDG_DATA_DIRS" # g_get_system_data_dirs() from GLib
EOF
glib_schemasdir="/usr/share/glib-2.0/schemas"
cat >> "$HOOKFILE" <<EOF
export GSETTINGS_SCHEMA_DIR="\\$APPDIR/$glib_schemasdir"
EOF
gio_extras_dir="$APPDIR/usr/lib/x86_64-linux-gnu/gio/modules"
cat >> "$HOOKFILE" <<EOF
${GIO_LINE}
EOF
`;

/** The real appimage plugin, as far as the wrapper can tell: it says what it was asked and what the AppDir held. */
const PACKER = `#!/usr/bin/env bash
echo "packed $*"
for a in "$@"; do [ -d "$a/usr/lib" ] && ls "$a/usr/lib"; done
exit 0
`;

let temp: string[] = [];
afterEach(() => {
  for (const t of temp) rmSync(t, { recursive: true, force: true });
  temp = [];
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "write-ist-appimage-"));
  temp.push(dir);
  return dir;
}

function executable(path: string, text: string): void {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
}

/** A tools folder holding `plugin` as the bundler's cached GTK plugin, and an appimage plugin. */
function toolsWith(plugin: string): { env: NodeJS.ProcessEnv; plugin: string; tools: string } {
  const cache = tempDir();
  const tools = join(cache, "tauri");
  mkdirSync(tools);
  const path = join(tools, "linuxdeploy-plugin-gtk.sh");
  writeFileSync(path, plugin);
  executable(join(tools, "linuxdeploy-plugin-appimage.AppImage"), PACKER);
  return { env: { ...process.env, XDG_CACHE_HOME: cache }, plugin: path, tools };
}

/** The hook the plugin writes into an AppDir, as the AppImage gets it. */
function hookOf(plugin: string): string {
  const appdir = tempDir();
  execFileSync("bash", [plugin], { env: { PATH: process.env.PATH ?? "", APPDIR: appdir } });
  return readFileSync(join(appdir, "apprun-hooks", "linuxdeploy-plugin-gtk.sh"), "utf8");
}

/** A variable after the hook runs with only `env` set. */
function after(hook: string, name: string, env: Record<string, string>): string {
  return execFileSync("bash", ["-c", `${hook}\nprintf %s "$${name}"`], { env: { PATH: process.env.PATH ?? "", ...env } }).toString();
}

const backendAfter = (hook: string, env: Record<string, string>) => after(hook, "GDK_BACKEND", env);

function prepared(): { env: NodeJS.ProcessEnv; plugin: string; tools: string } {
  const tools = toolsWith(PLUGIN);
  execFileSync("bash", [SCRIPT, "prepare"], { env: tools.env });
  return tools;
}

describe.skipIf(process.platform === "win32")("the AppImage chooses Wayland or X11", () => {
  it("replaces the forced X11 line, and only that line", () => {
    const hook = hookOf(prepared().plugin);
    expect(hook).not.toMatch(/^export GDK_BACKEND=x11/m);
    expect(hook).toContain('export GTK_THEME="$APPIMAGE_GTK_THEME"');
    expect(hook).toContain('export XDG_DATA_DIRS="$APPDIR/usr/share:/usr/share:$XDG_DATA_DIRS"');
  });

  it("is Wayland (with X11 behind it) on a Wayland display, X11 otherwise, and keeps a GDK_BACKEND already set", () => {
    const hook = hookOf(prepared().plugin);
    expect(backendAfter(hook, { WAYLAND_DISPLAY: "wayland-1", DISPLAY: ":0" })).toBe("wayland,x11");
    expect(backendAfter(hook, { DISPLAY: ":0" })).toBe("x11");
    expect(backendAfter(hook, {})).toBe("x11");
    expect(backendAfter(hook, { WAYLAND_DISPLAY: "wayland-1", GDK_BACKEND: "x11" })).toBe("x11");
    expect(backendAfter(hook, { DISPLAY: ":0", GDK_BACKEND: "wayland" })).toBe("wayland");
  });

  it("changes the tools once, however often it runs", () => {
    const { env, plugin, tools } = prepared();
    const packer = join(tools, "linuxdeploy-plugin-appimage.AppImage");
    const once = [readFileSync(plugin, "utf8"), readFileSync(packer, "utf8")];
    execFileSync("bash", [SCRIPT, "prepare"], { env });
    expect([readFileSync(plugin, "utf8"), readFileSync(packer, "utf8")]).toEqual(once);
    expect(readFileSync(join(tools, "write-ist", "linuxdeploy-plugin-appimage.AppImage"), "utf8")).toBe(PACKER);
  });

  it("fails, and says so, when the plugin no longer has the line", () => {
    const { env, plugin } = toolsWith(PLUGIN.replace(/^export GDK_BACKEND=x11.*$/m, ""));
    const run = spawnSync("bash", [SCRIPT, "prepare"], { env });
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("no longer has one 'export GDK_BACKEND=x11' line");
    expect(readFileSync(plugin, "utf8")).not.toContain("Write-ist");
  });
});

describe.skipIf(process.platform === "win32")("the AppImage reads the desktop's settings", () => {
  it("puts the system's GIO modules after the AppImage's own, and any set before launch after those", () => {
    const hook = hookOf(prepared().plugin);
    const own = "/appdir/usr/lib/x86_64-linux-gnu/gio/modules";
    expect(after(hook, "GIO_EXTRA_MODULES", { APPDIR: "/appdir" })).toBe(`${own}:${SYSTEM_GIO}`);
    expect(after(hook, "GIO_EXTRA_MODULES", { APPDIR: "/appdir", GIO_EXTRA_MODULES: "/mine" })).toBe(`${own}:${SYSTEM_GIO}:/mine`);
  });

  it("leaves the schemas as they were: the AppImage's first, the system's through XDG_DATA_DIRS", () => {
    const hook = hookOf(prepared().plugin);
    expect(after(hook, "GSETTINGS_SCHEMA_DIR", { APPDIR: "/appdir" })).toBe("/appdir//usr/share/glib-2.0/schemas");
    expect(after(hook, "XDG_DATA_DIRS", { APPDIR: "/appdir" }).split(":")).toContain("/usr/share");
  });

  it("fails, and says so, when the plugin's GIO_EXTRA_MODULES line has changed", () => {
    const { env } = toolsWith(PLUGIN.replace(GIO_LINE, 'export GIO_EXTRA_MODULES="\\$APPDIR/usr/lib/gio"'));
    const run = spawnSync("bash", [SCRIPT, "prepare"], { env });
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("cannot add the system's GIO modules");
  });

  it("fails when the line is there twice", () => {
    const { env } = toolsWith(PLUGIN.replace(GIO_LINE, `${GIO_LINE}\n${GIO_LINE}`));
    const run = spawnSync("bash", [SCRIPT, "prepare"], { env });
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("(found 2)");
  });
});

describe.skipIf(process.platform === "win32")("the AppImage bundles no libwayland", () => {
  function appdirWith(libs: string[]): string {
    const appdir = tempDir();
    mkdirSync(join(appdir, "usr", "lib"), { recursive: true });
    for (const lib of libs) writeFileSync(join(appdir, "usr", "lib", lib), "");
    return appdir;
  }

  it("takes libwayland-* out of the AppDir before the real plugin packs it", () => {
    const { tools } = prepared();
    const libs = ["libwayland-client.so.0", "libwayland-cursor.so.0", "libwayland-egl.so.1", "libwayland-server.so.0", "libgtk-3.so.0"];
    const appdir = appdirWith(libs);
    const out = execFileSync(join(tools, "linuxdeploy-plugin-appimage.AppImage"), ["--appdir", appdir]).toString();
    expect(readdirSync(join(appdir, "usr", "lib"))).toEqual(["libgtk-3.so.0"]);
    // The real plugin was asked the same, and the AppDir it saw had no libwayland.
    expect(out).toContain(`packed --appdir ${appdir}\nlibgtk-3.so.0`);
    expect(out).not.toMatch(/^libwayland/m);
  });

  it("passes anything else to the real plugin untouched", () => {
    const { tools } = prepared();
    const out = execFileSync(join(tools, "linuxdeploy-plugin-appimage.AppImage"), ["--plugin-type"]).toString();
    expect(out).toBe("packed --plugin-type\n");
  });
});

describe.skipIf(process.platform === "win32")("the check of the AppImage built", () => {
  /** A stand-in AppImage: `--appimage-extract` writes `hook` and `libs` into squashfs-root. */
  function appimageWith(hook: string, libs: string[]): string {
    const dir = tempDir();
    const tree = join(dir, "tree");
    mkdirSync(join(tree, "apprun-hooks"), { recursive: true });
    mkdirSync(join(tree, "usr", "lib"), { recursive: true });
    writeFileSync(join(tree, "apprun-hooks", "linuxdeploy-plugin-gtk.sh"), hook);
    for (const lib of libs) writeFileSync(join(tree, "usr", "lib", lib), "");
    const appimage = join(dir, "Write-ist.AppImage");
    executable(appimage, `#!/usr/bin/env bash\n[ "$1" = --appimage-extract ] && cp -r '${tree}' squashfs-root\n`);
    return appimage;
  }

  const check = (appimage: string) => spawnSync("bash", [SCRIPT, "check", appimage]);

  it("passes an AppImage built with the changed tools", () => {
    const run = check(appimageWith(hookOf(prepared().plugin), ["libgtk-3.so.0"]));
    expect(run.stderr.toString()).not.toContain("::error::");
    expect(run.status).toBe(0);
    expect(run.stdout.toString()).toContain("no libwayland bundled");
  });

  it("fails one that still bundles libwayland", () => {
    const run = check(appimageWith(hookOf(prepared().plugin), ["libgtk-3.so.0", "libwayland-client.so.0"]));
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("still bundles usr/lib/libwayland-client.so.0");
  });

  it("fails one whose hook has only the AppImage's own GIO modules", () => {
    const { env, plugin } = toolsWith(PLUGIN);
    execFileSync("bash", [SCRIPT, "prepare"], { env });
    const hook = hookOf(plugin).replace(/^# Write-ist: the system's GIO modules.*\n.*$/m, 'export GIO_EXTRA_MODULES="$APPDIR/usr/lib/x86_64-linux-gnu/gio/modules"');
    const run = check(appimageWith(hook, []));
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("does not add the system's GIO modules");
  });

  it("fails one whose hook still forces X11", () => {
    const appdir = tempDir();
    execFileSync("bash", ["-c", PLUGIN], { env: { PATH: process.env.PATH ?? "", APPDIR: appdir } });
    const hook = readFileSync(join(appdir, "apprun-hooks", "linuxdeploy-plugin-gtk.sh"), "utf8");
    const run = check(appimageWith(hook, []));
    expect(run.status).toBe(1);
    expect(run.stderr.toString()).toContain("still forces X11");
  });
});
