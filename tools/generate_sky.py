"""Generate original sky textures (clouds + moon) for Quiet Roads.

Procedural only — no third-party assets.
Run:  python tools/generate_sky.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "assets"
OUT.mkdir(exist_ok=True)
rng = np.random.default_rng(90210)


def tile_noise(w, h, cells_x, cells_y):
    gx = np.arange(w) * cells_x / w
    gy = np.arange(h) * cells_y / h
    ix = np.floor(gx).astype(int) % cells_x
    iy = np.floor(gy).astype(int) % cells_y
    fx = gx - np.floor(gx)
    fy = gy - np.floor(gy)
    grid = rng.random((cells_y, cells_x))
    top = grid[np.ix_(iy, ix)] * (1 - fx[None, :]) + grid[np.ix_(iy, (ix + 1) % cells_x)] * fx[None, :]
    bot = grid[np.ix_((iy + 1) % cells_y, ix)] * (1 - fx[None, :]) + grid[np.ix_((iy + 1) % cells_y, (ix + 1) % cells_x)] * fx[None, :]
    return top * (1 - fy[:, None]) + bot * fy[:, None]


W, H = 512, 256
f = sum(w * tile_noise(W, H, cx, cy) for cx, cy, w in
        [(4, 3, 0.5), (8, 5, 0.26), (16, 9, 0.14), (32, 18, 0.07), (64, 36, 0.03)])
# cloud coverage: soft threshold with a bright top and shaded underside
alpha = np.clip((f - 0.46) * 3.6, 0, 1)
alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1))).astype(np.float32) / 255
shade = 0.72 + 0.28 * np.clip((f - 0.45) * 2.2, 0, 1)
rgb = np.dstack([np.full_like(f, 0.96 * shade), np.full_like(f, 0.97 * shade), np.ones_like(f) * shade])
clouds = np.dstack([rgb, alpha])
Image.fromarray((clouds * 255).astype(np.uint8), "RGBA").save(OUT / "clouds.webp", "WEBP", quality=88, method=6)
print("wrote", OUT / "clouds.webp")

# moon disc with faint maria and soft limb
S = 128
y, x = np.mgrid[0:S, 0:S]
r = np.sqrt((x - S / 2) ** 2 + (y - S / 2) ** 2) / (S / 2)
disc = np.clip((1.0 - r) * 12, 0, 1)
m = tile_noise(S, S, 6, 6) * 0.5 + tile_noise(S, S, 14, 14) * 0.3 + tile_noise(S, S, 32, 32) * 0.2
base = 0.82 + m * 0.18
maria = np.clip((tile_noise(S, S, 5, 5) - 0.56) * 2.6, 0, 1) * 0.22
base -= maria
rgb = np.dstack([base * 0.98, base * 0.99, base])
moon = np.dstack([rgb, disc])
Image.fromarray((np.clip(moon, 0, 1) * 255).astype(np.uint8), "RGBA").save(OUT / "moon.webp", "WEBP", quality=90, method=6)
print("wrote", OUT / "moon.webp")
