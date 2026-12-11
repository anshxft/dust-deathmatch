import * as THREE from 'three'

/**
 * Real-cloth sleeves for the first-person arms. Built from the arm mesh itself (same skin weights, same skeleton),
 * so it bends exactly with the elbow: every arm triangle that isn't glove is pushed out from the skin into a loose
 * sleeve with folds bunched at the wrist and the inside of the elbow, and a thick hem at the cuff.
 */

export type ArmAxis = { wrist: THREE.Vector3; elbow: THREE.Vector3 }

/** Sleeve stand-off from the skin (cm): snug at the cuff, looser up the forearm and the upper arm. */
const GAP_CUFF = 1.6
const GAP_FOREARM = 2.4
const GAP_UPPER = 3.0
/** Hem at the cuff (cm) and fold depth / spacing (cm). */
const HEM = 0.6
const FOLD_DEPTH = 0.55
const FOLD_PITCH = 1.7
/** Winter jacket: extra padding (cm), and the depth / length of each quilted baffle (cm). */
const PUFF_GAP = 0.7
const PUFF_DEPTH = 1.2
const PUFF_PITCH = 6.5
/** A triangle is sleeve if every corner rides less than this much on the hand bones. */
export const GLOVE_CUT = 0.5

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const key = (x: number, y: number, z: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`

/** Per-position averaged normals (the FBX mesh is non-indexed: a corner shared by triangles has several copies). */
function averagedNormals(pos: THREE.BufferAttribute, nor: THREE.BufferAttribute): Map<string, THREE.Vector3> {
  const sum = new Map<string, THREE.Vector3>()
  for (let i = 0; i < pos.count; i += 1) {
    const k = key(pos.getX(i), pos.getY(i), pos.getZ(i))
    const n = sum.get(k) ?? new THREE.Vector3()
    n.x += nor.getX(i)
    n.y += nor.getY(i)
    n.z += nor.getZ(i)
    sum.set(k, n)
  }
  for (const n of sum.values()) n.normalize()
  return sum
}

/** Smooth shading for a non-indexed mesh: area-weighted face normals averaged over every copy of a corner. */
function smoothNormals(geo: THREE.BufferGeometry): void {
  const pos = geo.attributes.position as THREE.BufferAttribute
  const acc = new Map<string, THREE.Vector3>()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, i + 1)
    c.fromBufferAttribute(pos, i + 2)
    const face = c.clone().sub(b).cross(a.clone().sub(b)) // length = twice the area, so big faces weigh more
    for (let j = 0; j < 3; j += 1) {
      const k = key(pos.getX(i + j), pos.getY(i + j), pos.getZ(i + j))
      const n = acc.get(k) ?? new THREE.Vector3()
      n.add(face)
      acc.set(k, n)
    }
  }
  const out = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i += 1) {
    const n = acc.get(key(pos.getX(i), pos.getY(i), pos.getZ(i)))!.clone().normalize()
    out.set([n.x, n.y, n.z], i * 3)
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3))
}

/**
 * Sleeve geometry for a non-indexed arm mesh. `glove` is how much each vertex rides on hand bones (0..1), `cm` one
 * centimetre in geometry units, `arms` each forearm's wrist and elbow in geometry space (folds run round the arm).
 */
export function buildSleeve(src: THREE.BufferGeometry, glove: Float32Array, cm: number, arms: ArmAxis[], puffy = false): THREE.BufferGeometry {
  const pos = src.attributes.position as THREE.BufferAttribute
  const nor = src.attributes.normal as THREE.BufferAttribute
  const normals = averagedNormals(pos, nor)
  const keep: number[] = []
  for (let i = 0; i < pos.count; i += 3) {
    if (glove[i] < GLOVE_CUT && glove[i + 1] < GLOVE_CUT && glove[i + 2] < GLOVE_CUT) keep.push(i, i + 1, i + 2)
  }
  const geo = new THREE.BufferGeometry()
  for (const name of ['position', 'uv', 'skinIndex', 'skinWeight']) {
    const attr = src.attributes[name] as THREE.BufferAttribute | undefined
    if (!attr) continue
    const n = attr.itemSize
    const Arr = attr.array.constructor as new (len: number) => THREE.TypedArray
    const out = new Arr(keep.length * n)
    keep.forEach((v, i) => {
      for (let k = 0; k < n; k += 1) out[i * n + k] = attr.array[v * n + k]
    })
    geo.setAttribute(name, new THREE.BufferAttribute(out, n, attr.normalized))
  }
  const out = geo.attributes.position as THREE.BufferAttribute
  const p = new THREE.Vector3()
  for (let i = 0; i < keep.length; i += 1) {
    const v = keep[i]
    p.fromBufferAttribute(pos, v)
    const n = normals.get(key(p.x, p.y, p.z))!
    // which arm, and how far up it from the wrist (cm)
    const arm = arms.reduce((best, a) => (a.wrist.distanceToSquared(p) < best.wrist.distanceToSquared(p) ? a : best))
    const axis = arm.elbow.clone().sub(arm.wrist)
    const fore = axis.length() / cm
    const s = p.clone().sub(arm.wrist).dot(axis.normalize()) / cm
    const g = glove[v]
    let gap = GAP_FOREARM + (GAP_CUFF - GAP_FOREARM) * (1 - smooth(0, 8, s)) + (GAP_UPPER - GAP_FOREARM) * smooth(fore - 2, fore + 6, s)
    // rings of folds, deepest where cloth bunches: just above the cuff and in the crook of the elbow
    const bunch = 0.35 + Math.exp(-Math.max(0, s - 2) / 7) + Math.exp(-(((s - fore) / 5) ** 2))
    const wobble = Math.sin((p.x / cm) * 0.9 + (p.z / cm) * 0.6) * 1.4 + Math.sin((p.y / cm) * 1.3) * 0.8
    let fold = FOLD_DEPTH * bunch * Math.sin(((s + wobble) / FOLD_PITCH) * Math.PI * 2)
    // a down jacket instead: round quilted baffles with a stitched pinch between them
    if (puffy) {
      gap += PUFF_GAP
      fold = PUFF_DEPTH * (Math.abs(Math.sin(((s + wobble * 0.3) / PUFF_PITCH) * Math.PI)) - 0.6)
    }
    // the hem: a thick rolled edge at the cuff, no folds on it
    const hem = smooth(0.02, 0.15, g) * (1 - smooth(0.35, GLOVE_CUT, g))
    gap += HEM * hem
    fold *= 1 - hem
    const d = (gap + fold) * cm
    out.setXYZ(i, p.x + n.x * d, p.y + n.y * d, p.z + n.z * d)
  }
  smoothNormals(geo)
  return geo
}
