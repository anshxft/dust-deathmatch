"""Minimal GLB reader/writer for the soldier material split (numpy only)."""
import json
import struct

import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(path):
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n])
    off = 20 + n
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return j, bytearray(d[off + 8:off + 8 + bl])


def accessor(j, b, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    nc = NC[a['type']]
    dt = np.dtype(CT[a['componentType']])
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride') or nc * dt.itemsize
    if stride == nc * dt.itemsize:
        arr = np.frombuffer(bytes(b[start:start + a['count'] * stride]), dtype=dt).reshape(a['count'], nc)
    else:
        arr = np.stack([np.frombuffer(bytes(b[start + k * stride:start + k * stride + nc * dt.itemsize]), dtype=dt) for k in range(a['count'])])
    return arr


def add_accessor(j, b, arr, atype, target=None):
    """Append an array to the binary chunk and return its accessor index."""
    while len(b) % 4:
        b.append(0)
    data = np.ascontiguousarray(arr).tobytes()
    bv = {'buffer': 0, 'byteOffset': len(b), 'byteLength': len(data)}
    if target:
        bv['target'] = target
    b.extend(data)
    j['bufferViews'].append(bv)
    ct = {np.dtype(v): k for k, v in CT.items()}[arr.dtype]
    acc = {'bufferView': len(j['bufferViews']) - 1, 'componentType': ct, 'count': int(arr.shape[0]), 'type': atype}
    if atype in ('VEC3',) and arr.dtype == np.float32:
        acc['min'] = arr.min(0).tolist()
        acc['max'] = arr.max(0).tolist()
    j['accessors'].append(acc)
    return len(j['accessors']) - 1


def add_image(j, b, png_bytes, mime):
    while len(b) % 4:
        b.append(0)
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(b), 'byteLength': len(png_bytes)})
    b.extend(png_bytes)
    j.setdefault('images', []).append({'bufferView': len(j['bufferViews']) - 1, 'mimeType': mime})
    return len(j['images']) - 1


def write(path, j, b):
    while len(b) % 4:
        b.append(0)
    j['buffers'][0]['byteLength'] = len(b)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    total = 12 + 8 + len(js) + 8 + len(b)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(b), b'BIN\x00') + bytes(b))
