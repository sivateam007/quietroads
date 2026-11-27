"""Generate original, seamless WebP textures for Quiet Roads.

No third-party assets are downloaded or copied. Everything is procedural.
Run:  python tools/generate_textures.py
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SIZE = 256
OUT = Path(__file__).resolve().parent.parent / "assets"
OUT.mkdir(exist_ok=True)


def noise(cells, rng):
    """Tileable value noise, periodic in both axes."""
    grid = rng.random((cells, cells))
    x = np.arange(SIZE) * cells / SIZE
    i = np.floor(x).astype(int) % cells
    f = x - np.floor(x)
    x0 = grid[np.ix_(i, i)]
    x1 = grid[np.ix_(i, (i + 1) % cells)]
    y0 = grid[np.ix_((i + 1) % cells, i)]
    y1 = grid[np.ix_((i + 1) % cells, (i + 1) % cells)]
    fx = f[None, :]
    fy = f[:, None]
    top = x0 * (1 - fx) + x1 * fx
    bottom = y0 * (1 - fx) + y1 * fx
    return top * (1 - fy) + bottom * fy


def fbm(rng, cells=(4, 8, 16, 32, 64), weights=(0.5, 0.25, 0.14, 0.07, 0.04)):
    return sum(w * noise(c, rng) for c, w in zip(cells, weights))


def save(name, arr):
    im = Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8), "RGB")
    im.save(OUT / name, "WEBP", quality=88, method=6)
    print("wrote", OUT / name)


def normal_from(height, strength=3.0):
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    n = np.dstack((-dx, -dy, np.ones_like(height)))
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def speckle(base, rng, count, radius, lo, hi, wrap=True):
    im = Image.fromarray(np.clip(base * 255, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y = rng.integers(0, SIZE, 2)
        c = tuple(int(v * 255) for v in rng.uniform(lo, hi, 3))
        for ox in (-SIZE, 0, SIZE) if wrap else (0,):
            for oy in (-SIZE, 0, SIZE) if wrap else (0,):
                d.ellipse((x + ox - radius, y + oy - radius, x + ox + radius, y + oy + radius), fill=c)
    return np.asarray(im).astype(np.float32) / 255.0


rng = np.random.default_rng(20261127)

# --- asphalt: dark grey grain with subtle patches -------------------------
h = fbm(rng)
asphalt = np.dstack([
    0.24 + h * 0.10,
    0.255 + h * 0.10,
    0.26 + h * 0.10,
])
asphalt = speckle(asphalt, rng, 2600, 1, 0.10, 0.42)
save("road_base.webp", asphalt)
save("road_normal.webp", normal_from(h, 2.2))

# --- grass: green mottling with fine specks --------------------------------
g = fbm(rng)
grass = np.dstack([
    0.27 + g * 0.20,
    0.40 + g * 0.26,
    0.21 + g * 0.14,
])
grass = speckle(grass, rng, 1800, 1, (0.18, 0.30, 0.12), (0.45, 0.62, 0.30))
save("grass.webp", grass)
save("grass_normal.webp", normal_from(g, 3.2))

# --- gravel: warm grey pebbles ---------------------------------------------
gr = fbm(rng, cells=(8, 16, 32, 64))
gravel = np.dstack([0.40 + gr * 0.18, 0.38 + gr * 0.17, 0.33 + gr * 0.15])
gravel = speckle(gravel, rng, 1400, 2, 0.22, 0.68)
save("gravel.webp", gravel)

# --- near / far ground detail (neutral multipliers, blended by mipmaps) ----
near = fbm(rng, cells=(32, 64, 128), weights=(0.5, 0.3, 0.2))
near_rgb = np.dstack([0.72 + near * 0.34] * 3)
save("ground_detail_near.webp", near_rgb)

far = fbm(rng, cells=(4, 8, 16), weights=(0.55, 0.3, 0.15))
far_rgb = np.dstack([0.78 + far * 0.26] * 3)
save("ground_detail_far.webp", far_rgb)

# --- worn paint: off-white with small dark chips ---------------------------
p = fbm(rng, cells=(16, 32, 64))
paint = np.dstack([0.86 + p * 0.12] * 3)
paint = speckle(paint, rng, 500, 1, 0.45, 0.78)
save("road_paint.webp", paint)

# --- rock: cool grey with warm flecks --------------------------------------
rk = fbm(rng, cells=(6, 12, 24, 48))
rock = np.dstack([0.38 + rk * 0.22, 0.39 + rk * 0.20, 0.36 + rk * 0.17])
rock = speckle(rock, rng, 900, 1, 0.22, 0.66)
save("rock.webp", rock)
save("rock_normal.webp", normal_from(rk, 2.8))

# --- grass and bush cards (RGBA) -------------------------------------------
def plant_card(blades, rng):
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas, "RGBA")
    for _ in range(blades):
        x = rng.uniform(6, SIZE - 6)
        y = SIZE - rng.uniform(2, 30)
        h = rng.uniform(45, 150)
        lean = rng.uniform(-26, 26)
        shade = rng.uniform(0.62, 1.0)
        col = (int(58 * shade), int(104 * shade), int(44 * shade), 255)
        d.line((x, y, x + lean, y - h), fill=col, width=rng.integers(1, 3))
        d.line((x + lean, y - h, x + lean + rng.uniform(-8, 8), y - h - 12), fill=col, width=1)
    return np.asarray(canvas).astype(np.float32) / 255.0

card = plant_card(180, rng)
Image.fromarray((card * 255).astype(np.uint8), "RGBA").save(OUT / "grass_card.webp", "WEBP", quality=88, method=6)
print("wrote", OUT / "grass_card.webp")

bush = plant_card(320, rng)
bush_im = Image.fromarray((bush * 255).astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(0.6))
bush_im.save(OUT / "bush_card.webp", "WEBP", quality=88, method=6)
print("wrote", OUT / "bush_card.webp")

# --- tyre tread: directional blocks with siping -----------------------------
tyre_h = np.zeros((SIZE, SIZE), dtype=np.float32)
for y in range(SIZE):
    for x in range(SIZE):
        v = (x + y * 0.55) % 34
        tyre_h[y, x] = 0.72 if v < 17 else 0.28
        if (x + y * 0.55) % 34 < 2:
            tyre_h[y, x] = 0.08
tyre_h = tyre_h * 0.7 + fbm(rng, cells=(16, 32, 64)) * 0.3
tyre = np.dstack([0.12 + tyre_h * 0.12] * 3)
save("tyre.webp", tyre)
save("tyre_normal.webp", normal_from(tyre_h, 4.0))

# --- generic noise (for LOD dissolve later) --------------------------------
n = fbm(rng)
save("noise.webp", np.dstack([n] * 3))
