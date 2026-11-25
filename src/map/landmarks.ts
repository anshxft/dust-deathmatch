import { buildBuilding, stairs, type BuildingDef, type Solid, type Vec3 } from './building'

/**
 * Landmarks that give the map its shape: a white church whose bell tower is a climbable sniper perch over the
 * south end, and a covered railway platform ("Dust Junction") on the east edge.
 * `solids` are colliders (walls, tower, stairs, railings); the rest is decoration.
 */

export type LandmarkRoof = { pos: Vec3; w: number; d: number; rise: number; alongX: boolean }
export type LandmarkLean = { pos: Vec3; len: number; depth: number; pitch: number; side: 'n' | 's' | 'e' | 'w' }
export type LandmarkSign = { pos: Vec3; yaw: number; text: string; w?: number }

const WHITE = '#c4a27a' // plaster
const STONE = '#8e7a64'
const TRIM = '#5a4532'
const RAIL = '#7a6248'
const BELL = '#b48a3c'

/** Church block (cell -22, 66): the nave faces north, toward town. */
export const CHURCH: BuildingDef = {
  x: -22,
  z: 66,
  w: 9,
  d: 14,
  floors: 1,
  color: WHITE,
  doors: [{ side: 'n', at: 0 }],
  windows: [
    { side: 'e', at: -3, floor: 0 },
    { side: 'e', at: 3, floor: 0 },
    { side: 'w', at: -3, floor: 0 },
    { side: 'w', at: 3, floor: 0 },
  ],
}

const TOWER = { x: -16, z: 72, size: 3, h: 6 }
const RAIL_H = 1

function churchSolids(): Solid[] {
  const t = TOWER
  const out: Solid[] = [...buildBuilding(CHURCH)]
  // stone bell tower: solid core you climb on top of
  out.push({ pos: [t.x, t.h / 2, t.z], size: [t.size, t.h, t.size], color: STONE })
  // stairs up its north face, along the church's east wall
  out.push(...stairs(t.x, t.z - t.size / 2 - (t.h / 0.2) * 0.3, 1, t.h, 1.4, RAIL))
  // railings round the top, open on the north where the stairs arrive
  const top = t.h + RAIL_H / 2
  out.push(
    { pos: [t.x, top, t.z + t.size / 2 - 0.05], size: [t.size, RAIL_H, 0.1], color: RAIL },
    { pos: [t.x - t.size / 2 + 0.05, top, t.z], size: [0.1, RAIL_H, t.size], color: RAIL },
    { pos: [t.x + t.size / 2 - 0.05, top, t.z], size: [0.1, RAIL_H, t.size], color: RAIL },
  )
  return out
}

function churchDecor(): { boxes: Solid[]; roofs: LandmarkRoof[]; signs: LandmarkSign[] } {
  const t = TOWER
  const c = CHURCH
  const boxes: Solid[] = []
  // belfry: four posts, a small roof and the bell
  const postH = 2.4
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxes.push({ pos: [t.x + sx * 1.35, t.h + postH / 2, t.z + sz * 1.35], size: [0.18, postH, 0.18], color: TRIM })
  boxes.push({ pos: [t.x, t.h + postH - 0.5, t.z], size: [0.7, 0.8, 0.7], color: BELL }, { pos: [t.x, t.h + postH - 0.05, t.z], size: [0.1, 0.2, 0.1], color: TRIM })
  // cross on the front gable and a stone step at the door
  const rise = c.w * 0.32
  const gableTop = 3.2 + 0.3 + rise
  boxes.push({ pos: [c.x, gableTop + 0.9, c.z - c.d / 2 - 0.2], size: [0.16, 1.6, 0.16], color: TRIM }, { pos: [c.x, gableTop + 1.2, c.z - c.d / 2 - 0.2], size: [0.9, 0.16, 0.16], color: TRIM })
  boxes.push({ pos: [c.x, 0.08, c.z - c.d / 2 - 0.8], size: [3, 0.16, 1.4], color: STONE })
  // pews inside: two rows facing the altar at the south end
  for (let z = c.z - c.d / 2 + 2.5; z < c.z + c.d / 2 - 3; z += 1.6) {
    for (const sx of [-1, 1]) boxes.push({ pos: [c.x + sx * 2.2, 0.25, z], size: [2.8, 0.5, 0.5], color: RAIL }, { pos: [c.x + sx * 2.2, 0.75, z + 0.22], size: [2.8, 0.6, 0.08], color: RAIL })
  }
  boxes.push({ pos: [c.x, 0.5, c.z + c.d / 2 - 1.3], size: [2.2, 1, 0.9], color: WHITE }) // altar
  const roofs: LandmarkRoof[] = [
    { pos: [c.x, 3.2 + 0.3 + 0.02, c.z], w: c.w + 0.6, d: c.d + 0.6, rise, alongX: false },
    { pos: [t.x, t.h + postH + 0.02, t.z], w: 3.6, d: 3.6, rise: 1.4, alongX: false },
  ]
  return { boxes, roofs, signs: [{ pos: [c.x, 2.9, c.z - c.d / 2 - 0.2], yaw: Math.PI, text: 'CHURCH', w: 3.4 }] }
}

/** Covered platform on the railway: a pitched canopy on posts, benches and the station board. */
function stationDecor(): { boxes: Solid[]; leans: LandmarkLean[]; signs: LandmarkSign[] } {
  const x = 84
  const deck = 1
  const h = 3
  const boxes: Solid[] = []
  for (let z = -16; z <= 16; z += 4) for (const px of [x - 1.6, x + 1.6]) boxes.push({ pos: [px, deck + h / 2, z], size: [0.16, h, 0.16], color: TRIM })
  for (const z of [-10, 6]) boxes.push({ pos: [x - 1.2, deck + 0.25, z], size: [0.5, 0.5, 2.4], color: RAIL }, { pos: [x - 1.45, deck + 0.7, z], size: [0.08, 0.5, 2.4], color: RAIL })
  // the canopy: two slopes meeting over the middle of the platform
  const pitch = Math.atan2(0.5, 2.2)
  const leans: LandmarkLean[] = [
    { pos: [x - 1.1, deck + h + 0.25, 0], len: 34, depth: 2.35, pitch, side: 'w' },
    { pos: [x + 1.1, deck + h + 0.25, 0], len: 34, depth: 2.35, pitch, side: 'e' },
  ]
  return { boxes, leans, signs: [{ pos: [x - 1.7, deck + h - 0.5, 0], yaw: -Math.PI / 2, text: 'DUST JUNCTION', w: 4.5 }] }
}

/** Landmark colliders and decoration, built once. */
export function landmarks() {
  const church = churchDecor()
  const station = stationDecor()
  return {
    solids: churchSolids(),
    boxes: [...church.boxes, ...station.boxes],
    roofs: church.roofs,
    leans: station.leans,
    signs: [...church.signs, ...station.signs],
    /** the church gets the usual frames, trim and glazing */
    buildings: [CHURCH],
  }
}
