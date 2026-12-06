"""Bake colour-independent layers for the Write-ist icon at 2048px (2x of the 1024 master).

Reads (never writes) the Field frame and the plain W in inputs/, and the v8 geometry
constants below. Writes only under layers/ and tmp/ (both git-ignored).
"""
from __future__ import annotations
import json, re, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

ROOT = Path(__file__).resolve().parent
LAYERS = ROOT / 'layers'
TMP = ROOT / 'tmp'
INPUTS = ROOT / 'inputs'
FINAL_SVG = INPUTS / 'plain-w.svg'            # the plain W on the tile (the 16-48 px art)
FIELD_HI = INPUTS / 'field-t167500.png'       # the Field animation frame at t=167.5s
NODE_CWD = ROOT                               # puppeteer-core resolves from design/icon/node_modules
RENDER = INPUTS / 'render_svg.mjs'

# --------------------------- constants (v8 B, 1x = 1024 canvas px) ---------------------------
SS = 2
N = 1024 * SS
TILE_X, TILE_Y, TILE_W, TILE_R = 100.0, 100.0, 824.0, 184.3288
# Field+W flat (same tune as the v6/v8 t=167.5s icon)
FIELD_OPACITY = 0.95
THIN = 0.22
THIN_BLUR = 6.0  # SVG user units; 12 px at 2048
# Glass (v8 B)
RIM_FRAC, REFRACT = 0.105, 0.42
RIM_PROFILE_EXP = 2.2
THICKNESS_RATIO = 0.75
REFRACT_POWER = 2.0
LIGHT_DIR = (-0.55, -0.62, 0.56)
SPEC_SHININESS = 9.0
SPEC_STRENGTH = 0.55
BOUNCE_STRENGTH = 0.14
FRESNEL_STRENGTH = 0.10
GLINT_STRENGTH = 0.95
GLINT_LEN, GLINT_THK = 15.0, 4.2
GLINT_DOT = 0.65
RIM_SHADE = 0.16
TINT_STRENGTH = 0.045
TINT_RIM_BOOST = 2.2
SHEEN_STRENGTH = 0.055
SHEEN_ANGLE = 48.0
SHEEN_CENTER = 0.22
SHEEN_WIDTH = 0.70
SHEEN_FALLOFF = 0.80
SHEEN_W_PROTECT = 0.55
FRESNEL_EXTRA = 0.07
FRESNEL_POWER = 3.4
FRESNEL_GREEN = 0.40
CAUSTIC_STRENGTH = 0.32
CAUSTIC_WIDTH = 8.0
CAUSTIC_OFFSET = (1.5, 3.5)
SHADOW_OFFSET = (0.0, 11.0)
SHADOW_BLUR = 15.0
SHADOW_ALPHA = 0.44
CONTACT_BLUR = 4.0
CONTACT_ALPHA = 0.26
AGE_STRENGTH = 1.0
AGE_WAVE_PX = 2.2
AGE_WAVE_SIGMA = 150.0
AGE_WAVE_LIGHT = 0.22
AGE_BUBBLES = 7
AGE_BUBBLE_R = (1.4, 3.6)
AGE_BUBBLE_A = 0.34
AGE_WEAR_LINES = 12
AGE_WEAR_SPECKS = 36
AGE_WEAR_A = 0.075
AGE_SEED = 7
W_KEEP_OUT = (240, 315, 790, 715)
# Lighting colours that are not theme tokens (stay fixed at compose)
WARM_WHITE = (255, 248, 232)
SHEEN_COLOR = (236, 242, 238)
CAUSTIC_COLOR = (255, 250, 236)
GLINT_COLOR = (255, 255, 255)
BUBBLE_RING_COLOR = (235, 240, 238)
WEAR_COLOR = (240, 244, 242)

# Default theme (must match v8)
DEFAULTS = dict(BASE='#1d2021', ACCENT='#fabd2f', FIELD_INK='#928374', TINT='#83a598')


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))


