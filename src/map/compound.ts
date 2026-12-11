import { stairs, wallBand, type Opening, type Solid, type Vec3 } from './building'
import { SNOW } from './theme'

/**
 * The Depot: a competitive-style compound. A mid lane runs straight through it, with open-sky site A to the north-west,
 * open-sky site B to the south-west (with a loft) and roofed rooms around them. Six ways in, every room has at least
 * two doors, and doors are wide enough for the bots' navmesh (1 m agent radius). Built from plain wall solids, so the
 * colliders, the bot nav and the renderer treat it like any other building. Layout in metres, u east and v south from
 * the north-west corner.
 */

export const DEPOT = { x: -37, z: 2.5, w: 30, d: 21 }
const X0 = DEPOT.x - DEPOT.w / 2
const Z0 = DEPOT.z - DEPOT.d / 2
const H = 3.2
const T = 0.3
const DOOR_IN = 2.8
const DOOR_OUT = 3
const DOOR_H = 2.4
const LANE_N = 8 // v of the mid lane's north wall
const LANE_S = 13 // v of its south wall
const WALL = SNOW ? '#d9cfbd' : '#c4a27a'
const INNER = SNOW ? '#e9edf0' : '#c4a27a'
const ROOF = SNOW ? '#f4f8ff' : '#6f5a44'
const CRATE = '#8a6a44'

const door = (at: number, width = DOOR_IN): Opening => ({ at, width, y0: 0, y1: DOOR_H })
const window_ = (at: number, boarded = false): Opening => ({ at, width: 1.2, y0: boarded ? 1.3 : 1.0, y1: boarded ? 1.6 : 1.5 })

/** A wall along x (z fixed) or along z (x fixed), from `a` to `b`, with openings given at their world x or z. */
function wall(axis: 'x' | 'z', fixed: number, a: number, b: number, openings: Opening[], color: string): Solid[] {
  const length = b - a
  const mid = (a + b) / 2
  return wallBand(length, 0, H, openings.map((o) => ({ ...o, at: o.at - mid })), (c, len, y0, y1) => ({
    pos: axis === 'x' ? [mid + c, (y0 + y1) / 2, fixed] : [fixed, (y0 + y1) / 2, mid + c],
    size: axis === 'x' ? [len, y1 - y0, T] : [T, y1 - y0, len],
    color,
  }))
}

const u = (du: number) => X0 + du
const v = (dv: number) => Z0 + dv
const crate = (cu: number, cv: number, s = 1.2): Solid => ({ pos: [u(cu), s / 2, v(cv)], size: [s, s, s], color: CRATE })
const roof = (u0: number, u1: number, v0: number, v1: number): Solid => ({
  pos: [u((u0 + u1) / 2), H + 0.15, v((v0 + v1) / 2)],
  size: [u1 - u0, 0.3, v1 - v0],
  color: ROOF,
})

/** One standing spot in every area; bots pick these when they decide to push into the Depot. */
export const DEPOT_SPOTS: Array<[number, number]> = [
  [u(6), v(4.5)], // site A
  [u(15), v(4)], // north hall
  [u(24), v(4)], // storage
  [u(15), v(10.5)], // mid lane
  [u(11), v(15)], // site B
  [u(18), v(17)], // south room
  [u(26), v(17)], // south-east room
]

