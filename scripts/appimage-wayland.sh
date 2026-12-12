#!/usr/bin/env bash
# The Linux AppImage on Wayland and on newer systems (docs/RELEASING.md, "The
# AppImage on Wayland"). Three changes to the tools Tauri's bundler builds the
# AppImage with:
#
# - The GTK plugin's AppRun hook said `export GDK_BACKEND=x11` for every
#   AppImage (tauri-apps/tauri#8541), so on Wayland Write-ist ran through
#   XWayland and was drawn at the wrong size on a fractionally scaled screen.
#   It now chooses native Wayland when there is a Wayland display.
# - The same hook pointed GIO_EXTRA_MODULES at the AppImage's own GIO modules
#   only, which have no dconf backend, so GTK never read the desktop's settings
#   (its text scaling factor above all). The system's module folders now come
#   after the AppImage's own.
# - The AppImage carried its own libwayland-*, older than the newer systems'
#   Mesa, which then stopped at launch ("Could not create surfaceless EGL
#   display: EGL_BAD_ALLOC"). The appimage plugin, which packs the AppDir, is
#   wrapped so that they are taken out of the AppDir just before it is packed:
#   before the bundler signs the AppImage, so the signature is of what ships.
#
# The bundler takes its tools from its tools folder (`$XDG_CACHE_HOME/tauri`,
# else `~/.cache/tauri`) and downloads each only when it is not there, so they
# are put there first, changed.
#
#   scripts/appimage-wayland.sh prepare            before `tauri build`
#   scripts/appimage-wayland.sh check APPIMAGE     after: the AppImage has all three
#
# Each fails, with a plain message, rather than let an AppImage go out without
# them.
set -euo pipefail

PLUGIN_URL="https://raw.githubusercontent.com/tauri-apps/linuxdeploy-plugin-gtk/master/linuxdeploy-plugin-gtk.sh"
ARCH="$(uname -m)"
PACKER_URL="https://github.com/linuxdeploy/linuxdeploy-plugin-appimage/releases/download/continuous/linuxdeploy-plugin-appimage-$ARCH.AppImage"
TOOLS="${XDG_CACHE_HOME:-$HOME/.cache}/tauri"
PLUGIN="$TOOLS/linuxdeploy-plugin-gtk.sh"
PACKER="$TOOLS/linuxdeploy-plugin-appimage.AppImage"
# The real appimage plugin, once wrapped. A folder of its own, since linuxdeploy
# takes any linuxdeploy-plugin-appimage* beside it for the plugin.
REAL_PACKER="$TOOLS/write-ist/linuxdeploy-plugin-appimage.AppImage"
MARK="# Write-ist: native Wayland when there is a Wayland display"
GIO_MARK="# Write-ist: the system's GIO modules"
PACKER_MARK="# Write-ist: no libwayland in the AppImage"
# Where the system's GIO modules are: Arch, Debian and Ubuntu, Fedora and openSUSE.
SYSTEM_GIO="/usr/lib/gio/modules:/usr/lib/x86_64-linux-gnu/gio/modules:/usr/lib64/gio/modules"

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

# The plugin's GIO_EXTRA_MODULES line, which sits in an unquoted heredoc: the
# AppImage's own modules, as before, then the system's, then any the writer set.
GIO_LINE='export GIO_EXTRA_MODULES="\$APPDIR/${gio_extras_dir#"$APPDIR"/}"'
read -r -d '' GIO_CHOICE <<HOOK || true
$GIO_MARK (its dconf backend), after the AppImage's own.
export GIO_EXTRA_MODULES="\\\$APPDIR/\${gio_extras_dir#"\$APPDIR"/}:$SYSTEM_GIO\\\${GIO_EXTRA_MODULES:+:\\\$GIO_EXTRA_MODULES}"
HOOK

# The appimage plugin, wrapped: the AppDir's libwayland-* go, then the real
# plugin packs it. Asked anything else (--plugin-type, say), it is the real one.
read -r -d '' WRAPPER <<'WRAP' || true
#!/usr/bin/env bash
# Write-ist: no libwayland in the AppImage. See scripts/appimage-wayland.sh.
set -euo pipefail
real="$(dirname "$(readlink -f "$0")")/write-ist/linuxdeploy-plugin-appimage.AppImage"
appdir=""
args=("$@")
while [ "$#" -gt 0 ]; do
    case "$1" in
        --appdir) appdir="${2:-}"; shift 2 || shift ;;
        --appdir=*) appdir="${1#--appdir=}"; shift ;;
        *) shift ;;
    esac
