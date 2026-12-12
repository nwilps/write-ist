# Releasing Write-ist

How a new version of Write-ist gets built and put on GitHub, and how copies people already have
get it. The machine does the building (`.github/workflows/release.yml`); you do four things by hand:
add two secrets once, set the version, push a tag, and publish the draft.

## Updates are only ever by hand

**Write-ist never contacts the update server unless the writer clicks a button.** It does not
check when it starts, in the background, or on a timer, and there are no silent updates. Updates
happen only from **Settings ▸ General ▸ About**:

- **Check for Updates** asks GitHub now and says, beside the button, "You're up to date" or
  "Version 0.1.1 is available" (or, offline, "Couldn't check just now. Are you online?").
- **Update Write-ist** can be pressed only once a newer version has been found. It downloads the
  update (showing a percentage), **saves the writer's work the way Quit does**, installs, and
  restarts in the new version. If the work cannot be saved, it does not restart, and says so.

The update server is this repository's latest published release, its `latest.json`. Each update
is signed, and Write-ist installs only what the signing key signed.

## 1. Add the two secrets (once)

On GitHub: the repository's **Settings ▸ Secrets and variables ▸ Actions ▸ New repository
secret**. Add both, named exactly:

| Name | Value |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | The whole contents of `/workspace/secrets/write-ist-updater.key`, pasted unchanged (it is one long line). |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | The contents of `/workspace/secrets/write-ist-updater.password`. |

The public half, `write-ist-updater.key.pub`, is already in `src-tauri/tauri.conf.json`.

**Keep a copy of the key file and the password somewhere safe, such as a password manager.** If
either is lost, copies already installed can never be updated again: a new key means everyone
downloads the next version by hand. Never commit them or paste them anywhere but the secret.

Without either secret the workflow stops before building, with a red line such as:

> The secret TAURI_SIGNING_PRIVATE_KEY is missing. Add it under Settings > Secrets and variables > Actions; see docs/RELEASING.md, step 1.

## 2. Set the version

Pick the version (for example `0.1.1`) and put it in all three places:

- `package.json` (`"version"`), then run `npm install` so `package-lock.json` follows;
- `src-tauri/tauri.conf.json` (`"version"`);
- `src-tauri/Cargo.toml` (`version` under `[package]`), then `cargo build` in `src-tauri` so
  `Cargo.lock` follows.

In `CHANGELOG.md`, put the lines under **Unreleased** under a heading for the new version, and
leave **Unreleased** empty.

`npm test` fails if the three disagree (`test/version.test.ts`). Merge that to `main` through a
pull request as usual.

## 3. Tag and push

On an up-to-date `main`:

```sh
git tag v0.1.0
git push origin v0.1.0
```

The tag must be `v` and the version. If it is not, the workflow stops with
"The tag … does not match the app's version …".

## 4. Check the draft

Watch **Actions ▸ Release**. When the three builds are green, open **Releases**: there is a
**draft** named "Write-ist v0.1.0". Check it has:

- Linux: a `.deb` and an `.AppImage` (with its `.sig`);
- Windows: a `…-setup.exe` (with its `.sig`);
- macOS: a `.dmg`, and an `.app.tar.gz` (with its `.sig`) for updates;
- `latest.json`.

Write the release notes in the draft.

## 5. Publish

Press **Publish release**. From then on, a writer who clicks Check for Updates sees the new
version.

## How updating works on each system

- **Linux, AppImage:** Update Write-ist replaces the AppImage file and restarts.
- **Linux, `.deb`:** Update Write-ist installs the new `.deb` (the `linux-x86_64-deb` entry in
  `latest.json`) through the package manager, so the computer asks for its password. Before the
  click, the line beside the button says "Saves your work, then your computer will ask for your
  password to finish the update". Write-ist downloads the package and checks its signature through
  the updater plugin, then runs `pkexec dpkg -i` on it itself, and restarts in the new version.
  - It does **not** use the plugin's own `.deb` install. When `pkexec` is cancelled or missing, that
    falls back to a zenity or kdialog password box whose password it hands to `sudo -S`, then to
    `sudo` in a terminal, and nothing in the plugin turns that off (tauri-plugin-updater 2.12.0,
    `try_install_with_privileges`; plugins-workspace issue #3595). Write-ist never sees the
    password.
  - **Cancel** in the password box (`pkexec` exits 126), no password box to ask with or a refused
    password (127), or `dpkg` failing: nothing is installed, the work is already saved, and Home
    says why. For the rest of that run Update Write-ist stays unavailable and the line beside it
    says "Download the new version from the releases page". The next launch offers the update
    again.
  - A computer with no `pkexec` or no `dpkg` on `PATH` is never offered Update Write-ist: the
    line says "Download the new version from the releases page", and the new `.deb` is installed
    over the old one by hand, as before.
- **Linux, `.rpm`, and builds that were never bundled** (`npm run app`): updated by hand from the
  releases page.
- **Windows:** Update Write-ist runs the new installer with a small progress window and no questions; it closes Write-ist and opens the
  new version. Installed for the one user, so no administrator password.
- **macOS:** Update Write-ist replaces the app and restarts.

The first release, 0.1.0, has nothing to update from: everyone installs it by hand.

## The AppImage on Wayland

Tauri's AppImage carries linuxdeploy's GTK hook, which runs before Write-ist and said
`export GDK_BACKEND=x11` for every AppImage. On Wayland that put Write-ist through XWayland, which on
a fractionally scaled screen (1.6, say, with `xwayland:force_zero_scaling`) drew it at 2× instead,
about a quarter too big; a `GDK_BACKEND` set by hand was overwritten.

The release changes the bundler's tools before building (`scripts/appimage-wayland.sh prepare`,
which puts them where the bundler looks for them first) and checks the AppImage it built
(`scripts/appimage-wayland.sh check`). The hook now says:

