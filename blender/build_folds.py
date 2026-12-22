"""Normal map for the jersey sewing pattern: drape, sleeve bunching, seams.

    blender -b --factory-startup -P blender/build_folds.py
Pattern layout matches JERSEY_* in build_players.py: front above, back below.
"""
import bpy, numpy as np
from pathlib import Path

W, H, SCALE = 1024, 1216, 640
rng = np.random.default_rng(11)


def noise(shape, cells):
    """Smooth value noise from an interpolated random grid."""
    gy, gx = cells
    g = rng.normal(size=(gy + 3, gx + 3))
    y, x = np.linspace(0, gy, shape[0]), np.linspace(0, gx, shape[1])
    iy, ix = y.astype(int), x.astype(int)
    fy, fx = y - iy, x - ix
    fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None]
    at = lambda a, b: g[np.ix_(iy + a, ix + b)]
    return (at(0, 0) * (1 - fx) + at(0, 1) * fx) * (1 - fy) + (at(1, 0) * (1 - fx) + at(1, 1) * fx) * fy


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


panels = []
for back in (0, 1):
    h = H // 2
    x = (np.arange(W) + 0.5 - W / 2)[None] / SCALE * np.ones((h, 1))
    z = 0.72 + (h - np.arange(h) - 0.5)[:, None] / SCALE * np.ones((1, W))
    r = np.abs(x)
    arm = step(0.25, 0.31, r)
    warp = 0.03 * noise((h, W), (9, 14))
    ridge = lambda p: (1 - np.abs(np.sin(p))) ** 1.6
    # torso: long folds fan from the armpits and loosen toward the hem
    fan = np.arctan2(r - 0.27 + warp, 1.52 - z)
    torso = ridge(fan * 13 + 9 * warp) * step(1.5, 1.2, z) * (0.35 + 0.65 * step(1.2, 0.95, z))
    torso += 0.5 * ridge(x * 26 + 40 * warp) * step(1.12, 0.95, z)
    torso *= 0.6 + 0.4 * noise((h, W), (5, 8))
    # sleeves: rings bunch at the elbow and above the glove
    bunch = np.exp(-((r - 0.47) / 0.07) ** 2) + 0.7 * np.exp(-((r - 0.64) / 0.05) ** 2) + 0.25
    sleeve = ridge(r * 95 + 55 * warp + 10 * (z - 1.52)) * bunch
    height = 0.0075 * torso * (1 - arm) + 0.0060 * sleeve * arm + 0.0012 * noise((h, W), (40, 66))
    # double-needle stitching at hem, armhole and cuff
    for d in (x * 0 + np.abs(z - 0.95), np.abs(r - (0.275 + 0.03 * (z - 1.5))), np.abs(r - 0.665)):
        height -= 0.0011 * np.exp(-((d - 0.004) / 0.0016) ** 2)
    panels.append(height)

image = np.empty((H, W, 4), np.float32)
for k, height in enumerate(panels):
    gy, gx = np.gradient(height * SCALE)
    n = np.stack([-gx, gy, np.ones_like(gx)], 2)  # rows run down, green is up
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    image[k * H // 2:(k + 1) * H // 2, :, :3] = n * 0.5 + 0.5
image[..., 3] = 1
out = Path(__file__).resolve().parent.parent / 'public/assets/textures/jersey_folds.jpg'
img = bpy.data.images.new('folds', W, H)
img.colorspace_settings.name = 'Non-Color'
img.pixels.foreach_set(image[::-1].ravel())
img.file_format = 'JPEG'
img.save(filepath=str(out), quality=88)
print('WROTE', out, out.stat().st_size)
