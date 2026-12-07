"""Compose a Write-ist glass icon from the baked glass maps, the two stencils and four colours.

One function and one set of constants for every theme. The only input is BASE, ACCENT,
FIELD_INK and TINT. There is no light path, no dark path and no per-theme constant.

Usage:
  python compose.py                         # Gruvbox dark -> masters/write-ist-icon-1024.png
  python compose.py --base '#f9f5d7' --accent '#9d0006' --ink '#7c6f64' --tint '#427b58' -o demo/light.png
  python compose.py --size 1024|2048        # output size (work is at 2048; 1024 is Lanczos)

Reads layers/layers.npz (python icon_layers.py) and inputs/stencil-{field,w}-2048.png
(python make_stencils.py). Every operation works the same on any base: shades multiply toward
black, lights lerp toward a fixed colour. Nothing here switches on luminance.
"""
from __future__ import annotations
import argparse, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
import icon_layers as L

ROOT = Path(__file__).resolve().parent
LAYERS = ROOT / 'layers'
INPUTS = ROOT / 'inputs'
FIELD_STENCIL = INPUTS / 'stencil-field-2048.png'   # the Field, thinned around the mark
MARK_STENCIL = INPUTS / 'stencil-w-2048.png'        # the mark, side faces at 50%

# ---------------------------- constants, the same for every theme ----------------------------
# Rim shade (multiply toward black)
RIMSHADE_MULT = 2.60        # boost of the baked away-side rim_shade
OUTER_STRENGTH = 0.28       # curve down to the outer edge
OUTER_POWER = 1.55
OUTER_AMB = 0.32            # even-around share of the outer term
OCCL_STRENGTH = 0.0         # inner occlusion line, off
SHADE_CLIP = 0.92
CORE_EASE_T0 = 0.88         # short ease of the slope terms at the lip
CORE_EASE_T1 = 1.06
# Long shade tail (smootherstep to 0), t = d / R, unclipped
TAIL_STRENGTH = 0.14
TAIL_AMB = 0.32
FADE_T0 = 0.20
FADE_T1 = 5.50              # reaches the tile centre (t = 0.5 / RIM_FRAC ≈ 4.76)
# Drop shadow
SHADOW_MULT = 1.30
# Highlight: the baked specular scaled, plus a matching long eased tail
HL_GAIN = 0.48
HL_TAIL_STRENGTH = 0.08 * 0.48 / 0.65   # ≈ 0.0591; rounding it moves edge pixels by up to 4
HL_TAIL_AMB = 0.28
# Sharp glint, softened
GLINT_GAIN = 0.70
GLINT_BLUR_PX = 2.4         # Gaussian radius at 2048
# Sheen kept off the mark, by the mark stencil
SHEEN_W_PROTECT = 0.55
# The glass's geometry and lighting colours (WARM_WHITE, SHEEN_COLOR, ...) are in icon_layers.


def screen(base, col, a):
    """Lerp toward a fixed colour by coverage a."""
    return base + (np.asarray(col, np.float32) - base) * a[..., None]


def over_rgb(under, col, a):
    """under is RGB float, col is RGB, a is coverage. Standard over, opaque under."""
    return under * (1 - a[..., None]) + np.asarray(col, np.float32) * a[..., None]


def _smootherstep(u):
    u = np.clip(u, 0, 1)
    return u * u * u * (u * (u * 6.0 - 15.0) + 10.0)


def _ease_to_zero(t, t0, t1):
    return 1.0 - _smootherstep((t - t0) / max(t1 - t0, 1e-6))


def _rim_geometry():
    """Distance into the tile over the rim width (unclipped), and which side faces the light."""
    s, N = L.SS, L.N
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    xx += 0.5; yy += 0.5
    cx = (L.TILE_X + L.TILE_W / 2) * s
    cy = (L.TILE_Y + L.TILE_W / 2) * s
    half, rad = L.TILE_W / 2 * s, L.TILE_R * s
    px, py = xx - cx, yy - cy
    qx, qy = np.abs(px) - (half - rad), np.abs(py) - (half - rad)
    ox, oy = np.maximum(qx, 0), np.maximum(qy, 0)
    ol = np.hypot(ox, oy)
    d = -(ol + np.minimum(np.maximum(qx, qy), 0) - rad)
    inside = np.clip(d + 0.5, 0, 1)
    sx, sy = np.sign(px), np.sign(py)
    corner = (qx > 0) & (qy > 0)
    gx = np.where(corner, ox / np.maximum(ol, 1e-6), (qx > qy).astype(np.float32)) * sx
    gy = np.where(corner, oy / np.maximum(ol, 1e-6), (qx <= qy).astype(np.float32)) * sy
    uin_x, uin_y = -gx, -gy
    R = L.RIM_FRAC * L.TILE_W * s
    t_raw = d / R
    om = 1 - np.clip(t_raw, 0, 1)
    slope = L.THICKNESS_RATIO * L.RIM_PROFILE_EXP * om ** (L.RIM_PROFILE_EXP - 1)
    nx, ny, nz = -slope * uin_x, -slope * uin_y, np.ones_like(slope)
    nl = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny = nx / nl, ny / nl
    Ld = np.array(L.LIGHT_DIR, np.float32)
    Ld /= np.linalg.norm(Ld)
    return dict(
        t_raw=t_raw, om=om, inside=inside,
        side_2d=np.clip(uin_x * Ld[0] + uin_y * Ld[1], 0, 1),
        lit_2d=np.clip(-(uin_x * Ld[0] + uin_y * Ld[1]), 0, 1),
        shade_side=np.clip(-(nx * Ld[0] + ny * Ld[1]), 0, 1),   # 3D normal, away from the light
    )


