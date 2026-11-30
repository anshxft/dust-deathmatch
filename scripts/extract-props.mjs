// One-off: cut single props out of the CC0 "Old West Town" pack (assets-raw/oldwest/oldwest.glb) into public/models/props.
import { NodeIO } from '@gltf-transform/core'
import { prune, dedup, textureCompress } from '@gltf-transform/functions'
import { execFileSync } from 'node:child_process'

const SRC = 'assets-raw/oldwest/oldwest.glb'
const GROUPS = {
  cactus_a: [10, 11, 12],
  cactus_b: [13],
  cactus_c: [14, 15, 16, 17],
  wagon_covered: [4, 22, 23, 24],
  wagon_a: [19, 20, 21],
  wagon_b: [25, 26, 27, 28],
  barrel: [9],
}
const io = new NodeIO()
/** PNG → JPEG via Python Pillow: ~5x smaller for the same 256 px maps (these props use no alpha). */
const TO_JPEG = `import sys,io
from PIL import Image
b=io.BytesIO()
Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGB").save(b,"JPEG",quality=88)
sys.stdout.buffer.write(b.getvalue())`

for (const [name, keep] of Object.entries(GROUPS)) {
  const doc = await io.read(SRC)
  const root = doc.getRoot()
  const nodes = root.listNodes()
  const scene = root.listScenes()[0]
  nodes.forEach((n, i) => { if (!keep.includes(i)) n.dispose() })
  // re-centre: feet at y=0, centred on x/z
  const kept = scene.listChildren()
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const n of kept) {
    const pos = n.getMesh().listPrimitives()[0].getAttribute('POSITION')
    const m = n.getWorldMatrix()
    const v = [0, 0, 0]
    for (let i = 0; i < pos.getCount(); i += 1) {
      pos.getElement(i, v)
      const w = [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r])
      for (let k = 0; k < 3; k += 1) { min[k] = Math.min(min[k], w[k]); max[k] = Math.max(max[k], w[k]) }
    }
  }
  const off = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2]
  const group = doc.createNode(name).setTranslation(off)
  for (const n of kept) { scene.removeChild(n); group.addChild(n) }
  scene.addChild(group)
  await doc.transform(prune(), dedup(), textureCompress({ resize: [256, 256] }))
  for (const t of doc.getRoot().listTextures()) {
    if (t.getMimeType() === 'image/png') t.setImage(execFileSync('python', ['-I', '-c', TO_JPEG], { input: t.getImage() })).setMimeType('image/jpeg').setURI('')
  }
  await io.write(`public/models/props/${name}.glb`, doc)
  console.log(name, 'size', max.map((v, k) => (v - min[k]).toFixed(2)).join(' x '))
}
