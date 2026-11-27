"""Generate original alpha-cutout tree textures for Quiet Roads.

Procedural only — no assets are downloaded or copied.
Run:  python tools/generate_trees.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 256
SS = 2                      # supersample factor
N = S * SS
OUT = Path(__file__).resolve().parent.parent / "assets"
OUT.mkdir(exist_ok=True)
rng = np.random.default_rng(77123)


def blank():
    return Image.new("RGBA", (N, N), (0, 0, 0, 0))


def save_rgba(name, im):
    im.resize((S, S), Image.LANCZOS).save(OUT / name, "WEBP", quality=90, method=6)
    print("wrote", OUT / name)


def normal_from_alpha(im, strength=2.4):
    a = np.asarray(im.getchannel("A")).astype(np.float32) / 255.0
    # blur the silhouette so normals are smooth, then derive a height field
    blurred = Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(SS * 1.2))
    h = np.asarray(blurred).astype(np.float32) / 255.0
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    n = np.dstack((-dx, -dy, np.ones_like(h)))
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    out = (n * 0.5 + 0.5) * 255
    return Image.fromarray(out.astype(np.uint8), "RGB").resize((S, S), Image.LANCZOS)


def draw_trunk(d, cx, base, top, w0, w1, color):
    d.polygon([
        (cx - w0, base), (cx + w0, base),
        (cx + w1, top), (cx - w1, top),
    ], fill=color)
    for _ in range(26):
        y = rng.uniform(top, base)
        t = (base - y) / (base - top)
        w = w0 * (1 - t) + w1 * t
        x = cx + rng.uniform(-w, w) * 0.8
        c = tuple(int(v * rng.uniform(0.7, 1.25)) for v in color[:3]) + (255,)
        d.line((x, y, x + rng.uniform(-4, 4) * SS, y + rng.uniform(2, 9) * SS), fill=c, width=SS)


def pine():
    im = blank()
    d = ImageDraw.Draw(im, "RGBA")
    cx, base, top = N / 2, N * 0.97, N * 0.13
    draw_trunk(d, cx, base, top * 2.4, 9 * SS, 4 * SS, (74, 55, 38, 255))

    # layered branch whorls, drawn back to front
    layers = 13
    for k in range(layers):
        t = k / (layers - 1)
        cy = base - t * (base - top) * 0.97
        half = (1 - t) ** 0.78 * N * 0.44 + N * 0.025
        thick = N * (0.075 - t * 0.042)
        shade = 0.72 + 0.28 * (1 - t) + rng.uniform(-0.06, 0.06)
        col = (
            int(38 * shade), int(72 * shade), int(46 * shade), 255
        )
        # soft triangular mass
        d.polygon([(cx - half, cy), (cx + half, cy), (cx, cy - thick * 2.1)], fill=col)
        # jagged needle fringe
        count = int(38 + half / (SS * 2.2))
        for _ in range(count):
            u = rng.uniform(-1, 1)
            x = cx + u * half
            y = cy + rng.uniform(-thick * 0.5, thick * 0.45)
            needle = rng.uniform(3, 10) * SS
            d.line((x, y, x + u * needle * 0.35, y - needle), fill=col, width=max(1, SS // 2))
        # lighter tips facing the sun
        if k % 2 == 0:
            d.arc((cx - half, cy - thick * 2.4, cx + half, cy + thick),
                  200, 340, fill=(int(70 * shade), int(105 * shade), int(64 * shade), 255), width=SS)

    # fine texture speckle inside the silhouette
    px = im.load()
    for _ in range(N * N // 5):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        r, g, b, a = px[x, y]
        if a > 180:
            f = rng.uniform(0.82, 1.18)
            px[x, y] = (int(min(255, r * f)), int(min(255, g * f)), int(min(255, b * f)), 255)
    return im


def broadleaf():
    im = blank()
    d = ImageDraw.Draw(im, "RGBA")
    cx, base, top = N / 2, N * 0.97, N * 0.30
    draw_trunk(d, cx, base, top, 11 * SS, 6 * SS, (82, 62, 43, 255))
    # trunk branches
    for side in (-1, 1):
        d.line((cx, base - N * 0.14, cx + side * N * 0.27, top + N * 0.10),
               fill=(70, 52, 37, 255), width=4 * SS)

    # canopy from many overlapping soft blobs
    centres = []
    for k in range(46):
        ang = rng.uniform(0, np.pi * 2)
        rad = rng.uniform(0, 0.36) * N
        centres.append((cx + np.cos(ang) * rad, top * 0.55 + np.sin(ang) * rad * 0.72 - N * 0.04))
    for k, (x, y) in enumerate(centres):
        r = rng.uniform(0.055, 0.115) * N
        shade = 0.72 + 0.28 * (1 - k / len(centres)) + rng.uniform(-0.08, 0.08)
        col = (int(58 * shade), int(92 * shade), int(48 * shade), 215)
        d.ellipse((x - r, y - r, x + r, y + r), fill=col)

    # leaf-edge detail
    px = im.load()
    for _ in range(N * N // 4):
        x, y = int(rng.integers(0, N)), int(rng.integers(0, N))
        r, g, b, a = px[x, y]
        if a > 120:
            f = rng.uniform(0.78, 1.22)
            px[x, y] = (int(min(255, r * f)), int(min(255, g * f)), int(min(255, b * f)), a)
    return im


for name, fn in [("tree_pine", pine), ("tree_broadleaf", broadleaf)]:
    im = fn()
    save_rgba(f"{name}.webp", im)
    normal_from_alpha(im).save(OUT / f"{name}_normal.webp", "WEBP", quality=88, method=6)
    print("wrote", OUT / f"{name}_normal.webp")
