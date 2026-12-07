"""Render the two 2048 px coverage stencils that compose.py lays its colours through.

  inputs/stencil-field-2048.png   the Field frame on the tile, thinned around the mark
  inputs/stencil-w-2048.png       the mark: fronts solid, side faces at 50%

Reads inputs/mark.svg (the mark's paths and its centring transform) and inputs/field-t167500.png.
Renders in headless Chrome through inputs/render_svg.mjs, because it needs SVG masks and blur.
Both stencils are 8-bit grayscale; tmp/ (git-ignored) holds the intermediate SVGs and PNGs.
"""
from __future__ import annotations
import base64, re, subprocess
from pathlib import Path
import numpy as np
from PIL import Image
import icon_layers as L

ROOT = Path(__file__).resolve().parent
TMP = ROOT / 'tmp'
INPUTS = ROOT / 'inputs'
MARK_SVG = INPUTS / 'mark.svg'                # the flat mark on the tile (the 16-48 px art)
FIELD_HI = INPUTS / 'field-t167500.png'       # the Field animation frame at t=167.5s
NODE_CWD = ROOT                               # puppeteer-core resolves from design/icon/node_modules
RENDER = INPUTS / 'render_svg.mjs'

# The Field under the mark (same tune as the t=167.5s icon)
FIELD_OPACITY = 0.95
THIN = 0.22        # how much the Field pulls back around the mark
THIN_BLUR = 6.0    # SVG user units; 12 px at 2048


def render_svg(svg: str, out_prefix: Path, size: int) -> Path:
    out_prefix.parent.mkdir(parents=True, exist_ok=True)
    svg_path = out_prefix.with_suffix('.svg')
    svg_path.write_text(svg)
    subprocess.check_call(
        ['node', str(RENDER), str(svg_path), str(out_prefix), str(size)],
        cwd=str(NODE_CWD),
    )
    return Path(str(out_prefix) + f'-{size}.png')


def mark():
    """(transform, side-faces path, [(id, front path)]) from inputs/mark.svg."""
    txt = MARK_SVG.read_text()
    tf = re.search(r'<g transform="([^"]+)" class="mark">', txt).group(1)
    sides = re.search(r'<path id="sides"[^>]* d="([^"]+)"', txt).group(1)
    fronts = re.findall(r'<path id="(front-[LMR])" d="([^"]+)"', txt)
    return tf, sides, fronts


def field_and_mark_svgs():
    tf, sides_d, fronts = mark()
    field = Image.open(FIELD_HI).convert('RGBA').resize((1648, 1648), Image.Resampling.LANCZOS)
    a = np.array(field)[:, :, 3]
    mask = np.zeros((*a.shape, 4), np.uint8)
    mask[:, :, :3] = 255
    mask[:, :, 3] = a
    mask_path = TMP / 'field-mask-1648.png'
    mask_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(mask).save(mask_path)
    b64 = base64.b64encode(mask_path.read_bytes()).decode()
    X, Y, W, H, R = L.TILE_X, L.TILE_Y, L.TILE_W, L.TILE_W, L.TILE_R
    front_paths = '\n'.join(f'    <path id="{i}" d="{d}"/>' for i, d in fronts)
    # The thinning uses the whole silhouette (sides solid), so the Field pulls back around
    # the whole mark, not only the fronts.
    common_defs = f'''
  <clipPath id="tile-clip"><rect x="{X}" y="{Y}" width="{W}" height="{H}" rx="{R}"/></clipPath>
  <mask id="field-mask" maskUnits="userSpaceOnUse" x="{X}" y="{Y}" width="{W}" height="{H}">
    <image x="{X}" y="{Y}" width="{W}" height="{H}" href="data:image/png;base64,{b64}"/>
  </mask>
  <filter id="tight" x="-20%" y="-20%" width="140%" height="140%">
    <feGaussianBlur stdDeviation="{THIN_BLUR}"/>
  </filter>
  <mask id="away-from-w" maskUnits="userSpaceOnUse">
    <rect x="0" y="0" width="1024" height="1024" fill="#fff"/>
    <g filter="url(#tight)" fill="#000" opacity="{THIN}"><use href="#w-mark"/></g>
  </mask>
  <g id="w-mark" transform="{tf}" fill="#ffffff">
    <path id="sides" d="{sides_d}"/>
{front_paths}
  </g>'''

    def svg(body):
        return f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>{common_defs}
</defs>
{body}
</svg>'''

    field_only = svg(f'''
<g clip-path="url(#tile-clip)" mask="url(#away-from-w)">
  <rect x="{X}" y="{Y}" width="{W}" height="{H}" fill="#ffffff" opacity="{FIELD_OPACITY}" mask="url(#field-mask)"/>
</g>''')
    # Coverage: sides at 50%, fronts opaque, in the same order as mark.svg
    mark_only = svg(f'''
  <g transform="{tf}" fill="#ffffff">
    <path id="sides" d="{sides_d}" fill-opacity="0.5"/>
{front_paths}
  </g>''')
    return field_only, mark_only


def main():
    field_svg, mark_svg = field_and_mark_svgs()
    for name, svg in (('stencil-field', field_svg), ('stencil-w', mark_svg)):
        png = render_svg(svg, TMP / name, L.N)
        a = np.asarray(Image.open(png).convert('RGBA'))[:, :, 3]
        out = INPUTS / f'{name}-{L.N}.png'
        Image.fromarray(a, 'L').save(out)
        print('wrote', out, ' mean coverage', round(float(a.mean()) / 255, 4))


if __name__ == '__main__':
    main()