/** The whole compound: shell, interior walls, roofs, loft and the cover inside. */
export function depotSolids(): Solid[] {
  const W = DEPOT.w
  const D = DEPOT.d
  const out: Solid[] = [
    // outer shell: into site A and the hall from the north, the mid lane from both ends, site B from the south
    ...wall('x', v(0), u(0), u(W), [door(u(2.5), DOOR_OUT), door(u(15), DOOR_OUT), window_(u(10)), window_(u(21), true), window_(u(27))], WALL),
    ...wall('x', v(D), u(0), u(W), [door(u(10), DOOR_OUT), window_(u(6), true), window_(u(18)), window_(u(26), true)], WALL),
    ...wall('z', u(0), v(0), v(D), [door(v(10.5), DOOR_OUT), window_(v(4), true), window_(v(15))], WALL),
    ...wall('z', u(W), v(0), v(D), [door(v(10.5), DOOR_OUT), window_(v(4)), window_(v(17), true)], WALL),
    // mid lane walls
    ...wall('x', v(LANE_N), u(0), u(W), [door(u(5)), door(u(15)), door(u(24))], INNER),
    ...wall('x', v(LANE_S), u(0), u(W), [door(u(8)), door(u(18)), door(u(26))], INNER),
    // north: site A | hall | storage
    ...wall('z', u(12), v(0), v(LANE_N), [door(v(4))], INNER),
    ...wall('z', u(18), v(0), v(LANE_N), [door(v(4))], INNER),
    // south: site B | room | room
    ...wall('z', u(14), v(LANE_S), v(D), [door(v(17))], INNER),
    ...wall('z', u(22), v(LANE_S), v(D), [door(v(17))], INNER),
  ]
  // flat roofs over the lane and the rooms; the two sites stay open to the sky
  out.push(roof(12, W + 0.3, -0.3, LANE_N), roof(-0.3, W + 0.3, LANE_N, LANE_S), roof(14, W + 0.3, LANE_S, D + 0.3))
  // loft in site B: a 1.4 m platform in the back corner, reached by a 1 m wide stair
  out.push({ pos: [u(2.2), 0.7, v(19.6)], size: [4, 1.4, 2.4], color: '#7d8a96' })
  out.push(...stairs(u(3.6), v(16.2), 1, 1.4, 1, '#8c7a62', 0, [-1]))
  // cover: site A, site B, the lane, storage and the south-east room
  out.push(crate(2.6, 4.2), crate(9, 5.4, 1))
  out.push(crate(8, 17), crate(9.2, 17))
  out.push(crate(11, 9, 1), crate(20.2, 12.1))
  out.push(crate(27, 2.2), crate(21, 5.8, 1), crate(28, 19.2))
  return out
}

/** Looks only, no colliders: plank floors and ceilings under the roofs, and a board over the ways into each site. */
export function depotDressing(): { boxes: Solid[]; signs: Array<{ pos: Vec3; yaw: number; text: string; w: number }> } {
  const W = DEPOT.w
  const D = DEPOT.d
  const roofed: Array<[number, number, number, number]> = [
    [12, W, 0, LANE_N],
    [0, W, LANE_N, LANE_S],
    [14, W, LANE_S, D],
  ]
  const slab = ([u0, u1, v0, v1]: [number, number, number, number], y: number, color: string): Solid => ({
    pos: [u((u0 + u1) / 2), y, v((v0 + v1) / 2)],
    size: [u1 - u0 - T, 0.03, v1 - v0 - T],
    color,
  })
  const face = T / 2 + 0.06
  const sign = (text: string, du: number, z: number, yaw: number) => ({ pos: [u(du), DOOR_H + 0.4, z] as Vec3, yaw, text, w: 2.2 })
  return {
    boxes: roofed.flatMap((r) => [slab(r, 0.02, '#9a8670'), slab(r, H - 0.02, '#7a6248')]),
    signs: [
      sign('A SITE', 2.5, v(0) - face, Math.PI), // outside, north door (west of the windmill)
      sign('A SITE', 5, v(LANE_N) + face, 0), // from the lane
      sign('B SITE', 10, v(D) + face, 0), // outside, south door
      sign('B SITE', 8, v(LANE_S) - face, Math.PI), // from the lane
    ],
  }
}

/** True when a prop lies in the Depot's footprint plus a margin: other props are removed from there so nothing blocks a door. */
export function insideDepot(p: { pos: Vec3; size: Vec3 }, margin = 0.3): boolean {
  return Math.abs(p.pos[0] - DEPOT.x) < DEPOT.w / 2 + margin + p.size[0] / 2 && Math.abs(p.pos[2] - DEPOT.z) < DEPOT.d / 2 + margin + p.size[2] / 2
}