done
if [ -n "$appdir" ] && [ -d "$appdir/usr/lib" ]; then
    find "$appdir/usr/lib" -name 'libwayland-*.so*' -print -delete | sed 's/^/Write-ist: not bundling /'
fi
export APPIMAGE_EXTRACT_AND_RUN=1
exec "$real" "${args[@]}"
WRAP

fail() {
    echo "::error::$*" >&2
    exit 1
}

# `export GDK_BACKEND=x11` becomes CHOICE.
choose_backend() {
    if grep -qF "$MARK" "$PLUGIN"; then
        echo "The GTK plugin already chooses Wayland or X11: $PLUGIN"
        return
    fi
    local forced
    forced="$(grep -c '^export GDK_BACKEND=x11' "$PLUGIN" || true)"
    [ "$forced" = "1" ] || fail "The GTK plugin no longer has one 'export GDK_BACKEND=x11' line (found $forced), so scripts/appimage-wayland.sh cannot change it. Look at $PLUGIN_URL and update the script."
    local changed="$PLUGIN.write-ist"
    CHOICE="$CHOICE" awk '/^export GDK_BACKEND=x11/ { print ENVIRON["CHOICE"]; next } { print }' "$PLUGIN" > "$changed"
    chmod +x "$changed"
    mv "$changed" "$PLUGIN"
    echo "The GTK plugin now chooses Wayland or X11: $PLUGIN"
}

# The GIO_EXTRA_MODULES line becomes GIO_CHOICE.
add_system_gio() {
    if grep -qF "$GIO_MARK" "$PLUGIN"; then
        echo "The GTK plugin already adds the system's GIO modules: $PLUGIN"
        return
    fi
    local found
    found="$(grep -cxF "$GIO_LINE" "$PLUGIN" || true)"
    [ "$found" = "1" ] || fail "The GTK plugin no longer has one line saying exactly '$GIO_LINE' (found $found), so scripts/appimage-wayland.sh cannot add the system's GIO modules. Look at $PLUGIN_URL and update the script."
    local changed="$PLUGIN.write-ist"
    LINE="$GIO_LINE" GIO="$GIO_CHOICE" awk '$0 == ENVIRON["LINE"] { print ENVIRON["GIO"]; next } { print }' "$PLUGIN" > "$changed"
    chmod +x "$changed"
    mv "$changed" "$PLUGIN"
    echo "The GTK plugin now adds the system's GIO modules: $PLUGIN"
}

# The appimage plugin is moved aside and WRAPPER put in its place.
wrap_packer() {
    if [ -f "$PACKER" ] && grep -qF "$PACKER_MARK" "$PACKER"; then
        echo "The appimage plugin already leaves libwayland out: $PACKER"
    else
        mkdir -p "$(dirname "$REAL_PACKER")"
        if [ -f "$PACKER" ]; then
            mv "$PACKER" "$REAL_PACKER"
        else
            curl --fail --silent --show-error --location --retry 5 --output "$REAL_PACKER" "$PACKER_URL"
        fi
        chmod +x "$REAL_PACKER"
        printf '%s\n' "$WRAPPER" > "$PACKER.write-ist"
        chmod +x "$PACKER.write-ist"
        mv "$PACKER.write-ist" "$PACKER"
        echo "The appimage plugin now leaves libwayland out: $PACKER"
    fi
    [ -x "$REAL_PACKER" ] || fail "The real appimage plugin is missing from $REAL_PACKER. Delete $PACKER and run scripts/appimage-wayland.sh prepare again."
}

prepare() {
    mkdir -p "$TOOLS"
    if [ ! -f "$PLUGIN" ]; then
        curl --fail --silent --show-error --location --retry 5 --output "$PLUGIN" "$PLUGIN_URL"
    fi
    choose_backend
    add_system_gio
    wrap_packer
}

