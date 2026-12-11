import { stairs, wallBand, type Opening, type Solid, type Vec3 } from './building'
import { SNOW } from './theme'

/**
 * The Depot: one competitive-style building with three entrances, a 2 m corridor straight through it, six rooms
 * (4 to 8 m wide), 1.3 x 2.1 m interior doors, 3 m ceilings, waist-to-chest windows (some half boarded) and a loft
 * reached by a 1 m wide stair. Built from plain wall solids, so the colliders, the bot nav grid and the renderer
 * treat it like any other building. Layout in metres, u east and v south from the north-west corner.
 */

export const DEPOT = { x: -30, z: 7, w: 20, d: 18 }
const X0 = DEPOT.x - DEPOT.w / 2
const Z0 = DEPOT.z - DEPOT.d / 2
const H = 3
const T = 0.3
const DOOR_IN = 1.3 // spec says 1.1; the bots' 0.5 m nav grid needs a 0.6 m free span (door minus two 0.35 m radii)
const DOOR_OUT = 1.4
const WALL = SNOW ? '#d9cfbd' : '#c4a27a'
const INNER = SNOW ? '#e9edf0' : '#c4a27a'
const CRATE = '#8a6a44'

const door = (at: number, width = DOOR_IN): Opening => ({ at, width, y0: 0, y1: 2.1 })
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

/** The whole building: shell, interior walls, roof, loft and the cover inside. */
export function depotSolids(): Solid[] {
  const W = DEPOT.w
  const D = DEPOT.d
  const out: Solid[] = [
    // outer shell: entrances north (hall), west and east (corridor ends), windows into every room
    ...wall('x', v(0), u(0), u(W), [door(u(9), DOOR_OUT), window_(u(3)), window_(u(16), true)], WALL),
    ...wall('x', v(D), u(0), u(W), [window_(u(4)), window_(u(11)), window_(u(17), true)], WALL),
    ...wall('z', u(0), v(0), v(D), [door(v(9), DOOR_OUT), window_(v(3), true), window_(v(14))], WALL),
    ...wall('z', u(W), v(0), v(D), [door(v(9), DOOR_OUT), window_(v(3)), window_(v(14), true)], WALL),
    // corridor walls, a door into every room
    ...wall('x', v(8), u(0), u(W), [door(u(3)), door(u(9)), door(u(16))], INNER),
    ...wall('x', v(10), u(0), u(W), [door(u(4)), door(u(11)), door(u(17))], INNER),
    // north rooms: left room, hall, right room
    ...wall('z', u(6), v(0), v(8), [door(v(4))], INNER),
    ...wall('z', u(12), v(0), v(8), [door(v(2))], INNER),
    // south rooms: the big left room, then two rooms joined by a side door
    ...wall('z', u(8), v(10), v(D), [], INNER),
    ...wall('z', u(14), v(10), v(D), [door(v(14))], INNER),
  ]
  // flat roof with a lip: snow on top on the snow map, planks on the sand map
  out.push({ pos: [DEPOT.x, H + 0.15, DEPOT.z], size: [W + 0.6, 0.3, D + 0.6], color: SNOW ? '#f4f8ff' : '#6f5a44' })
  // loft in the big left room: a 1.4 m platform at the back wall, reached by a 1 m wide stair from the corridor side
  out.push({ pos: [u(2.2), 0.7, v(16.8)], size: [4, 1.4, 2.4], color: '#7d8a96' })
  out.push(...stairs(u(3.6), v(13.4), 1, 1.4, 1, '#8c7a62', 0, [-1]))
  // cover: crates in the big room and the right-hand rooms, a stack in the hall
  out.push(crate(6.2, 13), crate(6.2, 14.2), crate(16.5, 6, 1), crate(18.2, 12.8), crate(9.4, 3.2, 1))
  return out
}

/** True when a prop lies in the Depot's footprint plus a margin: other props are removed from there so nothing blocks a door. */
export function insideDepot(p: { pos: Vec3; size: Vec3 }, margin = 0.3): boolean {
  return Math.abs(p.pos[0] - DEPOT.x) < DEPOT.w / 2 + margin + p.size[0] / 2 && Math.abs(p.pos[2] - DEPOT.z) < DEPOT.d / 2 + margin + p.size[2] / 2
}