def blur_fft(a, s):
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.rfftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * s) ** 2 * (fx * fx + fy * fy))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape).astype(np.float32)


def bilinear(img, x, y):
    h, w = img.shape[:2]
    x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001)
    x0 = x.astype(np.int32); y0 = y.astype(np.int32)
    fx = (x - x0)[..., None]; fy = (y - y0)[..., None]
    a = img[y0, x0]; b = img[y0, x0 + 1]; c = img[y0 + 1, x0]; d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def save_preview8(name, a):
    Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8), 'L').save(LAYERS / name)


def render_svg(svg: str, out_prefix: Path, size: int) -> Path:
    out_prefix.parent.mkdir(parents=True, exist_ok=True)
    svg_path = out_prefix.with_suffix('.svg')
    svg_path.write_text(svg)
    subprocess.check_call(
        ['node', str(RENDER), str(svg_path), str(out_prefix), str(size)],
        cwd=str(NODE_CWD),
    )
    return Path(str(out_prefix) + f'-{size}.png')


def mark_and_tile_from_final():
    txt = FINAL_SVG.read_text()
    g = re.search(r'<g transform="([^"]+)" class="mark">(.*?)</g>', txt, re.S)
    return g.group(1), g.group(2).strip()


def field_and_w_svgs():
    """Same structure as v6/v8 flat icon, split so we can extract stencils."""
    import base64
    mark_tf, mark_paths = mark_and_tile_from_final()
    # Field mask at the tile size (1648 at 2x = 824 CSS)
    field = Image.open(FIELD_HI).convert('RGBA').resize((1648, 1648), Image.Resampling.LANCZOS)
    a = np.array(field)[:, :, 3]
    mask = np.zeros((*a.shape, 4), np.uint8)
    mask[:, :, :3] = 255
    mask[:, :, 3] = a
    mask_path = TMP / 'field-mask-1648.png'
    Image.fromarray(mask).save(mask_path)
    b64 = base64.b64encode(mask_path.read_bytes()).decode()
    X, Y, W, H, R = TILE_X, TILE_Y, TILE_W, TILE_W, TILE_R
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
  <g id="w-mark" transform="{mark_tf}">
{mark_paths}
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
    w_only = svg('<use href="#w-mark" fill="#ffffff"/>')
    return field_only, w_only


def extract_stencils():
    field_svg, w_svg = field_and_w_svgs()
    field_png = render_svg(field_svg, TMP / 'stencil-field', N)
    w_png = render_svg(w_svg, TMP / 'stencil-w', N)
    field_a = np.asarray(Image.open(field_png).convert('RGBA'), np.float32)[:, :, 3] / 255.0
    w_a = np.asarray(Image.open(w_png).convert('RGBA'), np.float32)[:, :, 3] / 255.0
    return field_a, w_a


