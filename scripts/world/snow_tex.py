"""Tileable snow PBR set (diffuse, normal, ARM) generated from noise: no third-party images.
Writes public/textures/snow_{diff,nor,arm}.jpg and a darker packed-slush variant for the road."""
import os, sys
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'soldier'))
from textures import fbm, normal_from  # noqa: E402  (periodic noise helpers)

N = 1024
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'textures')


def save(a, name, q):
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=q)


def snow(prefix, base, shade, grit):
    drift = fbm(11, 3, 4, size=N)                  # large soft drifts
    wind = fbm(12, 14, 3, size=N)                  # wind ripples
    grain = fbm(13, 220, 2, size=N)                # fine crystals
    h = 0.55 * drift + 0.3 * wind + 0.15 * grain
    base = np.array(base) / 255.0
    shade = np.array(shade) / 255.0
    t = np.clip((drift - 0.35) * 1.6, 0, 1)[..., None]
    col = shade * (1 - t) + base * t
    col = col * (0.94 + 0.1 * grain[..., None])
    # a few dirty / trampled flecks
    dirt = (fbm(14, 40, 3, size=N) > 0.74)[..., None] * grit
    col = col * (1 - dirt) + np.array([0.45, 0.42, 0.4]) * dirt
    save(col, f'{prefix}_diff.jpg', 88)
    save(normal_from(h, 4.0), f'{prefix}_nor.jpg', 88)
    rough = 0.62 + 0.25 * (1 - grain)
    arm = np.stack([0.9 + 0.1 * drift, rough, np.zeros_like(h)], -1)
    save(arm, f'{prefix}_arm.jpg', 88)


snow('snow', (246, 250, 255), (205, 220, 238), 0.0)
snow('slush', (176, 180, 186), (128, 130, 134), 0.5)
print('ok')
