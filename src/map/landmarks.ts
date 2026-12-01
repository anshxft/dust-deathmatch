import { graveyard } from './graveyard'
import type { BuildingDef, Solid, Vec3 } from './building'

/**
 * Landmarks that give the map its shape: a hotel under construction whose scaffold is a climbable perch over the
 * south end, and a covered railway platform ("Dust Junction") on the east edge.
 * `solids` are colliders, `hidden` invisible colliders (stair ramps); the rest is decoration.
 */

export type LandmarkRoof = { pos: Vec3; w: number; d: number; rise: number; alongX: boolean }
export type LandmarkLean = { pos: Vec3; len: number; depth: number; pitch: number; side: 'n' | 's' | 'e' | 'w' }
export type LandmarkSign = { pos: Vec3; yaw: number; text: string; w?: number }

const TRIM = '#5a4532'
const RAIL = '#7a6248'
/** Fresh-sawn pine (materials.ts maps it to the Blender lumber texture). */
export const LUMBER = '#d4b48a'
/** Rough plank sheathing nailed over part of the frame (cover). */
const SHEATH = '#b89870'

/** A kit piece placed by a landmark (same shape as detail.ts KitPiece). */
export type LandmarkPiece = { kind: 'xbrace' | 'derrick'; pos: Vec3; yaw: number; sx: number; sy: number; sz?: number }

/**
 * Construction site where the church stood (cell -22, 66): the timber frame of a three-storey hotel going up, with
 * scaffold stairs on its east side and a derrick crane on the top deck. It is the new high perch: you climb the
 * scaffold flight by flight to the top deck at 9.6 m. Decks, posts, sheathing and railings are colliders; the stair
 * flights are hidden solid ramps (open treads are drawn over them) so walking up is smooth for players and bots.
 */
const SITE = { x0: -27, x1: -17, z0: 60, z1: 72 }
const DECKS = [3.2, 6.4, 9.6]
const POST = 0.2
const LANE_A = -15.65
const LANE_B = -14.45
const LANE_W = 1.1
const STEP_RISE = 0.2
const STEP_RUN = 0.3

/** One flight of stairs from height y0 up `rise`, starting at z and climbing along dirZ: solid ramp steps. */
function flight(x: number, z: number, dirZ: 1 | -1, y0: number, rise: number): Solid[] {
  const n = Math.round(rise / STEP_RISE)
  return Array.from({ length: n }, (_, i) => {
    const h = (i + 1) * STEP_RISE
    return { pos: [x, y0 + h / 2, z + dirZ * (i + 0.5) * STEP_RUN], size: [LANE_W, h, STEP_RUN], color: 'none' }
  })
}
/** The treads you see on a flight: a plank on each step and a riser board under its nose. */
function treads(x: number, z: number, dirZ: 1 | -1, y0: number, rise: number): Solid[] {
  const n = Math.round(rise / STEP_RISE)
  return Array.from({ length: n }, (_, i) => [
    { pos: [x, y0 + (i + 1) * STEP_RISE - 0.025, z + dirZ * (i + 0.5) * STEP_RUN], size: [LANE_W, 0.05, STEP_RUN + 0.02], color: LUMBER } as Solid,
    { pos: [x + LANE_W / 2 - 0.03, y0 + (i + 0.5) * STEP_RISE, z + dirZ * (i + 0.5) * STEP_RUN], size: [0.06, STEP_RISE, STEP_RUN], color: LUMBER } as Solid,
    { pos: [x - LANE_W / 2 + 0.03, y0 + (i + 0.5) * STEP_RISE, z + dirZ * (i + 0.5) * STEP_RUN], size: [0.06, STEP_RISE, STEP_RUN], color: LUMBER } as Solid,
  ]).flat()
}

