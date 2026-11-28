"""Download the CC0 Poly Haven assets used by Quiet Roads.

All sources below are licensed CC0 1.0 (public domain dedication):
https://polyhaven.com/license

Textures are converted to WebP so the game remains a small static site.
HDRIs are kept as 1k Radiance files for Three.js' RGBELoader.
"""

from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "cc0"
OUT.mkdir(parents=True, exist_ok=True)

TEXTURES = {
    "asphalt_diff": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_diff_1k.jpg",
    "asphalt_nor": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_nor_gl_1k.jpg",
    "asphalt_rough": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_rough_1k.jpg",
    "grass_diff": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/grass_ground/grass_ground_diff_1k.jpg",
    "grass_nor": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/grass_ground/grass_ground_nor_gl_1k.jpg",
    "grass_rough": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/grass_ground/grass_ground_rough_1k.jpg",
    "sand_diff": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dense_sand/dense_sand_diff_1k.jpg",
    "sand_nor": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dense_sand/dense_sand_nor_gl_1k.jpg",
    "sand_rough": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dense_sand/dense_sand_rough_1k.jpg",
    "gravel_diff": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/gravel_ground_01/gravel_ground_01_diff_1k.jpg",
    "gravel_nor": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/gravel_ground_01/gravel_ground_01_nor_gl_1k.jpg",
    "rock_diff": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_ground_02/rock_ground_02_diff_1k.jpg",
    "rock_nor": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_ground_02/rock_ground_02_nor_gl_1k.jpg",
    "rock_rough": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_ground_02/rock_ground_02_rough_1k.jpg",
}

HDRIS = {
    "day": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kiara_5_noon_1k.hdr",
    "sunset": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kiara_8_sunset_1k.hdr",
    "night": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kiara_9_dusk_1k.hdr",
}


def fetch(url: str) -> bytes:
    req = Request(url, headers={"User-Agent": "quiet-roads-asset-fetch/1.0"})
    with urlopen(req, timeout=90) as res:
        return res.read()


for name, url in TEXTURES.items():
    dest = OUT / f"{name}.webp"
    if dest.exists():
        print(f"skip {dest.name}")
        continue
    print(f"fetch {name}.webp")
    image = Image.open(BytesIO(fetch(url))).convert("RGB")
    quality = 90 if name.endswith("_nor") else 82
    image.save(dest, "WEBP", quality=quality, method=6)

for name, url in HDRIS.items():
    dest = OUT / f"{name}.hdr"
    if dest.exists():
        print(f"skip {dest.name}")
        continue
    print(f"fetch {name}.hdr")
    dest.write_bytes(fetch(url))

print(f"done: {OUT}")
