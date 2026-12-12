#!/usr/bin/env bash
# The Linux AppImage on Wayland: native Wayland when there is a Wayland
# display, X11 otherwise (docs/RELEASING.md, "The AppImage on Wayland").
#
# Tauri builds the AppImage with linuxdeploy's GTK plugin, whose AppRun hook
# says `export GDK_BACKEND=x11` for every AppImage (tauri-apps/tauri#8541), so
# on Wayland Write-ist ran through XWayland and was drawn at the wrong size on
# a fractionally scaled screen. The bundler takes the plugin from its tools
# folder (`$XDG_CACHE_HOME/tauri`, else `~/.cache/tauri`) and downloads it only
# when it is not there, so the plugin is put there first, with that one line
# changed.
#
#   scripts/appimage-wayland.sh prepare            before `tauri build`
#   scripts/appimage-wayland.sh check APPIMAGE     after: the hook is the changed one
#
# Each fails, with a plain message, rather than let an AppImage go out with the
# old line.
set -euo pipefail

PLUGIN_URL="https://raw.githubusercontent.com/tauri-apps/linuxdeploy-plugin-gtk/master/linuxdeploy-plugin-gtk.sh"
TOOLS="${XDG_CACHE_HOME:-$HOME/.cache}/tauri"
PLUGIN="$TOOLS/linuxdeploy-plugin-gtk.sh"
MARK="# Write-ist: native Wayland when there is a Wayland display"

# What the hook says instead of `export GDK_BACKEND=x11`. A GDK_BACKEND the
# writer set wins (GDK_BACKEND=x11 is the way back to XWayland); otherwise
# Wayland when WAYLAND_DISPLAY is set, with X11 behind it should Wayland not
# connect, and X11 when it is not set.
read -r -d '' CHOICE <<'HOOK' || true
# Write-ist: native Wayland when there is a Wayland display, X11 otherwise.
# A GDK_BACKEND set before launch wins: GDK_BACKEND=x11 runs it through XWayland.
if [ -z "${GDK_BACKEND:-}" ]; then
    if [ -n "${WAYLAND_DISPLAY:-}" ]; then
        export GDK_BACKEND=wayland,x11
    else
        export GDK_BACKEND=x11
    fi
fi
HOOK

prepare() {
    mkdir -p "$TOOLS"
    if [ ! -f "$PLUGIN" ]; then
        curl --fail --silent --show-error --location --retry 5 --output "$PLUGIN" "$PLUGIN_URL"
    fi
    if grep -qF "$MARK" "$PLUGIN"; then
        echo "The GTK plugin already chooses Wayland or X11: $PLUGIN"
        return
    fi
    local forced
    forced="$(grep -c '^export GDK_BACKEND=x11' "$PLUGIN" || true)"
    if [ "$forced" != "1" ]; then
        echo "::error::The GTK plugin no longer has one 'export GDK_BACKEND=x11' line (found $forced), so scripts/appimage-wayland.sh cannot change it. Look at $PLUGIN_URL and update the script." >&2
        exit 1
    fi
    local changed="$PLUGIN.write-ist"
    CHOICE="$CHOICE" awk '/^export GDK_BACKEND=x11/ { print ENVIRON["CHOICE"]; next } { print }' "$PLUGIN" > "$changed"
    chmod +x "$changed"
    mv "$changed" "$PLUGIN"
    echo "The GTK plugin now chooses Wayland or X11: $PLUGIN"
}

check() {
    local appimage="${1:?the AppImage to check}"
    local into
    into="$(mktemp -d)"
    trap 'rm -rf "$into"' RETURN
    appimage="$(realpath "$appimage")"
    (cd "$into" && "$appimage" --appimage-extract >/dev/null)
    local hook="$into/squashfs-root/apprun-hooks/linuxdeploy-plugin-gtk.sh"
    if [ ! -f "$hook" ]; then
        echo "::error::$appimage has no apprun-hooks/linuxdeploy-plugin-gtk.sh." >&2
        exit 1
    fi
    if grep -q '^export GDK_BACKEND=x11' "$hook" || ! grep -qF "$MARK" "$hook"; then
        echo "::error::$appimage still forces X11 (GDK_BACKEND=x11 in its AppRun hook). Was scripts/appimage-wayland.sh prepare run before the build?" >&2
        exit 1
    fi
    # What the hook leaves GDK_BACKEND as, on Wayland, on X11, and when it was set.
    local wayland x11 kept
    wayland="$(env -i WAYLAND_DISPLAY=wayland-1 bash -c '. "$1" >/dev/null 2>&1; printf %s "$GDK_BACKEND"' _ "$hook")"
    x11="$(env -i DISPLAY=:0 bash -c '. "$1" >/dev/null 2>&1; printf %s "$GDK_BACKEND"' _ "$hook")"
    kept="$(env -i WAYLAND_DISPLAY=wayland-1 GDK_BACKEND=x11 bash -c '. "$1" >/dev/null 2>&1; printf %s "$GDK_BACKEND"' _ "$hook")"
    if [ "$wayland" != "wayland,x11" ] || [ "$x11" != "x11" ] || [ "$kept" != "x11" ]; then
        echo "::error::$appimage's hook sets GDK_BACKEND to '$wayland' on Wayland, '$x11' on X11 and '$kept' when set to x11; expected wayland,x11, x11 and x11." >&2
        exit 1
    fi
    echo "$appimage: GDK_BACKEND is $wayland on Wayland, $x11 on X11, and a GDK_BACKEND set before launch is kept."
}

case "${1:-}" in
    prepare) prepare ;;
    check) check "${2:-}" ;;
    *) echo "Usage: $0 prepare | check APPIMAGE" >&2; exit 2 ;;
esac