function siteParts() {
  const { x0, x1, z0, z1 } = SITE
  const cx = (x0 + x1) / 2
  const solids: Solid[] = []
  const hidden: Solid[] = []
  const boxes: Solid[] = []
  const pieces: LandmarkPiece[] = []
  const top = DECKS[DECKS.length - 1]
  // posts on a 5 x 4 m grid, up to the top deck
  for (const x of [x0, cx, x1]) for (const z of [z0, 64, 68, z1]) solids.push({ pos: [x, top / 2, z], size: [POST, top, POST], color: LUMBER })
  // decks: the first two are planked over; the top one is half planked, joists still open on the north half
  for (const y of DECKS.slice(0, 2)) solids.push({ pos: [cx, y - 0.1, (z0 + z1) / 2], size: [x1 - x0 + POST, 0.2, z1 - z0 + POST], color: LUMBER })
  solids.push({ pos: [cx, top - 0.1, (64 + z1) / 2], size: [x1 - x0 + POST, 0.2, z1 - 64 + POST], color: LUMBER })
  for (let z = z0 + 0.3; z < 64; z += 0.6) boxes.push({ pos: [cx, top - 0.15, z], size: [x1 - x0, 0.25, 0.07], color: LUMBER })
  // sheathing: rough boards over part of the frame, so the floors give cover
  solids.push(
    { pos: [x0 - 0.05, 1.2, 63], size: [0.06, 2.4, 6], color: SHEATH },
    { pos: [x0 + 2.5, DECKS[0] + 1.2, z0 - 0.05], size: [5, 2.4, 0.06], color: SHEATH },
    { pos: [cx + 2.5, DECKS[1] + 1.2, z1 + 0.05], size: [5, 2.4, 0.06], color: SHEATH },
    { pos: [x0 - 0.05, DECKS[1] + 1.2, 69], size: [0.06, 2.4, 6], color: SHEATH },
  )
  // studs, plates and window headers framed into the unsheathed walls (drawn only)
  for (const y of [0, DECKS[0], DECKS[1]]) {
    for (let x = x0 + 0.6; x < x1 - 0.3; x += 0.6) boxes.push({ pos: [x, y + 1.25, z1], size: [0.05, 2.5, 0.1], color: LUMBER })
    boxes.push({ pos: [cx, y + 0.04, z1], size: [x1 - x0, 0.08, 0.12], color: LUMBER }, { pos: [cx, y + 2.54, z1], size: [x1 - x0, 0.08, 0.12], color: LUMBER })
  }
  // cross bracing in some bays (Blender piece, scaled to the bay)
  const brace = (pos: Vec3, yaw: number, w: number, h: number) => pieces.push({ kind: 'xbrace', pos, yaw, sx: w, sy: h })
  brace([x1, 0, 70], Math.PI / 2, 4, DECKS[0])
  brace([x1, DECKS[1], 62], Math.PI / 2, 4, DECKS[0])
  brace([x0, DECKS[0], 62], -Math.PI / 2, 4, DECKS[0])
  brace([cx - 2.5, DECKS[1], z0], Math.PI, 5, DECKS[0])
  // scaffold stairs up the east side: two lanes, switching back at each landing
  const flights: Array<[number, number, 1 | -1, number]> = [
    [LANE_A, 61, 1, 0],
    [LANE_B, 65.8, -1, DECKS[0]],
    [LANE_A, 61, 1, DECKS[1]],
  ]
  for (const [x, z, dir, y0] of flights) {
    hidden.push(...flight(x, z, dir, y0, DECKS[0]))
    boxes.push(...treads(x, z, dir, y0, DECKS[0]))
  }
  // landings, joined to the frame's decks along x = -17
  const landing = (y: number, za: number, zb: number) => {
    solids.push({ pos: [(x1 + LANE_B + LANE_W / 2) / 2, y - 0.05, (za + zb) / 2], size: [LANE_B + LANE_W / 2 - x1, 0.1, zb - za], color: LUMBER })
    // guard rail on the scaffold's open side
    solids.push({ pos: [LANE_B + LANE_W / 2 + 0.05, y + 0.5, (za + zb) / 2], size: [0.06, 1, zb - za], color: LUMBER })
  }
  landing(DECKS[0], 65.8, 67.8)
  landing(DECKS[1], 59, 61)
  landing(DECKS[2], 65.8, 67.8)
  // scaffold uprights and ledgers (drawn only)
  for (const z of [59, 61, 63.4, 65.8, 67.8]) {
    for (const x of [LANE_A - LANE_W / 2, LANE_B + LANE_W / 2]) boxes.push({ pos: [x, (top + 1) / 2, z], size: [0.08, top + 1, 0.08], color: LUMBER })
  }
  // top deck railing, open where the stairs arrive
  const rail = (pos: Vec3, size: Vec3) => solids.push({ pos, size, color: LUMBER })
  rail([cx, top + 0.5, z1 + 0.05], [x1 - x0, 1, 0.06])
  rail([x0 - 0.05, top + 0.5, (64 + z1) / 2], [0.06, 1, z1 - 64])
  rail([cx, top + 0.5, 64], [x1 - x0, 1, 0.06])
  rail([x1 + 0.05, top + 0.5, 64.9], [0.06, 1, 1.8])
  rail([x1 + 0.05, top + 0.5, 70], [0.06, 1, 4.4])
  // the derrick works from the top deck, swinging a bundle of beams out over the street side
  pieces.push({ kind: 'derrick', pos: [x0 + 1.5, top, 70], yaw: 0, sx: 1, sy: 1 })
  // yard: stacked beams and a sawhorse (the stacks are cover)
  solids.push({ pos: [x0 - 2, 0.35, 66], size: [1.2, 0.7, 4.2], color: LUMBER }, { pos: [x0 - 2, 0.85, 66.3], size: [0.9, 0.3, 3.6], color: LUMBER })
  boxes.push({ pos: [cx, 0.75, z0 - 3], size: [1.6, 0.08, 0.12], color: LUMBER }, { pos: [cx - 0.7, 0.37, z0 - 3], size: [0.1, 0.74, 0.5], color: LUMBER }, { pos: [cx + 0.7, 0.37, z0 - 3], size: [0.1, 0.74, 0.5], color: LUMBER })
  const signs: LandmarkSign[] = [{ pos: [cx, DECKS[0] + 1.6, z0 - 0.15], yaw: Math.PI, text: 'HOTEL ANNEX - COMING SOON', w: 6 }]
  return { solids, hidden, boxes, pieces, signs }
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
  const site = siteParts()
  const station = stationDecor()
  const boot = graveyard()
  return {
    solids: [...site.solids, ...boot.solids],
    hidden: site.hidden,
    boxes: [...site.boxes, ...station.boxes],
    roofs: [] as LandmarkRoof[],
    leans: station.leans,
    signs: [...site.signs, ...station.signs, ...boot.signs],
    pieces: [...site.pieces, ...boot.pieces],
    /** landmark buildings that get the usual frames, trim and glazing (none now) */
    buildings: [] as BuildingDef[],
  }
}
