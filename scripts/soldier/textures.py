"""Clean, tileable 2K PBR fabric for the soldier: camo (uniform, helmet cover), nylon (vest), leather (gloves).
Everything is generated here from noise: no third-party images. Each set is albedo + normal + ORM (G rough, B metal)."""
import io

import numpy as np
from PIL import Image

SIZE = 2048


def fbm(seed, cycles, octaves=4, gain=0.5, size=SIZE):
    """Periodic value noise (so it tiles) built in the frequency domain; 0..1."""
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(size)[:, None] * size
    fx = np.fft.rfftfreq(size)[None, :] * size
    f = np.hypot(fx, fy)
    spec = np.zeros(f.shape, dtype=np.complex128)
    for o in range(octaves):
        c = cycles * 2 ** o
        band = np.exp(-((f - c) ** 2) / (2 * (c * 0.45 + 0.5) ** 2))
        spec += band * (gain ** o) * (rng.standard_normal(f.shape) + 1j * rng.standard_normal(f.shape))
    n = np.fft.irfft2(spec, s=(size, size))
    n -= n.min()
    return n / n.max()


def cover(n, fraction, soft=0.012):
    """Soft mask of the brightest `fraction` of a noise field: clean, antialiased shapes."""
    t = np.quantile(n, 1 - fraction)
    x = np.clip((n - t) / (soft * 2) + 0.5, 0, 1)
    return x * x * (3 - 2 * x)


def weave(size=SIZE, period=7.0, twill=True):
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    k = 2 * np.pi / period
    h = 0.5 + 0.25 * np.sin(k * (x + (y if twill else 0))) + 0.25 * np.sin(k * (y - (x if twill else 0)) * 0.5)
    return h


def normal_from(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    n = np.stack([-dx * strength, dy * strength, np.ones_like(h)], -1)  # y flipped: glTF normal maps are +Y up
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def hexrgb(s):
    return np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64) / 255


def paint(layers, base):
    out = np.ones((SIZE, SIZE, 3)) * hexrgb(base)
    for colour, mask in layers:
        out = out * (1 - mask[..., None]) + hexrgb(colour) * mask[..., None]
    return out


def pack(albedo, normal, rough, name, size=SIZE):
    """`size` is the albedo and normal resolution; the roughness map is smooth, so it is always 512."""
    def jpg(a, q, px):
        im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
        if px != SIZE:
            im = im.resize((px, px), Image.LANCZOS)
        b = io.BytesIO()
        im.save(b, 'JPEG', quality=q)
        return b.getvalue()
    orm = np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1)
    return {'albedo': jpg(albedo, 90, size), 'normal': jpg(normal, 82, size), 'orm': jpg(orm, 88, 512)}


def camo():
    w = weave(period=6.5)
    layers = [
        ('#6b6a3d', cover(fbm(11, 5), 0.42)),   # olive blotches
        ('#8c7a50', cover(fbm(23, 7), 0.30)),   # coyote
        ('#4a3b28', cover(fbm(37, 9), 0.20)),   # brown
        ('#34382a', cover(fbm(41, 18, 3), 0.07, 0.02)),  # small dark flecks
    ]
    a = paint(layers, '#b1a174') * (0.9 + 0.1 * w[..., None])
    h = 0.55 * w + 0.45 * (cover(fbm(11, 5), 0.42, 0.01) * 0.2)  # the print stands a hair proud
    r = 0.88 - 0.1 * w + 0.04 * fbm(5, 40, 2)
    return pack(a, normal_from(h, 5.0), r, 'camo')


def nylon():
    w = weave(period=8.0, twill=False)
    a = paint([('#4f4d36', cover(fbm(51, 14, 3), 0.4, 0.05) * 0.5)], '#66644a') * (0.86 + 0.14 * w[..., None])
    h = w + 0.15 * fbm(52, 90, 2)
    r = 0.82 - 0.08 * w
    return pack(a, normal_from(h, 7.0), r, 'nylon', 1024)  # the vest and gloves are small on screen: 1K is plenty


def leather():
    """Gloves: grey-olive suede with worn lighter patches, darker knuckle-side seams and a fine grain."""
    g = fbm(61, 110, 3)
    wear = cover(fbm(62, 9, 3), 0.28, 0.06)
    a = paint([('#6d6250', wear * 0.7), ('#2a251d', cover(fbm(64, 4, 2), 0.2, 0.05) * 0.6)], '#443c30') * (0.9 + 0.2 * g[..., None])
    r = 0.5 + 0.15 * fbm(63, 8, 2) - 0.1 * g
    return pack(a, normal_from(g + 0.3 * wear, 1.6), r, 'leather', 1024)


def boot():
    """Boots: black-brown leather, creased, scuffed pale at the toe and heel, polished where it rubs."""
    g = fbm(71, 140, 3)
    crease = fbm(72, 12, 3)
    scuff = cover(fbm(73, 16, 4), 0.22, 0.03)
    dust = cover(fbm(74, 5, 3), 0.3, 0.1)
    a = paint([('#4d3a2b', scuff * 0.75), ('#7a6548', dust * 0.35)], '#231a14') * (0.82 + 0.3 * g[..., None])
    h = 0.55 * g + 0.45 * np.abs(crease - 0.5) * 2
    r = 0.55 - 0.25 * (1 - scuff) * (1 - crease) + 0.25 * scuff
    return pack(a, normal_from(h, 6.0), r, 'boot', 1024)


def build():
    return {'camo': camo(), 'nylon': nylon(), 'leather': leather(), 'boot': boot()}
