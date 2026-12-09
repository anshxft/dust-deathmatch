"""Sort the soldier's triangles into skin / helmet / vest / gloves / uniform (boots and the rest go with uniform)."""
import io

import numpy as np
from PIL import Image

import glb

HAND = ('hand_', 'index_', 'middle_', 'pinky_', 'ring_', 'thumb_')
TORSO = ('spine_01', 'spine_02', 'spine_03', 'clavicle_')
CLASSES = ['skin', 'helmet', 'vest', 'gloves', 'uniform', 'boots']


def load(path):
    j, b = glb.read(path)
    pr = j['meshes'][0]['primitives'][0]
    at = pr['attributes']
    d = dict(P=glb.accessor(j, b, at['POSITION']), N=glb.accessor(j, b, at['NORMAL']), UV=glb.accessor(j, b, at['TEXCOORD_0']),
             J=glb.accessor(j, b, at['JOINTS_0']), W=glb.accessor(j, b, at['WEIGHTS_0']), I=glb.accessor(j, b, pr['indices']).ravel())
    sk = j['skins'][0]
    d['names'] = [j['nodes'][n]['name'] for n in sk['joints']]
    img = j['images'][j['textures'][j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
    bv = j['bufferViews'][img['bufferView']]
    d['atlas'] = np.asarray(Image.open(io.BytesIO(bytes(b[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]))).convert('RGB')).astype(np.float32)
    return j, b, d


def classify(d):
    P, UV, J, W, I, names, atlas = d['P'], d['UV'], d['J'], d['W'], d['I'], d['names'], d['atlas']
    dom = np.array([names[J[v, np.argmax(W[v])]] for v in range(len(P))])
    h, w, _ = atlas.shape
    tri = I.reshape(-1, 3)
    # atlas colour and local variance at every triangle (5 samples: corners + centre)
    uv = UV[tri]  # (T,3,2)
    pts = np.concatenate([uv, uv.mean(1, keepdims=True)], 1)
    px = np.clip((pts[..., 0] * w).astype(int), 0, w - 1)
    py = np.clip((pts[..., 1] * h).astype(int), 0, h - 1)
    col = atlas[py, px]  # (T,4,3)
    mean = col.mean(1)
    var = col.std(1).mean(1)
    r, g, bl = mean[:, 0], mean[:, 1], mean[:, 2]
    skin = (r > g + 8) & (r > bl + 25) & (r > 105)
    domf = dom[tri]
    def any_in(prefixes):
        return np.array([any(str(n).startswith(prefixes) for n in row) for row in domf])
    cy = P[tri][:, :, 1].mean(1)
    hand = any_in(HAND) & ~skin
    boots = (cy < BOOT_Y) & ~skin & ~hand
    head = np.array([(row == 'Head').sum() >= 2 for row in domf]) & ~skin & (cy > HEAD_Y)
    torso = any_in(TORSO) & ~skin
    lum = mean.mean(1)
    vest = torso & ((var < VEST_VAR) | (lum < VEST_LUM))
    cls = np.full(len(tri), 4)
    cls[skin] = 0
    cls[hand] = 3
    cls[vest] = 2
    cls[head] = 1
    cls[boots] = 5
    return cls, dict(var=var, lum=lum)

BOOT_Y = 0.24  # below this (m, raw model units) everything that is not skin is boot
HEAD_Y = 1.62
VEST_VAR = 22.0
VEST_LUM = 70.0
