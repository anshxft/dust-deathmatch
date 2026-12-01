import layout from './mesa.json'
import nav from './mesa_nav.json'
import type { Solid, Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * The mesa north-west of town and the silver mine inside it (modelled in Blender: scripts/blender/mesa.py, from the
 * same mesa.json). The rock is drawn and collided by MesaRock.tsx; this module mirrors its shape - caprock, cliff,
 * talus - places the mine's timber, track, lamps and carts along the adits and round the cavern, keeps the rest of
 * the town off its footprint, and gives the bots its rock as walls.
 */

export const MESA = layout
const [CX, CZ] = layout.center
const SLOPE = Math.tan((layout.talusSlope * Math.PI) / 180)
const RUN = layout.talusTop / SLOPE

/** Caprock edge radius in a direction (the same lumpy, gullied outline mesa.py uses). */
export function mesaRadius(theta: number): number {
  const lumps = 2.4 * Math.sin(3 * theta + 1) + 1.4 * Math.sin(7 * theta + 2) + 0.7 * Math.sin(13 * theta + 0.3)
  const gully = 1.2 * Math.max(0, Math.sin(23 * theta + 0.7)) ** 6
  return layout.radius + lumps - gully
}

/** Radius of the foot of the talus (where the scree meets the desert) in a direction. */
const toeRadius = (theta: number) => mesaRadius(theta) + layout.cliffBand + RUN

/** Height of the rock surface at (x, z), without the small noise mesa.py adds (0 off the mesa). */
export function mesaGroundY(x: number, z: number): number {
  const d = Math.hypot(x - CX, z - CZ)
  const r = mesaRadius(Math.atan2(z - CZ, x - CX))
  if (d <= r) return layout.height
  if (d <= r + layout.cliffBand) {
    const t = (d - r) / layout.cliffBand
    return layout.talusTop + (layout.height - layout.talusTop) * (1 - t ** 2.2)
  }
  return Math.max(0, layout.talusTop - (d - r - layout.cliffBand) * SLOPE)
}

/** Inside the mesa's footprint (to the foot of the talus, and `margin` metres more): nothing else goes here. */
export function inMesaZone(x: number, z: number, margin = 2): boolean {
  return Math.hypot(x - CX, z - CZ) < toeRadius(Math.atan2(z - CZ, x - CX)) + margin
}

/** Under solid rock with a good roof over the adit: where it needs timbering. */
function underRock(x: number, z: number): boolean {
  return mesaGroundY(x, z) > layout.tunnelHeight + 1.2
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
const SET_EVERY = 2.6
const RAIL_LEN = 2
/** The kit's timber set fits a 3.2 x 3.4 m adit: scale it to these. */
const SET_SY = layout.tunnelHeight / 3.4
const SET_SZ = layout.tunnelWidth / 3.2
/** Lantern height under the cap of a (scaled) timber set. */
const LANTERN_Y = 2.15 * SET_SY

export function minePieces(): KitPiece[] {
  const out: KitPiece[] = []
  const ch = layout.chamber
  const inChamber = (x: number, z: number, pad = 0) => Math.hypot(x - ch.center[0], z - ch.center[1]) < ch.radius + pad
  const set = (x: number, z: number, dx: number, dz: number): KitPiece => ({ kind: 'mineset', pos: [x, 0, z], yaw: yawAlong(dx, dz), sx: 1, sy: SET_SY, sz: SET_SZ })
  layout.tunnels.forEach((t, ti) => {
    along(t.points, SET_EVERY).forEach((p, k) => {
      if (!underRock(p.x, p.z) || inChamber(p.x, p.z, 0.8)) return
      out.push(set(p.x, p.z, p.dx, p.dz))
      // a lantern on every other set, hung off-centre under the cap
      if (k % 2 === ti % 2) out.push({ kind: 'lantern', pos: [p.x - p.dz * 1.1, LANTERN_Y, p.z + p.dx * 1.1], yaw: 0, sx: 1, sy: 1 })
    })
    along(t.points, RAIL_LEN).forEach((p) => {
      const mid: Vec3 = [p.x + (p.dx * RAIL_LEN) / 2, 0, p.z + (p.dz * RAIL_LEN) / 2]
      if (ti > 0 && inChamber(mid[0], mid[2], -1)) return // one line of track crosses the cavern
      out.push({ kind: 'rail', pos: mid, yaw: yawAlong(p.dx, p.dz), sx: 1, sy: 1 })
    })
  })
  // ore carts: one at the end of the gallery, one half way down the east adit
  const cart = (pts: number[][], k: number, back: number): KitPiece => {
    const [x0, z0] = pts[k - 1]
    const [x1, z1] = pts[k]
    const l = Math.hypot(x1 - x0, z1 - z0)
    return { kind: 'minecart', pos: [x1 - ((x1 - x0) / l) * back, 0.12, z1 - ((z1 - z0) / l) * back], yaw: yawAlong(x1 - x0, z1 - z0), sx: 1, sy: 1 }
  }
  const gallery = layout.tunnels[2].points
  out.push(cart(gallery, gallery.length - 1, 1.6), cart(layout.tunnels[0].points, 2, 3))
  // the cavern: timber props standing round it, each with a lamp
  for (let k = 0; k < 6; k += 1) {
    const a = (k / 6) * Math.PI * 2 + 0.4
    const [x, z] = [ch.center[0] + Math.cos(a) * ch.radius * 0.62, ch.center[1] + Math.sin(a) * ch.radius * 0.62]
    out.push(set(x, z, -Math.sin(a), Math.cos(a)))
    out.push({ kind: 'lantern', pos: [x + Math.cos(a) * 1.1, LANTERN_Y, z + Math.sin(a) * 1.1], yaw: 0, sx: 1, sy: 1 })
  }
  return out
}