- **a Wayland display** (`WAYLAND_DISPLAY` set): `GDK_BACKEND=wayland,x11`, native Wayland, as
  `npm run app` runs, falling back to X11 if Wayland does not connect;
- **no Wayland display:** `GDK_BACKEND=x11`, as before;
- **`GDK_BACKEND` already set:** left alone. `GDK_BACKEND=x11` runs it through XWayland as 0.1.0 did.

The line was there for tauri-apps/tauri#8541: an AppImage built on Ubuntu 20.04, opened on Wayland
on a newer system, stopped at once with `GLib-GIO-ERROR … Settings schema
'org.gnome.settings-daemon.plugins.xsettings' does not contain a key named 'antialiasing'`. That was
the old GTK inside the AppImage (3.24.20) reading a setting newer GNOME had removed. The release
builds on `ubuntu-latest` (24.04, GTK 3.24.41, which runs on GNOME 46 Wayland itself), so the GTK
inside does not read it. Building on an older Ubuntu would bring the crash back on Wayland: don't,
or put the line back. If a writer's system cannot show it on Wayland, `GDK_BACKEND=x11` is the way
round.

**The desktop's text size.** The same hook pointed `GIO_EXTRA_MODULES` at the AppImage's own GIO
modules only, and those have no dconf backend: GTK read no desktop settings at all, so a text scaling
factor (0.7273 on Omarchy, say) was ignored and everything was drawn too big. The hook now lists the
AppImage's own folder first, then the system's (`/usr/lib/gio/modules`,
`/usr/lib/x86_64-linux-gnu/gio/modules`, `/usr/lib64/gio/modules`; those a system lacks are skipped),
then any `GIO_EXTRA_MODULES` set before launch. A module the AppImage has itself (`libgiognutls.so`)
is still its own, since the first folder wins. The system's modules were built for the system's GLib,
not the AppImage's; checked on Arch (Omarchy), where the AppImage then drew at the same size as
`npm run app`.

`GSETTINGS_SCHEMA_DIR` was left as it is, pointing at the AppImage's own schemas. It does not hide the
writer's settings: schemas only say which keys exist, and the values come from dconf, through the
module above. The system's schemas are still found, after the AppImage's, through `XDG_DATA_DIRS`,
which the hook already starts with `$APPDIR/usr/share:/usr/share`. That order is also why this does
not bring #8541 back: that crash was a schema missing a key the old GTK asked for, not a settings
backend. The GTK inside looks keys up in the schemas built with it, on the same Ubuntu, first; dconf
only changes where their values come from. A value of the wrong type in dconf is ignored for the
default.

**No libwayland inside.** The bundler copied the build machine's `libwayland-client`, `-cursor`,
`-egl` and `-server` into the AppImage. On newer systems those are older than the system's Mesa,
and Write-ist stopped at launch with `Could not create surfaceless EGL display: EGL_BAD_ALLOC`
(a known linuxdeploy problem). Every Linux desktop has libwayland already, so the AppImage uses the
system's. `prepare` wraps linuxdeploy's appimage plugin, the step that packs the AppImage, so that
it deletes every `libwayland-*.so*` under `usr/lib` of the AppDir first and then packs it. That is
before the bundler signs the AppImage for the updater, so the `.sig` is of the file that ships.
The real plugin is kept in `write-ist/` in the tools folder; delete the tools folder to start again.

The release's check runs after the action has put the files in the draft: if it fails, the draft
has an AppImage that still forces X11, ignores the desktop's text size or carries libwayland, so
don't publish it.

## Unsigned installers

The Windows installer and the Mac app are not code-signed yet (that costs money and is a later
decision). So on first install:

- **Windows** SmartScreen says "Windows protected your PC": **More info ▸ Run anyway**.
- **macOS** Gatekeeper says the app "cannot be opened": right-click (or Control-click) the app,
  **Open**, then **Open** again; or System Settings ▸ Privacy & Security ▸ **Open Anyway**.

Updates through the button are not affected: they are checked against the updater key instead.

## Trying the pipeline safely (a dry run)

**Actions ▸ Release ▸ Run workflow** (on `main`) runs the same builds with no tag. It makes no
release and publishes nothing; the built files are kept for a week as the run's **Artifacts**,
one zip per system. The secrets are still needed, since the update files are signed.

## Building locally

`npm run app:build` builds without the updater files, and needs no key. The release adds
`--config src-tauri/tauri.release.conf.json`, which turns them on and needs the key in
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
