import layout from './mesa.json'
import nav from './mesa_nav.json'
import type { Solid, Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * The mesa in the south-west corner and the silver mine inside it (modelled in Blender: scripts/blender/mesa.py,
 * from the same mesa.json). The rock is drawn and collided by Mesa.tsx; this module places the mine's timber, track
 * and carts along the adits, keeps the rest of the town out of its footprint, and gives the bots its rock as walls.
 */

export const MESA = layout
const [CX, CZ] = layout.center

/** Cliff-top radius in a direction (the same lumpy outline mesa.py uses). */
export function mesaRadius(theta: number): number {
  return layout.radius + 1.6 * Math.sin(3 * theta + 1) + 0.9 * Math.sin(7 * theta + 2) + 0.5 * Math.sin(13 * theta + 0.3)
}

/** Talus apron past the cliff foot (m), as in mesa.py. */
const APRON = 3.5

/** Inside the mesa's footprint (cliff, apron and `margin` metres more): nothing else is built or scattered there. */
export function inMesaZone(x: number, z: number, margin = 2): boolean {
  const th = Math.atan2(z - CZ, x - CX)
  return Math.hypot(x - CX, z - CZ) < mesaRadius(th) + APRON + margin
}

/** Under the rock (inside the cliff line): where the adits need timbering. */
function underRock(x: number, z: number): boolean {
  return Math.hypot(x - CX, z - CZ) < mesaRadius(Math.atan2(z - CZ, x - CX)) - 0.5
}

/** Ground cells that are solid rock, merged into boxes along each row: walls for the bots (never colliders). */
export const MESA_NAV_BOXES: Solid[] = nav.runs.map(([row, from, to]) => ({
  pos: [nav.x0 + ((from + to + 1) / 2) * nav.cell, 2, nav.z0 + (row + 0.5) * nav.cell] as Vec3,
  size: [(to - from + 1) * nav.cell, 4, nav.cell] as Vec3,
  color: 'none',
}))

type Step = { x: number; z: number; dx: number; dz: number }

/** Points every `step` metres along each leg of a polyline, with the leg's direction. */
function along(points: number[][], step: number): Step[] {
  const out: Step[] = []
  for (let k = 0; k + 1 < points.length; k += 1) {
    const [x0, z0] = points[k]
    const [x1, z1] = points[k + 1]
    const len = Math.hypot(x1 - x0, z1 - z0)
    const dx = (x1 - x0) / len
    const dz = (z1 - z0) / len
    for (let d = 0; d < len; d += step) out.push({ x: x0 + dx * d, z: z0 + dz * d, dx, dz })
  }
  return out
}

/** Kit pieces' +x runs along the adit: the yaw that turns +x onto the direction (dx, dz). */
const yawAlong = (dx: number, dz: number) => Math.atan2(-dz, dx)
const SET_EVERY = 2.4
const RAIL_LEN = 2
/** Lantern height under the cap of a timber set. */
const LANTERN_Y = 2.15

export function minePieces(): KitPiece[] {
  const out: KitPiece[] = []
  const ch = layout.chamber
  const inChamber = (x: number, z: number, pad = 0) => Math.hypot(x - ch.center[0], z - ch.center[1]) < ch.radius + pad
  layout.tunnels.forEach((t, ti) => {
    along(t.points, SET_EVERY).forEach((p, k) => {
      if (!underRock(p.x, p.z) || inChamber(p.x, p.z, 0.8)) return
      out.push({ kind: 'mineset', pos: [p.x, 0, p.z], yaw: yawAlong(p.dx, p.dz), sx: 1, sy: 1 })
      // a lantern on every other set, hung off-centre under the cap
      if (k % 2 === ti % 2) out.push({ kind: 'lantern', pos: [p.x - p.dz * 0.9, LANTERN_Y, p.z + p.dx * 0.9], yaw: 0, sx: 1, sy: 1 })
    })
    along(t.points, RAIL_LEN).forEach((p) => {
      const mid: Vec3 = [p.x + (p.dx * RAIL_LEN) / 2, 0, p.z + (p.dz * RAIL_LEN) / 2]
      if (ti > 0 && inChamber(mid[0], mid[2], -1)) return // one line of track crosses the chamber
      out.push({ kind: 'rail', pos: mid, yaw: yawAlong(p.dx, p.dz), sx: 1, sy: 1 })
    })
  })
  // ore carts: one waiting at the end of the gallery, one left half way down the east adit
  const gallery = layout.tunnels[2].points
  const [gx0, gz0] = gallery[gallery.length - 2]
  const [gx1, gz1] = gallery[gallery.length - 1]
  const gl = Math.hypot(gx1 - gx0, gz1 - gz0)
  out.push({ kind: 'minecart', pos: [gx1 - ((gx1 - gx0) / gl) * 1.4, 0.12, gz1 - ((gz1 - gz0) / gl) * 1.4], yaw: yawAlong(gx1 - gx0, gz1 - gz0), sx: 1, sy: 1 })
  out.push({ kind: 'minecart', pos: [-72, 0.12, 80], yaw: 0, sx: 1, sy: 1 })
  // the chamber: lanterns round its wall
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * Math.PI * 2 + 0.3
    out.push({ kind: 'lantern', pos: [ch.center[0] + Math.cos(a) * (ch.radius - 0.6), 2.4, ch.center[1] + Math.sin(a) * (ch.radius - 0.6)], yaw: 0, sx: 1, sy: 1 })
  }
  return out
}
