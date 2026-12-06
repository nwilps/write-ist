# The Write-ist app icon

This folder is the source of Write-ist's **default app icon**: the gold W on the dark tile.
The files the app actually ships are in [`src-tauri/icons/`](../../src-tauri/icons/). They are
built from here and copied over.

There are two versions of the art, picked by size:

- **16, 24, 32 and 48 px: the plain W.** The gold W on the rounded `#1d2021` tile, with no Field,
  no glass and no shadow. At 48 px the glass already muddies the W.
- **64 px and up: the glass W over the Field.** The W and a frame of the Field (the animated
  background, at t=167.5 s) seen through a pane of old glass, with a drop shadow. 64 px is the
  smallest size where the glass still reads and the W stays clean.

## What is here

| Path | What it is |
|---|---|
| `masters/write-ist-icon-1024.png` | The glass icon at 1024 px. |
| `masters/write-ist-icon-plain-1024.png` | The plain W at 1024 px. |
| `masters/write-ist-icon.ico`, `.icns` | The same files as `src-tauri/icons/icon.ico` and `icon.icns`. |
| `inputs/plain-w.svg` | The plain W on the tile, as an SVG. Its two colours are at the top. |
| `inputs/field-t167500.png` | The Field frame that shows through the glass. |
| `inputs/render_svg.mjs` | Renders an SVG to PNG in headless Chrome (needed for masks and blur). |
| `icon_layers.py` | Bakes the colour-independent layers into `layers/layers.npz`. |
| `compose.py` | Composes a glass icon from the baked layers and four colours. |
| `export_icons.py` | Builds every size, the `.ico`, the `.icns` and the Tauri set. |

## Rebuilding

`layers/layers.npz` is **not in the repo**. It is about 54 MB, and it can be made again from
`inputs/`. Bake it once before composing:

```bash
cd design/icon
python -m venv .venv && . .venv/bin/activate
pip install numpy pillow icnsutil          # icnsutil only for the .icns
npm install --no-save puppeteer-core       # for inputs/render_svg.mjs; node_modules/ is ignored
# Chrome is expected at /usr/bin/google-chrome; set CHROME=/path/to/chrome otherwise.

python icon_layers.py      # writes layers/layers.npz (2048 px working size; slow, needs Chrome)
python compose.py          # writes masters/write-ist-icon-1024.png (~3.5 s)
python export_icons.py     # writes sizes/, tauri-icons/, demo/icon-sizes.png and the masters
cp tauri-icons/* ../../src-tauri/icons/
```

`layers/`, `tmp/`, `sizes/`, `demo/`, `tauri-icons/` and `node_modules/` are git-ignored. They are
all generated.

When this folder was set up, baking `layers.npz` from `inputs/` and composing gave
`masters/write-ist-icon-1024.png` pixel for pixel. Exporting gave the shipped PNGs pixel for pixel and the same `.ico` byte for byte. The `.icns` came out the same size, but its slots can
be written in a different order.

## The Tauri set

`src-tauri/tauri.conf.json` bundles `icons/32x32.png`, `icons/128x128.png` and `icons/icon.png`.
The rest of the folder ships too, because packaging reads it.

| File | Pixels | Art |
|---|---|---|
| `32x32.png` | 32 | plain |
| `64x64.png` | 64 | glass |
| `128x128.png` | 128 | glass |
| `128x128@2x.png` | 256 | glass |
| `icon.png` | 512 | glass |
| `icon.ico` | 16, 24, 32, 48 plain; 64, 256 glass | |
| `icon.icns` | 16, 32 plain; 64 to 1024 glass | |

The art is an 824 px rounded square on a 1024 canvas, a margin of about 10%. That matches the
macOS and Tauri padding, and the glass's drop shadow falls inside that margin. On Windows the
margin can make the taskbar icon look a little smaller than its neighbours.

## Recolouring by theme: a later idea

Nothing here is wired to the app's themes yet. This icon is the default. The art is set up so that
recolouring it later is cheap. Four tokens carry all of its colour:

| Token | Default | Role |
|---|---|---|
| `BASE` | `#1d2021` | the tile (`--colour-base`) |
| `ACCENT` | `#fabd2f` | the W (`--colour-accent`) |
| `FIELD_INK` | `#928374` | the Field's glyphs (`--colour-background-ink`) |
| `TINT` | `#83a598` | a faint tint in the glass |

`compose.py` already takes all four:

```bash
python compose.py --base '#f9f5d7' --accent '#9d0006' --ink '#7c6f64' --tint '#427b58' -o demo/light.png
```

The lighting (sheen, glint, caustic, rim highlight) is not a token and stays fixed.

The slow work is colour-independent and lives in `layers.npz`: the Field frame, the refraction, the
glass's shape, the old-glass wear and the lighting maps. Recolouring is only a compose pass. It fills
the tile with `BASE`, lays `FIELD_INK` and `ACCENT` through their stencils, warps the result by the
baked displacement, and then applies the lighting. At the small sizes it is simpler still: recolour
the tile and the W in `inputs/plain-w.svg`.

Recolouring at runtime would not change the icon the system shows by itself. The dock, taskbar,
`.desktop` and installer icons are files the OS reads. A theme change would also have to write them,
or call a platform API.