def tile_and_maps():
    """Glass geometry, refraction (with old-glass), and lighting maps at 2048."""
    s = SS
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    xx += 0.5; yy += 0.5
    cx, cy = (TILE_X + TILE_W / 2) * s, (TILE_Y + TILE_W / 2) * s
    half, rad = TILE_W / 2 * s, TILE_R * s
    px, py = xx - cx, yy - cy
    qx, qy = np.abs(px) - (half - rad), np.abs(py) - (half - rad)
    ox, oy = np.maximum(qx, 0), np.maximum(qy, 0)
    ol = np.hypot(ox, oy)
    sdf = ol + np.minimum(np.maximum(qx, qy), 0) - rad
    d = -sdf
    inside = np.clip(d + 0.5, 0, 1)
    sx, sy = np.sign(px), np.sign(py)
    corner = (qx > 0) & (qy > 0)
    gx = np.where(corner, ox / np.maximum(ol, 1e-6), (qx > qy).astype(np.float32)) * sx
    gy = np.where(corner, oy / np.maximum(ol, 1e-6), (qx <= qy).astype(np.float32)) * sy
    uin_x, uin_y = -gx, -gy

    R = RIM_FRAC * TILE_W * s
    t = np.clip(d / R, 0, 1)
    om = 1 - t
    h_slope = RIM_PROFILE_EXP * om ** (RIM_PROFILE_EXP - 1)
    slope = THICKNESS_RATIO * h_slope
    nx, ny, nz = -slope * uin_x, -slope * uin_y, np.ones_like(slope)
    nl = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / nl, ny / nl, nz / nl

    disp = REFRACT * R * om ** REFRACT_POWER
    sxs = xx + uin_x * disp
    sys_ = yy + uin_y * disp

    age = AGE_STRENGTH
    wave_n = np.zeros_like(xx)
    rng = np.random.default_rng(AGE_SEED)
    if age > 0:
        def smooth_noise(sig):
            n = rng.standard_normal((N, N)).astype(np.float32)
            n = blur_fft(n, sig * s * 0.5)
            return n / (n.std() + 1e-9)
        wx_, wy_ = smooth_noise(AGE_WAVE_SIGMA), smooth_noise(AGE_WAVE_SIGMA)
        amp = AGE_WAVE_PX * s * age
        sxs = sxs + wx_ * amp * 0.5
        sys_ = sys_ + wy_ * amp * 0.5
        wave_n = wx_ * 0.5 + wy_ * 0.5

        bub = []
        tries = 0
        while len(bub) < AGE_BUBBLES and tries < 500:
            tries += 1
            bx = rng.uniform(TILE_X + 30, TILE_X + TILE_W - 30)
            by = rng.uniform(TILE_Y + 30, TILE_Y + TILE_W - 30)
            x0, y0, x1, y1 = W_KEEP_OUT
            if x0 < bx < x1 and y0 < by < y1:
                continue
            r = rng.uniform(*AGE_BUBBLE_R)
            bub.append((bx * s, by * s, r * s))
        ring = np.zeros_like(xx); dark = np.zeros_like(xx); spark = np.zeros_like(xx)
        for bx, by, r in bub:
            pad = int(r * 2.4) + 2
            xa, xb = int(bx) - pad, int(bx) + pad
            ya, yb = int(by) - pad, int(by) + pad
            ux, uy = xx[ya:yb, xa:xb] - bx, yy[ya:yb, xa:xb] - by
            rho = np.hypot(ux, uy) / r
            lens = np.where(rho < 1, 0.45 * (1 - rho ** 2), 0)
            sxs[ya:yb, xa:xb] -= ux * lens * age
            sys_[ya:yb, xa:xb] -= uy * lens * age
            facing = np.clip(
                (ux * LIGHT_DIR[0] + uy * LIGHT_DIR[1])
                / (np.hypot(ux, uy) + 1e-6) / np.hypot(*LIGHT_DIR[:2]), -1, 1)
            ring[ya:yb, xa:xb] = np.maximum(
                ring[ya:yb, xa:xb],
                np.exp(-((rho - 0.82) / 0.2) ** 2) * (0.35 + 0.65 * np.clip(-facing, 0, 1) ** 1.5))
            dark[ya:yb, xa:xb] = np.maximum(dark[ya:yb, xa:xb], np.exp(-((rho - 1.05) / 0.16) ** 2))
            sp = np.hypot(ux - LIGHT_DIR[0] * r * 0.45, uy - LIGHT_DIR[1] * r * 0.45) / (r * 0.28)
            spark[ya:yb, xa:xb] = np.maximum(spark[ya:yb, xa:xb], np.exp(-sp ** 2))
        wear = Image.new('L', (N, N), 0); dr = ImageDraw.Draw(wear)
        for _ in range(AGE_WEAR_LINES):
            x0 = rng.uniform(TILE_X, TILE_X + TILE_W) * s
            y0 = rng.uniform(TILE_Y, TILE_Y + TILE_W) * s
            a_ = rng.uniform(0, np.pi); ln = rng.uniform(25, 95) * s
            dr.line([(x0, y0), (x0 + np.cos(a_) * ln, y0 + np.sin(a_) * ln)],
                    fill=int(255 * rng.uniform(0.4, 1.0)), width=1)
        for _ in range(AGE_WEAR_SPECKS):
            x0 = rng.uniform(TILE_X, TILE_X + TILE_W) * s
            y0 = rng.uniform(TILE_Y, TILE_Y + TILE_W) * s
            r0 = rng.uniform(0.5, 1.4) * s * 0.7
            dr.ellipse([x0 - r0, y0 - r0, x0 + r0, y0 + r0], fill=int(255 * rng.uniform(0.4, 1.0)))
        wear_a = np.asarray(wear.filter(ImageFilter.GaussianBlur(0.6 * s * 0.5)), np.float32) / 255.0
    else:
        ring = dark = spark = wear_a = np.zeros_like(xx)

    # displacement in pixels relative to the source pixel (for bilinear at compose)
    dx = sxs - xx
    dy = sys_ - yy

    L = np.array(LIGHT_DIR, np.float32); L /= np.linalg.norm(L)
    def spec(Ld):
        Ld = np.array(Ld, np.float32); Ld /= np.linalg.norm(Ld)
        H = Ld + np.array([0, 0, 1], np.float32); H /= np.linalg.norm(H)
        flat_v = H[2] ** SPEC_SHININESS
        return np.clip(np.clip(nx * H[0] + ny * H[1] + nz * H[2], 0, 1) ** SPEC_SHININESS - flat_v, 0, 1) / (1 - flat_v)
    mod = 1 + AGE_WAVE_LIGHT * age * wave_n
    highlight = np.clip(spec(L) * SPEC_STRENGTH * mod + spec((-L[0], -L[1], L[2])) * BOUNCE_STRENGTH, 0, 1) * inside
    fresnel = (1 - nz) ** 2.0 * FRESNEL_STRENGTH * inside
    away = np.clip(-(nx * L[0] + ny * L[1]), 0, 1) * (1 - nz)
    rim_shade = np.clip(away * RIM_SHADE * 3.0, 0, 1)
    fresnel_extra = (1 - nz) ** FRESNEL_POWER * FRESNEL_EXTRA * inside
    fresnel_green = np.clip(FRESNEL_GREEN * np.clip(t, 0, 1), 0, 1)

    ang = np.deg2rad(SHEEN_ANGLE)
    u = (((xx / s) - TILE_X) * np.cos(ang) + ((yy / s) - TILE_Y) * np.sin(ang)) / (
        TILE_W * (abs(np.cos(ang)) + abs(np.sin(ang))))
    if age > 0:
        u = u + wave_n * 0.012 * age
    band = np.exp(-((u - SHEEN_CENTER) / max(SHEEN_WIDTH * 0.50, 1e-6)) ** 2)
    band = band * (1 - SHEEN_FALLOFF * np.clip(u, 0, 1) ** 1.15)
    sheen = np.clip(band * SHEEN_STRENGTH, 0, 1) * inside

    tint_a = TINT_STRENGTH * (1 + TINT_RIM_BOOST * om ** 1.5) * inside

    # glint
    arc_c = (TILE_X + TILE_R) * s
    gr = (TILE_R - 0.42 * RIM_FRAC * TILE_W) * s
    ang_g = np.deg2rad(225.0)
    gcx, gcy = arc_c + gr * np.cos(ang_g), arc_c + gr * np.sin(ang_g)
    tx_, ty_ = -np.sin(ang_g), np.cos(ang_g)
    rx_, ry_ = xx - gcx, yy - gcy
    al = rx_ * tx_ + ry_ * ty_; ac = rx_ * np.cos(ang_g) + ry_ * np.sin(ang_g)
    glint = np.exp(-(al / (GLINT_LEN * s)) ** 2 - (ac / (GLINT_THK * s)) ** 2) * GLINT_STRENGTH
    dx2, dy2 = gcx + tx_ * 34 * s, gcy + ty_ * 34 * s
    dot = np.exp(-((xx - dx2) ** 2 + (yy - dy2) ** 2) / (2.4 * s) ** 2) * GLINT_DOT
    glint = np.clip(glint + dot, 0, 1) * inside

    # shadow + caustic (alpha maps)
    mask = Image.fromarray((inside * 255).astype(np.uint8), 'L')
    def shadow(blur_s, alpha, off):
        m = Image.new('L', mask.size, 0)
        m.paste(mask, (int(off[0] * s), int(off[1] * s)))
        return np.asarray(m.filter(ImageFilter.GaussianBlur(blur_s * s)), np.float32) / 255 * alpha
    sh = np.clip(shadow(SHADOW_BLUR, SHADOW_ALPHA, SHADOW_OFFSET) + shadow(CONTACT_BLUR, CONTACT_ALPHA, (0, 3.5)), 0, 1)

    ox_, oy_ = CAUSTIC_OFFSET[0] * s, CAUSTIC_OFFSET[1] * s
    d_shift = bilinear(d[..., None], xx - 0.5 - ox_, yy - 0.5 - oy_)[..., 0]
    outside = -d_shift
    peak = CAUSTIC_WIDTH * 0.40 * s
    width = CAUSTIC_WIDTH * s
    fringe = np.exp(-((outside - peak) / max(width * 0.55, 1e-6)) ** 2)
    fringe = fringe * (1 - np.clip(d_shift + 0.5, 0, 1)) * np.clip(sh / max(SHADOW_ALPHA, 1e-6), 0, 1)
    side = np.clip((gx * 0.35 + gy * 0.65), 0, 1)
    fringe = fringe * (0.65 + 0.35 * side)
    caustic = np.clip(fringe * CAUSTIC_STRENGTH, 0, 1)

    maps = dict(
        tile_alpha=inside,
        tint_strength=tint_a,
        highlight=highlight,
        fresnel=fresnel,
        fresnel_extra=fresnel_extra,
        fresnel_green=fresnel_green,
        sheen=sheen,
        glint=glint,
        rim_shade=rim_shade,
        oldglass_dark=dark * 0.30 * age,
        oldglass_ring=np.clip(ring * AGE_BUBBLE_A * age, 0, 1) * inside,
        oldglass_spark=np.clip(spark * AGE_BUBBLE_A * 1.4 * age, 0, 1) * inside,
        oldglass_wear=wear_a * AGE_WEAR_A * age * inside,
        shadow=sh,
        caustic=caustic,
    )
    return maps, np.stack([dx, dy], axis=-1).astype(np.float32), (xx, yy)


def bake():
    LAYERS.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    print('extracting Field + W stencils (Chrome, 2048)…')
    field_a, w_a = extract_stencils()
    print('computing glass maps…')
    maps, disp, _ = tile_and_maps()
    maps['field_alpha'] = field_a
    maps['w_alpha'] = w_a
    np.savez_compressed(LAYERS / 'layers.npz', displace=disp, **maps)
    for name, a in maps.items():
        save_preview8(f'{name}.png', a)
    mag = np.hypot(disp[..., 0], disp[..., 1])
    save_preview8('displace-magnitude.png', mag / (mag.max() + 1e-6))
    (LAYERS / 'manifest.json').write_text(json.dumps({
        'size': N,
        'ss': SS,
        'defaults': DEFAULTS,
        'maps': sorted(maps),
        'archive': 'layers.npz  # float32 maps + displace (H,W,2) pixel offsets at 2048',
        'previews': '8-bit PNGs of each map, for inspection only; compose.py reads layers.npz',
    }, indent=2))
    print('baked', len(maps), 'maps + displace to', LAYERS)


if __name__ == '__main__':
    bake()
