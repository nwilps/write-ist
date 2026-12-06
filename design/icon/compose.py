"""Compose a Write-ist icon from baked layers + theme colours.

Usage:
  python compose.py                         # defaults (v8 palette) -> masters/write-ist-icon-1024.png
  python compose.py --base #fbf1c7 --accent #b57614 --ink #7c6f64 --tint #689d6a -o demo/light.png
  python compose.py --size 1024|2048        # output size (1024 is Lanczos from 2048, matching v8)
"""
from __future__ import annotations
import argparse, time
from pathlib import Path
import numpy as np
from PIL import Image
import icon_layers as L

ROOT = Path(__file__).resolve().parent
LAYERS = ROOT / 'layers'


_PACK = None
def maps():
    global _PACK
    if _PACK is None:
        _PACK = np.load(LAYERS / 'layers.npz')
    return _PACK

def load_a(name):
    return maps()[name.replace('.png', '')]


def screen(base, col, a):
    return base + (np.asarray(col, np.float32) - base) * a[..., None]


def over_rgb(under, col, a):
    """under is RGB float, col is RGB, a is coverage. Standard over, opaque under."""
    return under * (1 - a[..., None]) + np.asarray(col, np.float32) * a[..., None]


def compose(base=None, accent=None, ink=None, tint=None, size=1024):
    """Return a size×size RGBA uint8 image. Work is always at 2048, then Lanczos if needed."""
    base = L.hex_rgb(base or L.DEFAULTS['BASE'])
    accent = L.hex_rgb(accent or L.DEFAULTS['ACCENT'])
    ink = L.hex_rgb(ink or L.DEFAULTS['FIELD_INK'])
    tint = L.hex_rgb(tint or L.DEFAULTS['TINT'])

    N = L.N
    field = load_a('field_alpha.png')
    w = load_a('w_alpha.png')
    inside = load_a('tile_alpha.png')
    disp = maps()['displace']

    # Flat icon in colour: canvas is BASE everywhere (same as v8 glass2), then Field, then W.
    src = np.empty((N, N, 3), np.float32)
    src[:] = np.array(base, np.float32)
    src = over_rgb(src, ink, field)
    src = over_rgb(src, accent, w)

    # Refract: bilinear sample by the baked displacement
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    xx += 0.5; yy += 0.5
    out = L.bilinear(src, xx + disp[..., 0] - 0.5, yy + disp[..., 1] - 0.5)

    # Tint, rim light, extra Fresnel, sheen, glint, old glass — same order as v8
    out = screen(out, tint, load_a('tint_strength.png'))
    out = screen(out, L.WARM_WHITE, load_a('highlight.png'))
    out = screen(out, L.WARM_WHITE, load_a('fresnel.png'))
    out = out * (1 - load_a('rim_shade.png')[..., None])

    fres2 = load_a('fresnel_extra.png')
    green_w = load_a('fresnel_green.png')
    fres_col = (1 - green_w)[..., None] * np.array(L.WARM_WHITE, np.float32) + green_w[..., None] * np.array(tint, np.float32)
    out = out + (fres_col - out) * fres2[..., None]

    luma = out.mean(axis=2) / 255.0
    protect = 1 - L.SHEEN_W_PROTECT * np.clip((luma - 0.35) / 0.50, 0, 1)
    sheen_a = np.clip(load_a('sheen.png') * protect, 0, 1)
    out = screen(out, L.SHEEN_COLOR, sheen_a)

    out = screen(out, L.GLINT_COLOR, load_a('glint.png'))
    out = out * (1 - load_a('oldglass_dark.png')[..., None])
    out = screen(out, L.BUBBLE_RING_COLOR, load_a('oldglass_ring.png'))
    out = screen(out, L.GLINT_COLOR, load_a('oldglass_spark.png'))
    out = screen(out, L.WEAR_COLOR, load_a('oldglass_wear.png'))
    out = np.clip(out, 0, 255)

    # Shadow + caustic over transparent canvas, glass on top (identical to v8)
    sh = load_a('shadow.png')
    a_c = load_a('caustic.png')
    a_g = inside
    sh_adj = sh * (1 - 0.80 * a_c)
    a_under = sh_adj + a_c * (1 - sh_adj)
    rgb_under_pm = np.array(L.CAUSTIC_COLOR, np.float32) * (a_c * (1 - sh_adj))[..., None]
    a_out = a_g + a_under * (1 - a_g)
    rgb_pm = out * a_g[..., None] + rgb_under_pm * (1 - a_g)[..., None]
    rgb = np.where(a_out[..., None] > 1e-4, rgb_pm / np.maximum(a_out[..., None], 1e-4), 0)
    final = np.dstack([rgb, a_out * 255]).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(final, 'RGBA')
    if size != N:
        im = im.resize((size, size), Image.LANCZOS)
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default=L.DEFAULTS['BASE'])
    ap.add_argument('--accent', default=L.DEFAULTS['ACCENT'])
    ap.add_argument('--ink', default=L.DEFAULTS['FIELD_INK'])
    ap.add_argument('--tint', default=L.DEFAULTS['TINT'])
    ap.add_argument('--size', type=int, default=1024)
    ap.add_argument('-o', '--output', default=str(ROOT / 'masters' / 'write-ist-icon-1024.png'))
    args = ap.parse_args()
    t0 = time.perf_counter()
    im = compose(args.base, args.accent, args.ink, args.tint, args.size)
    elapsed = time.perf_counter() - t0
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    im.save(args.output)
    print(f'wrote {args.output}  ({args.size}px)  compose {elapsed*1000:.0f} ms')
    print(f'  BASE {args.base}  ACCENT {args.accent}  FIELD_INK {args.ink}  TINT {args.tint}')
    return elapsed


if __name__ == '__main__':
    main()
