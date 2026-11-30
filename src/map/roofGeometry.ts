import * as THREE from 'three'
import type { Roof } from './detail'

/**
 * A gable roof the way a carpenter would build it, sized to each building: two thin corrugated-tin slopes that
 * overhang the walls, a tin ridge cap, wooden gable ends between the slopes, and fascia boards under the eaves.
 * Tin UVs are in 2 m texture tiles with v running down the slope, so the corrugations (baked in Blender) run
 * downhill like real roofing.
 */

/** Metres per tin texture tile (scripts/blender/building_kit.py --tin). */
export const TIN_TILE = 2
const SHEET_T = 0.04
const RIDGE_W = 0.2
/** The roof footprint overhangs the walls by this much on each side (detail.ts adds 0.6 in total). */
const OVERHANG = 0.3

type V2 = [number, number]

/**
 * A slab from ridge point a to eave point b (x across the roof, y up), running `len` along z, `t` thick below its
 * top face. Non-indexed, outward-wound, with UVs (u along the ridge, v down the slope, in tiles).
 */
function slab(a: V2, b: V2, len: number, t: number, v0 = 0): THREE.BufferGeometry {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const slope = Math.hypot(dx, dy)
  // the slab's up-and-out normal
  let nx = -dy / slope
  let ny = dx / slope
  if (ny < 0) {
    nx = -nx
    ny = -ny
  }
  const z0 = -len / 2
  const z1 = len / 2
  const top = (p: V2, z: number) => new THREE.Vector3(p[0], p[1], z)
  const bot = (p: V2, z: number) => new THREE.Vector3(p[0] - nx * t, p[1] - ny * t, z)
  const centre = new THREE.Vector3((a[0] + b[0]) / 2 - (nx * t) / 2, (a[1] + b[1]) / 2 - (ny * t) / 2, 0)
  const pos: number[] = []
  const uv: number[] = []
  const quad = (q: THREE.Vector3[], uvs: V2[]) => {
    // wind each face so its normal points away from the slab's centre
    const n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0]))
    const mid = q[0].clone().add(q[2]).multiplyScalar(0.5).sub(centre)
    const order = n.dot(mid) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
    for (const i of order) {
      pos.push(q[i].x, q[i].y, q[i].z)
      uv.push(uvs[i][0], uvs[i][1])
    }
  }
  const u0 = z0 / TIN_TILE
  const u1 = z1 / TIN_TILE
  const v1 = v0 + slope / TIN_TILE
  const e = t / TIN_TILE
  quad([top(a, z0), top(a, z1), top(b, z1), top(b, z0)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]])
  quad([bot(a, z0), bot(a, z1), bot(b, z1), bot(b, z0)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]])
  quad([top(b, z0), top(b, z1), bot(b, z1), bot(b, z0)], [[u0, v1], [u1, v1], [u1, v1 + e], [u0, v1 + e]])
  quad([top(a, z0), top(a, z1), bot(a, z1), bot(a, z0)], [[u0, v0], [u1, v0], [u1, v0 + e], [u0, v0 + e]])
  quad([top(a, z0), top(b, z0), bot(b, z0), bot(a, z0)], [[0, v0], [0, v1], [e, v1], [e, v0]])
  quad([top(a, z1), top(b, z1), bot(b, z1), bot(a, z1)], [[0, v0], [0, v1], [e, v1], [e, v0]])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** Place a roof-local geometry (x across, z along the ridge, y up from the wall tops) in the world. */
function place(g: THREE.BufferGeometry, r: Roof): THREE.BufferGeometry {
  if (r.alongX) g.rotateY(Math.PI / 2)
  g.translate(r.pos[0], r.pos[1], r.pos[2])
  return g
}

export type RoofParts = { tin: THREE.BufferGeometry[]; gable: THREE.BufferGeometry[]; fascia: THREE.BufferGeometry[] }

export function buildRoof(r: Roof): RoofParts {
  const hw = r.w / 2
  const ridge: V2 = [0, r.rise]
  const tin = [slab(ridge, [-hw, 0], r.d, SHEET_T), slab(ridge, [hw, 0], r.d, SHEET_T)]
  // ridge cap: a narrow inverted V of flashing riding over the top of both slopes
  const run = RIDGE_W / Math.hypot(hw, r.rise)
  const capEnd = (dir: number): V2 => [dir * hw * run, r.rise * (1 - run) + 0.03]
  const capTop: V2 = [0, r.rise + 0.03]
  tin.push(slab(capTop, capEnd(-1), r.d + 0.04, 0.01, 0.3), slab(capTop, capEnd(1), r.d + 0.04, 0.01, 0.3))
  // gable ends: the triangle of wall between the slopes, in line with the end walls
  const inner = hw - OVERHANG
  const eaveY = r.rise * (OVERHANG / hw)
  const shape = new THREE.Shape([
    new THREE.Vector2(-inner, -0.02),
    new THREE.Vector2(inner, -0.02),
    new THREE.Vector2(inner, eaveY - SHEET_T),
    new THREE.Vector2(0, r.rise - SHEET_T),
    new THREE.Vector2(-inner, eaveY - SHEET_T),
  ])
  const gable = [-1, 1].map((end) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false })
    g.translate(0, 0, end * (r.d / 2 - OVERHANG) - 0.03)
    return g
  })
  // fascia boards along both eaves
  const fascia = [-1, 1].map((side) => {
    const g = new THREE.BoxGeometry(0.035, 0.16, r.d)
    g.translate(side * (hw - 0.01), -0.07, 0)
    return g
  })
  return { tin: tin.map((g) => place(g, r)), gable: gable.map((g) => place(g, r)), fascia: fascia.map((g) => place(g, r)) }
}
