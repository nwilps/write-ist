"""Export the Tauri icon set, per-size PNGs, .ico, .icns, and a sizes contact sheet.

The plain mark (inputs/mark.svg: the tile and the three bars, no Field, no glass) is used at the
smallest sizes; the glass compose is used above that: plain at 16-48, glass from 64 up (see PLAIN_MAX).

Needs layers/layers.npz (python icon_layers.py), the stencils in inputs/ (python make_stencils.py),
Chrome for the plain render and, for the .icns, `pip install icnsutil`.
Writes sizes/, tauri-icons/, demo/ (all git-ignored) and the masters/. Copy tauri-icons/*
over src-tauri/icons/ to ship.
"""
from __future__ import annotations
import io, subprocess, time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import compose
import make_stencils as S

ROOT = Path(__file__).resolve().parent
SIZES_DIR = ROOT / 'sizes'
MASTERS = ROOT / 'masters'
TAURI = ROOT / 'tauri-icons'
DEMO = ROOT / 'demo'
MARK_SVG = S.MARK_SVG
TAN = '#d5c4a1'

# Sizes at or below this use the plain mark.
PLAIN_MAX = 48  # 64 is the first size where the glass reads and the mark stays clean


def render_plain_2048() -> Image.Image:
    png = S.render_svg(MARK_SVG.read_text(), S.TMP / 'plain-mark', 2048)
    return Image.open(png).convert('RGBA')


def down(im, s):
    return im.resize((s, s), Image.Resampling.LANCZOS)


def on_tan(im):
    bg = Image.new('RGBA', im.size, TAN)
    bg.alpha_composite(im.convert('RGBA'))
    return bg.convert('RGB')


def write_ico(path: Path, frames: list[Image.Image]):
    """Multi-size ICO with a PNG payload per size (Vista+). Pillow's built-in ICO
    writer cannot store a *different* image at each size, which we need (plain vs lens)."""
    import io, struct
    blobs, ents, offset = [], [], 6 + 16 * len(frames)
    for im in frames:
        im = im.convert('RGBA')
        buf = io.BytesIO(); im.save(buf, format='PNG')
        raw = buf.getvalue()
        w, h = im.size
        ents.append((0 if w >= 256 else w, 0 if h >= 256 else h, len(raw), offset))
        blobs.append(raw); offset += len(raw)
    out = bytearray(struct.pack('<HHH', 0, 1, len(frames)))
    for w, h, n, off in ents:
        out += struct.pack('<BBBBHHII', w, h, 0, 0, 1, 32, n, off)
    for raw in blobs:
        out += raw
    Path(path).write_bytes(bytes(out))


def write_icns(path: Path, by_size: dict[int, Image.Image]):
    """Modern PNG icns slots used by the current app icon.icns."""
    import icnsutil  # only needed for the .icns
    # ic11=16@2x(32), ic12=32@2x(64), ic07=128, ic13=128@2x(256),
    # ic08=256, ic14=256@2x(512), ic09=512, ic10=512@2x(1024)
    key_for = {
        ('ic11', 32), ('ic12', 64), ('ic07', 128), ('ic13', 256),
        ('ic08', 256), ('ic14', 512), ('ic09', 512), ('ic10', 1024),
    }
    icns = icnsutil.IcnsFile()
    tmp = S.TMP / 'icns-parts'
    tmp.mkdir(parents=True, exist_ok=True)
    used = set()
    for key, s in key_for:
        im = by_size[s]
        p = tmp / f'{key}.png'
        im.save(p)
        icns.add_media(key, file=str(p), force=True)
        used.add(s)
    # 16x16 has no modern png slot besides packing into legacy types; add icp4 if guess works
    p16 = tmp / '16x16.png'
    by_size[16].save(p16)
    try:
        icns.add_media(file=str(p16), force=True)
    except Exception as e:
        print('note: 16x16 icns slot:', e)
    icns.write(str(path))
    print('icns wrote', path, 'bytes', path.stat().st_size)