def _shade_map(pack, geo):
    inside, t_raw, om = geo['inside'], geo['t_raw'], geo['om']
    away = pack['rim_shade'] * RIMSHADE_MULT
    outer_w = OUTER_AMB + (1.0 - OUTER_AMB) * geo['shade_side']
    outer = OUTER_STRENGTH * (om ** OUTER_POWER) * outer_w * inside
    core = (away + outer) * _ease_to_zero(t_raw, CORE_EASE_T0, CORE_EASE_T1)
    tail_w = TAIL_AMB + (1.0 - TAIL_AMB) * geo['side_2d']
    tail = TAIL_STRENGTH * tail_w * _ease_to_zero(t_raw, FADE_T0, FADE_T1) * inside
    return np.clip(np.maximum(core, tail), 0, SHADE_CLIP)


def _highlight_map(pack, geo):
    inside, t_raw = geo['inside'], geo['t_raw']
    core = pack['highlight'] * HL_GAIN
    tail_w = HL_TAIL_AMB + (1.0 - HL_TAIL_AMB) * geo['lit_2d']
    tail = HL_TAIL_STRENGTH * tail_w * _ease_to_zero(t_raw, FADE_T0, FADE_T1) * inside
    return np.clip(np.maximum(core, tail), 0, 1)


def _soft_glint(glint):
    im = Image.fromarray((np.clip(glint, 0, 1) * 255).astype(np.uint8), 'L')
    im = im.filter(ImageFilter.GaussianBlur(radius=GLINT_BLUR_PX))
    return np.asarray(im, np.float32) / 255.0 * GLINT_GAIN


def _stencil(path):
    return np.asarray(Image.open(path).convert('L'), np.float32) / 255.0


_PACK = None
def maps():
    """Every colour-independent map: the baked glass, the two stencils, and the shade,
    highlight and glint derived from them."""
    global _PACK
    if _PACK is None:
        with np.load(LAYERS / 'layers.npz') as z:
            pack = {k: z[k] for k in z.files}
        pack['field_alpha'] = _stencil(FIELD_STENCIL)
        pack['w_alpha'] = _stencil(MARK_STENCIL)
        geo = _rim_geometry()
        pack['u_shade'] = _shade_map(pack, geo)
        pack['u_highlight'] = _highlight_map(pack, geo)
        pack['u_glint'] = _soft_glint(pack['glint'])
        _PACK = pack
    return _PACK


def compose(base=None, accent=None, ink=None, tint=None, size=1024):
    """Return a size×size RGBA uint8 image. Work is always at 2048, then Lanczos if needed."""
    base = np.array(L.hex_rgb(base or L.DEFAULTS['BASE']), np.float32)
    accent = L.hex_rgb(accent or L.DEFAULTS['ACCENT'])
    ink = L.hex_rgb(ink or L.DEFAULTS['FIELD_INK'])
    tint = np.array(L.hex_rgb(tint or L.DEFAULTS['TINT']), np.float32)
    pack = maps()
    N = L.N
    w = pack['w_alpha']
    disp = pack['displace']

    # Flat icon: BASE, then the Field, then the mark
    src = np.empty((N, N, 3), np.float32)
    src[:] = base
    src = over_rgb(src, ink, pack['field_alpha'])
    src = over_rgb(src, accent, w)

    # Refract: bilinear sample by the baked displacement
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    xx += 0.5; yy += 0.5
    out = L.bilinear(src, xx + disp[..., 0] - 0.5, yy + disp[..., 1] - 0.5)

    # Tint, highlight, Fresnel, then the rim shade
    out = screen(out, tint, pack['tint_strength'])
    out = screen(out, L.WARM_WHITE, pack['u_highlight'])
    out = screen(out, L.WARM_WHITE, pack['fresnel'])
    out = out * (1 - pack['u_shade'][..., None])

    # Extra Fresnel, white to tint
    fres2 = pack['fresnel_extra']
    green_w = pack['fresnel_green']
    fres_col = (1 - green_w)[..., None] * np.array(L.WARM_WHITE, np.float32) + green_w[..., None] * tint
    out = out + (fres_col - out) * fres2[..., None]

    # Sheen, kept off the mark
    sheen_a = np.clip(pack['sheen'] * (1.0 - SHEEN_W_PROTECT * w), 0, 1)
    out = screen(out, L.SHEEN_COLOR, sheen_a)

    # Softened glint, then the old glass
    out = screen(out, L.GLINT_COLOR, pack['u_glint'])
    out = out * (1 - pack['oldglass_dark'][..., None])
    out = screen(out, L.BUBBLE_RING_COLOR, pack['oldglass_ring'])
    out = screen(out, L.GLINT_COLOR, pack['oldglass_spark'])
    out = screen(out, L.WEAR_COLOR, pack['oldglass_wear'])
    out = np.clip(out, 0, 255)

    # Drop shadow and caustic under, glass over
    sh = np.clip(pack['shadow'] * SHADOW_MULT, 0, 1)
    a_c = pack['caustic']
    a_g = pack['tile_alpha']
    sh_adj = np.clip(sh * (1 - 0.80 * a_c), 0, 1)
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
