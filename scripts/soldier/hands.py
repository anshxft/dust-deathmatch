"""Gloved hands with real fingers: the soldier's own glove is a mitten with spikes (an AI-made mesh with no modelled fingers),
so it is replaced by capsules along the finger bones (rigid-skinned to them) and a flattened palm on the hand bone.
Positions come from the skin's bind pose, so the hands fit whatever skeleton scale the file has."""
import numpy as np

import glb

SIDES = 10
FINGER_R = {'index': 0.0105, 'middle': 0.011, 'ring': 0.0105, 'pinky': 0.0095, 'thumb': 0.0125}
TIP = 0.82  # tip radius as a share of the base radius


def joint_positions(j, b):
    sk = j['skins'][0]
    ibm = glb.accessor(j, b, sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [j['nodes'][n]['name'] for n in sk['joints']]
    return {n: np.linalg.inv(m)[:3, 3] for n, m in zip(names, ibm)}, names


def _frame(axis):
    a = axis / np.linalg.norm(axis)
    t = np.array([0.0, 1.0, 0.0]) if abs(a[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    u = np.cross(a, t)
    u /= np.linalg.norm(u)
    return u, np.cross(a, u)


def capsule(p0, p1, r0, r1, bone):
    """Tapered tube p0 -> p1 plus a ball at each end; every vertex is rigid on `bone`. Returns (pos, normal, bone per vertex, triangles)."""
    u, w = _frame(p1 - p0)
    ang = np.linspace(0, 2 * np.pi, SIDES, endpoint=False)
    ring = np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * w
    pos = np.concatenate([p0 + ring * r0, p1 + ring * r1])
    nor = np.concatenate([ring, ring])
    tri = []
    for i in range(SIDES):
        k = (i + 1) % SIDES
        tri += [(i, k, SIDES + i), (k, SIDES + k, SIDES + i)]
    return pos, nor, np.full(len(pos), bone), np.array(tri)


def ball(c, r, bone, rings=5):
    pos, nor, tri = [], [], []
    for i in range(rings + 1):
        th = np.pi * i / rings
        for k in range(SIDES):
            ph = 2 * np.pi * k / SIDES
            n = np.array([np.sin(th) * np.cos(ph), np.cos(th), np.sin(th) * np.sin(ph)])
            pos.append(c + n * r)
            nor.append(n)
    for i in range(rings):
        for k in range(SIDES):
            a, bb, cc, dd = i * SIDES + k, i * SIDES + (k + 1) % SIDES, (i + 1) * SIDES + k, (i + 1) * SIDES + (k + 1) % SIDES
            tri += [(a, cc, bb), (bb, cc, dd)]
    return np.array(pos), np.array(nor), np.full(len(pos), bone), np.array(tri)


def palm(wrist, fwd_to, index_b, pinky_b, bone, back):
    """Flattened ellipsoid from just behind the wrist to the knuckles."""
    u = fwd_to - wrist
    length = np.linalg.norm(u)
    u /= length
    w = index_b - pinky_b
    width = np.linalg.norm(w)
    w -= u * np.dot(w, u)
    w /= np.linalg.norm(w)
    n = np.cross(u, w)
    centre = wrist + u * (length * 0.5 - back * 0.5)
    ru, rw, rn = length * 0.5 + back * 0.5, width * 0.62, 0.026
    pos, nor, _, tri = ball(np.zeros(3), 1.0, bone, rings=6)
    local = np.array(pos)
    world = centre + local[:, 0:1] * rw * w + local[:, 1:2] * ru * u + local[:, 2:3] * rn * n
    ln = np.array(nor) / np.array([rw, ru, rn])
    wn = ln[:, 0:1] * w + ln[:, 1:2] * u + ln[:, 2:3] * n
    wn /= np.linalg.norm(wn, axis=1, keepdims=True)
    return world, wn, np.full(len(world), bone), tri


def build(j, b):
    """-> (positions, normals, joint index, triangles) of both gloved hands, in the mesh's space."""
    jp, names = joint_positions(j, b)
    idx = {n: i for i, n in enumerate(names)}
    parts = []
    for s in 'lr':
        wrist = jp[f'hand_{s}']
        mid = jp[f'middle_01_{s}']
        parts.append(palm(wrist, mid, jp[f'index_01_{s}'], jp[f'pinky_01_{s}'], idx[f'hand_{s}'], 0.03))
        for f, r in FINGER_R.items():
            chain = [f'{f}_0{k}_{s}' for k in (1, 2, 3)] + [f'{f}_04_leaf_{s}']
            if any(c not in jp for c in chain):
                continue
            for k in range(3):
                ra, rb = r * (1 - 0.1 * k), r * (1 - 0.1 * (k + 1)) * (TIP if k == 2 else 1)
                parts.append(capsule(jp[chain[k]], jp[chain[k + 1]], ra, rb, idx[chain[k]]))
                parts.append(ball(jp[chain[k]], ra, idx[chain[k]], 3))
            parts.append(ball(jp[chain[3]], r * 0.7 * TIP, idx[chain[2]], 3))
    pos, nor, bone, tri, base = [], [], [], [], 0
    for p, n, bn, t in parts:
        pos.append(p)
        nor.append(n)
        bone.append(bn)
        tri.append(t + base)
        base += len(p)
    return np.concatenate(pos), np.concatenate(nor), np.concatenate(bone), np.concatenate(tri)
