"""Split soldier.glb into five materials (skin kept, helmet, vest, gloves, uniform) with 2K PBR fabric.

  python scripts/soldier/build_soldier.py            # rewrites public/models/soldier.glb in place from itself

Reads the current soldier.glb (so run it once on the original; it refuses to run on an already split file), sorts every
triangle (classify.py), gives the non-skin triangles box-projected UVs so the fabric tiles at a real-world scale, and
adds the generated textures (textures.py)."""
import copy
import sys

import numpy as np

import classify
import glb
import hands
import textures

PATH = 'public/models/soldier.glb'
# material -> (class index, texture set, metres per tile, base colour factor)
MATS = {
    'helmet': (1, 'camo', 1.0, [1.05, 1.0, 0.92, 1.0]),
    'vest': (2, 'nylon', 0.5, [1, 1, 1, 1]),
    'gloves': (3, 'leather', 0.22, [1, 1, 1, 1]),
    'boots': (5, 'boot', 0.3, [1, 1, 1, 1]),
    'uniform': (4, 'camo', 1.9, [1, 1, 1, 1]),
}


def box_uv(P, N, tri, tile):
    """Per triangle: project along the axis its face points at the most."""
    f = P[tri]
    n = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])
    ax = np.argmax(np.abs(n), axis=1)
    uv = np.zeros((len(tri), 3, 2), dtype=np.float32)
    for k, (a, b) in enumerate(((1, 2), (0, 2), (0, 1))):  # facing x: (y,z); facing y: (x,z); facing z: (x,y)
        m = ax == k
        uv[m, :, 0] = f[m][:, :, a] / tile
        uv[m, :, 1] = -f[m][:, :, b] / tile
    return uv


def main():
    j, b, d = classify.load(PATH)
    if len(j['meshes'][0]['primitives']) > 1:
        sys.exit('soldier.glb is already split')
    cls, _ = classify.classify(d)
    P, N, UV, J, W, I = d['P'], d['N'], d['UV'], d['J'], d['W'], d['I']
    tri = I.reshape(-1, 3)
    # the glove mesh is a spiky mitten: drop it, grow real fingers instead (hands.py)
    keep = cls != 3
    tri, cls = tri[keep], cls[keep]
    hp, hn, hb, ht = hands.build(j, b)
    n0 = len(P)
    P = np.concatenate([P, hp.astype(P.dtype)])
    N = np.concatenate([N, hn.astype(N.dtype)])
    UV = np.concatenate([UV, np.zeros((len(hp), 2), UV.dtype)])
    J = np.concatenate([J, np.stack([hb, np.zeros_like(hb), np.zeros_like(hb), np.zeros_like(hb)], 1).astype(J.dtype)])
    W = np.concatenate([W, np.tile(np.array([1.0, 0, 0, 0], W.dtype), (len(hp), 1))])
    tri = np.concatenate([tri, (ht + n0).astype(tri.dtype)])
    cls = np.concatenate([cls, np.full(len(ht), 3)])
    parts = [P, N, UV, J, W]
    new_idx = {}
    base = len(P)
    for name, (c, _, tile, _) in MATS.items():
        t = tri[cls == c]
        if not len(t):
            new_idx[name] = np.zeros(0, np.uint32)
            continue
        flat = t.ravel()
        uv = box_uv(P, N, t, tile).reshape(-1, 2)
        parts_n = [P[flat], N[flat], uv, J[flat], W[flat]]
        parts = [np.concatenate([a, c_]) for a, c_ in zip(parts, parts_n)]
        new_idx[name] = (np.arange(len(flat)) + base).astype(np.uint32)
        base += len(flat)
    P2, N2, UV2, J2, W2 = [x.astype(old.dtype) for x, old in zip(parts, (P, N, UV, J, W))]
    pr = j['meshes'][0]['primitives'][0]
    attrs = {
        'POSITION': glb.add_accessor(j, b, P2, 'VEC3', 34962),
        'NORMAL': glb.add_accessor(j, b, N2, 'VEC3', 34962),
        'TEXCOORD_0': glb.add_accessor(j, b, UV2, 'VEC2', 34962),
        'JOINTS_0': glb.add_accessor(j, b, J2, 'VEC4', 34962),
        'WEIGHTS_0': glb.add_accessor(j, b, W2, 'VEC4', 34962),
    }
    skin_mat = pr['material']
    prims = [{'attributes': attrs, 'indices': glb.add_accessor(j, b, tri[cls == 0].ravel().astype(np.uint32), 'SCALAR', 34963), 'material': skin_mat, 'mode': 4}]
    sets = textures.build()
    tex_index = {}
    for key, files in sets.items():
        tex_index[key] = {}
        for kind, data in files.items():
            img = glb.add_image(j, b, data, 'image/jpeg')
            j.setdefault('textures', []).append({'source': img})
            tex_index[key][kind] = len(j['textures']) - 1
    for name, (c, key, _, factor) in MATS.items():
        if not len(new_idx[name]):
            continue
        t = tex_index[key]
        j['materials'].append({
            'name': name,
            'doubleSided': j['materials'][skin_mat].get('doubleSided', False),
            'pbrMetallicRoughness': {'baseColorFactor': factor, 'baseColorTexture': {'index': t['albedo']}, 'metallicRoughnessTexture': {'index': t['orm']}, 'metallicFactor': 1.0, 'roughnessFactor': 1.0},
            'normalTexture': {'index': t['normal'], 'scale': 0.8},
        })
        prims.append({'attributes': attrs, 'indices': glb.add_accessor(j, b, new_idx[name], 'SCALAR', 34963), 'material': len(j['materials']) - 1, 'mode': 4})
    j['meshes'][0]['primitives'] = prims
    glb.write(PATH, j, b)
    print('wrote', PATH, {n: int(len(v) // 3) for n, v in new_idx.items()}, 'skin', int((cls == 0).sum()))


main()