# What the hook leaves a variable as, run with only the given environment. What
# the shell says on the way (a runner's profile, say) is not the hook's answer.
after_hook() {
    local hook="$1" name="$2"
    shift 2
    env -i "$@" bash -c '. "$1" >/dev/null 2>&1; printf %s "${!2}"' _ "$hook" "$name" 2>/dev/null
}

check() {
    local appimage="${1:?the AppImage to check}"
    local into
    into="$(mktemp -d)"
    trap 'rm -rf "$into"' RETURN
    appimage="$(realpath "$appimage")"
    (cd "$into" && "$appimage" --appimage-extract >/dev/null)
    local root="$into/squashfs-root"
    local hook="$root/apprun-hooks/linuxdeploy-plugin-gtk.sh"
    [ -f "$hook" ] || fail "$appimage has no apprun-hooks/linuxdeploy-plugin-gtk.sh."

    if grep -q '^export GDK_BACKEND=x11' "$hook" || ! grep -qF "$MARK" "$hook"; then
        fail "$appimage still forces X11 (GDK_BACKEND=x11 in its AppRun hook). Was scripts/appimage-wayland.sh prepare run before the build?"
    fi
    # What the hook leaves GDK_BACKEND as, on Wayland, on X11, and when it was set.
    local wayland x11 kept
    wayland="$(after_hook "$hook" GDK_BACKEND WAYLAND_DISPLAY=wayland-1)"
    x11="$(after_hook "$hook" GDK_BACKEND DISPLAY=:0)"
    kept="$(after_hook "$hook" GDK_BACKEND WAYLAND_DISPLAY=wayland-1 GDK_BACKEND=x11)"
    if [ "$wayland" != "wayland,x11" ] || [ "$x11" != "x11" ] || [ "$kept" != "x11" ]; then
        fail "$appimage's hook sets GDK_BACKEND to '$wayland' on Wayland, '$x11' on X11 and '$kept' when set to x11; expected wayland,x11, x11 and x11."
    fi
    echo "$appimage: GDK_BACKEND is $wayland on Wayland, $x11 on X11, and a GDK_BACKEND set before launch is kept."

    # GIO_EXTRA_MODULES: the AppImage's own first, then the system's, then the writer's.
    grep -qF "$GIO_MARK" "$hook" || fail "$appimage's hook does not add the system's GIO modules, so it will not read the desktop's text size. Was scripts/appimage-wayland.sh prepare run before the build?"
    local modules mine
    modules="$(after_hook "$hook" GIO_EXTRA_MODULES APPDIR=/appdir)"
    mine="$(after_hook "$hook" GIO_EXTRA_MODULES APPDIR=/appdir GIO_EXTRA_MODULES=/mine)"
    case "$modules" in
        /appdir/usr/lib/*:"$SYSTEM_GIO") ;;
        *) fail "$appimage's hook sets GIO_EXTRA_MODULES to '$modules'; expected the AppImage's own folder, then $SYSTEM_GIO." ;;
    esac
    [ "$mine" = "$modules:/mine" ] || fail "$appimage's hook sets GIO_EXTRA_MODULES to '$mine' when it was /mine; expected '$modules:/mine'."
    # The system's schemas stay in reach through XDG_DATA_DIRS.
    local data
    data="$(after_hook "$hook" XDG_DATA_DIRS APPDIR=/appdir)"
    case ":$data:" in
        *:/usr/share:*) ;;
        *) fail "$appimage's hook sets XDG_DATA_DIRS to '$data', without /usr/share." ;;
    esac
    echo "$appimage: GIO_EXTRA_MODULES is $modules, then any set before launch."

    local wayland_libs
    wayland_libs="$(cd "$root" && find usr/lib -name 'libwayland-*' 2>/dev/null | sort | tr '\n' ' ')"
    [ -z "$wayland_libs" ] || fail "$appimage still bundles ${wayland_libs% }, which stops it at launch on newer systems. Was scripts/appimage-wayland.sh prepare run before the build?"
    echo "$appimage: no libwayland bundled."
}

case "${1:-}" in
    prepare) prepare ;;
    check) check "${2:-}" ;;
    *) echo "Usage: $0 prepare | check APPIMAGE" >&2; exit 2 ;;
esac