def contact_sheet(lens: dict, plain: dict, plain_max: int, path: Path):
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 16)
    font2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
    order = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
    # row of each size at true pixel size, grouped, plus a 48 compare
    pad, label_h, row_gap = 20, 44, 24
    # first row: 16..256 at true size (512 and 1024 on their own rows)
    def row_w(sizes):
        return pad + sum(s + pad for s in sizes)
    W = max(row_w([16, 24, 32, 48, 64, 128, 256]), 512 + pad * 2, 1024 + pad * 2, 900)
    # 48 compare: plain | lens, true size, with labels
    H = label_h + 256 + row_gap + label_h + 48 + row_gap + label_h + 512 + row_gap + label_h + 1024 + pad
    sheet = Image.new('RGB', (W, H), TAN)
    d = ImageDraw.Draw(sheet)
    x, y = pad, 8
    d.text((x, y), f'Export sizes  —  plain mark at ≤{plain_max}px,  glass above', fill='#1d2021', font=font)
    y = label_h
    for s in (16, 24, 32, 48, 64, 128, 256):
        im = (plain if s <= plain_max else lens)[s]
        sheet.paste(on_tan(im), (x, y))
        kind = 'plain' if s <= plain_max else 'lens'
        d.text((x, y + s + 2), f'{s}  {kind}', fill='#3c3836', font=font2)
        x += s + pad
    # 48 comparison, to the right of the 256 if space, else under
    y48 = y + 256 + row_gap
    d.text((pad, y48), '48 comparison (not necessarily the shipped choice)', fill='#1d2021', font=font)
    y48 += 22
    sheet.paste(on_tan(plain[48]), (pad, y48))
    d.text((pad, y48 + 48 + 2), '48 plain', fill='#3c3836', font=font2)
    sheet.paste(on_tan(lens[48]), (pad + 48 + 24, y48))
    d.text((pad + 48 + 24, y48 + 48 + 2), '48 lens', fill='#3c3836', font=font2)
    y = y48 + 48 + 28
    d.text((pad, y), '512 lens', fill='#1d2021', font=font)
    y += 20
    sheet.paste(on_tan(lens[512]), (pad, y))
    y += 512 + 16
    d.text((pad, y), '1024 lens  (master, with shadow on the padded canvas)', fill='#1d2021', font=font)
    y += 20
    # if 1024 is wider than W, the sheet already sized for it
    sheet.paste(on_tan(lens[1024]), (pad, y))
    sheet.save(path)
    print('contact', path, sheet.size)


def main():
    print('rendering the plain mark at 2048 from inputs/mark.svg…')
    plain2048 = render_plain_2048()
    MASTERS.mkdir(exist_ok=True)
    plain2048.resize((1024, 1024), Image.LANCZOS).save(MASTERS / 'write-ist-icon-plain-1024.png')
    print('composing the 2048 glass icon (Gruvbox dark) then downsampling sizes…')
    t0 = time.perf_counter()
    lens2048 = compose.compose(size=2048)
    print(f'  lens 2048 in {(time.perf_counter()-t0)*1000:.0f} ms')
    lens, plain = {}, {}
    SIZES_DIR.mkdir(exist_ok=True)
    for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024, 2048):
        lens[s] = down(lens2048, s) if s != 2048 else lens2048
        plain[s] = down(plain2048, s) if s != 2048 else plain2048
        lens[s].save(SIZES_DIR / f'lens-{s}.png')
        plain[s].save(SIZES_DIR / f'plain-{s}.png')
    lens[1024].save(MASTERS / 'write-ist-icon-1024.png')

    def shipped(s):
        return plain[s] if s <= PLAIN_MAX else lens[s]

    # The Tauri set: same filenames and pixel sizes as src-tauri/icons/.
    TAURI.mkdir(exist_ok=True)
    for name, s in (('32x32.png', 32), ('64x64.png', 64), ('128x128.png', 128),
                    ('128x128@2x.png', 256), ('icon.png', 512)):
        shipped(s).save(TAURI / name)
    write_ico(TAURI / 'icon.ico', [shipped(s) for s in (16, 24, 32, 48, 64, 256)])
    write_icns(TAURI / 'icon.icns', {s: shipped(s) for s in (16, 32, 64, 128, 256, 512, 1024)})
    for ext in ('ico', 'icns'):
        (MASTERS / f'write-ist-icon.{ext}').write_bytes((TAURI / f'icon.{ext}').read_bytes())

    DEMO.mkdir(exist_ok=True)
    contact_sheet(lens, plain, PLAIN_MAX, DEMO / 'icon-sizes.png')


if __name__ == '__main__':
    main()
