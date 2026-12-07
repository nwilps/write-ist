# The Write-ist app icon

This folder is the source of Write-ist's app icon: three slanted gold bars on the dark tile, over a
frame of the Field, under a pane of glass. There is one icon, in Gruvbox dark. The files the app
ships are in [`src-tauri/icons/`](../../src-tauri/icons/). They are built from here and copied over.

## The art

The mark is three separate slanted parallelograms. The fronts are solid `ACCENT`; every side face
and underside is `ACCENT` at 50%. The whole silhouette, side faces included, is centred on the tile.

There are two versions of the art, picked by size:

- **16, 24, 32 and 48 px: the plain mark.** The bars on the rounded `#1d2021` tile, with no Field,
  no glass and no shadow, rendered from `inputs/mark.svg`. At 48 px the glass already muddies them.
- **64 px and up: the glass icon.** The bars and a frame of the Field (the animated background, at
  t=167.5 s, thinned a little around the mark) seen through a pane of old glass, with a drop shadow.

## What is here

| Path | What it is |
|---|---|
| `masters/write-ist-icon-1024.png` | The glass icon at 1024 px. |
| `masters/write-ist-icon-plain-1024.png` | The plain mark at 1024 px. |
| `masters/write-ist-icon.ico`, `.icns` | The same files as `src-tauri/icons/icon.ico` and `icon.icns`. |
| `inputs/mark.svg` | The plain mark on the tile, as an SVG. Its two colours are at the top. |
| `inputs/field-t167500.png` | The Field frame that shows through the glass. |
| `inputs/stencil-field-2048.png` | The Field's coverage at 2048 px, thinned around the mark (8-bit grey). |
| `inputs/stencil-w-2048.png` | The mark's coverage at 2048 px, side faces at 50% (8-bit grey). |
| `inputs/render_svg.mjs` | Renders an SVG to PNG in headless Chrome (needed for masks and blur). |
| `make_stencils.py` | Renders the two stencils from `mark.svg` and the Field frame. |
| `icon_layers.py` | Bakes the colour-independent glass maps into `layers/layers.npz`. |
| `compose.py` | Composes a glass icon from the glass maps, the stencils and four colours. |
| `export_icons.py` | Builds every size, the `.ico`, the `.icns` and the Tauri set. |

## Rebuilding

`layers/layers.npz` is **not in the repo**. It is about 53 MB, and it is baked from the constants in
`icon_layers.py` alone. The stencils are in the repo, so `make_stencils.py` is only needed when
`mark.svg` or the Field frame changes.

```bash
cd design/icon
python -m venv .venv && . .venv/bin/activate
pip install numpy pillow icnsutil          # icnsutil only for the .icns
npm install --no-save puppeteer-core       # for inputs/render_svg.mjs; lands in the repo's ignored node_modules/
# Chrome is expected at /usr/bin/google-chrome; set CHROME=/path/to/chrome otherwise.

python make_stencils.py    # writes inputs/stencil-{field,w}-2048.png (needs Chrome)
python icon_layers.py      # writes layers/layers.npz (2048 px working size, ~8 s)
python compose.py          # writes masters/write-ist-icon-1024.png (~4.5 s)
python export_icons.py     # writes sizes/, tauri-icons/, demo/icon-sizes.png and the masters (needs Chrome)
cp tauri-icons/* ../../src-tauri/icons/
```

`layers/`, `tmp/`, `sizes/`, `demo/`, `tauri-icons/`, `node_modules/` and `.venv/` are git-ignored.
They are all generated.

When this icon was made, `make_stencils.py` gave the two stencils pixel for pixel, and a fresh bake
and compose gave `masters/write-ist-icon-1024.png` pixel for pixel.

## The Tauri set

`src-tauri/tauri.conf.json` lists every file below in `bundle.icon`. `icons/128x128@2x.png` comes
first, because Linux takes the first one. `icon.icns` is in the same shared list;
`tauri.macos.conf.json` has no icon entry.

| File | Pixels | Art |
|---|---|---|
| `32x32.png` | 32 | plain |
| `64x64.png` | 64 | glass |
| `128x128.png` | 128 | glass |
| `128x128@2x.png` | 256 | glass |
| `icon.png` | 512 | glass |
| `icon.ico` | 16, 24, 32, 48 plain; 64, 256 glass | |
| `icon.icns` | 16, 32 plain; 64 to 1024 glass | |

The tile is an 824 px rounded square on a 1024 canvas, a margin of about 10%. That matches the
macOS and Tauri padding, and the glass's drop shadow falls inside that margin.

## One compose for every colour

`compose.py` has one set of constants and one path through them. Its only inputs are four colours:

| Token | Shipped | Role |
|---|---|---|
| `BASE` | `#1d2021` | the tile (`--colour-base`) |
| `ACCENT` | `#fabd2f` | the bars (`--colour-accent`) |
| `FIELD_INK` | `#928374` | the Field's glyphs (`--colour-background-ink`) |
| `TINT` | `#83a598` | a faint tint in the glass |

There is no light path and no dark path. Shades multiply toward black and lights move toward a
fixed colour, so the same numbers hold on any base. The lighting colours (sheen, glint, caustic,
rim highlight) are not tokens.

## Other themes: a design tool only

The icon for another theme could be made later by passing its four colours:

```bash
python compose.py --base '#f9f5d7' --accent '#9d0006' --ink '#7c6f64' --tint '#427b58' -o demo/light.png
```

At the small sizes, recolour the tile and the mark at the top of `inputs/mark.svg`.

Nothing in the app switches the icon. The dock, taskbar, `.desktop` and installer icons are files
the OS reads. A different icon per theme would have to write those files, or call a platform API.
