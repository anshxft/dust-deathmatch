import { graveyard } from './graveyard'
import type { BuildingDef, Solid, Vec3 } from './building'

/**
 * Landmarks that give the map its shape: an oil works whose steel process platform is a climbable perch over the
 * south end, and a covered railway platform ("Dust Junction") on the east edge.
 * `solids` are colliders, `hidden` invisible colliders (stair ramps, tanks); `pipes` are round steel (tanks, pipe
 * runs, the lattice tower) drawn by IndustrialYard.tsx; the rest is decoration.
 */

export type LandmarkRoof = { pos: Vec3; w: number; d: number; rise: number; alongX: boolean }
export type LandmarkLean = { pos: Vec3; len: number; depth: number; pitch: number; side: 'n' | 's' | 'e' | 'w' }
export type LandmarkSign = { pos: Vec3; yaw: number; text: string; w?: number }
/** A round steel member from a to b: storage tank, pipe, tower leg or brace. */
export type Pipe = { a: Vec3; b: Vec3; r: number; color: string }

const TRIM = '#5a4532'
const RAIL = '#7a6248'
/** Galvanised structural steel, grating decks and corrugated cladding (materials.ts maps them to the metal texture). */
export const STEEL = '#6b737b'
export const GRATE = '#5d646b'
export const CLAD = '#8d959c'
/** Safety-yellow handrails. */
export const SAFETY = '#d1a93a'
/** Pipe paint for IndustrialYard.tsx: white tanks, grey pipe, galvanised lattice, rust-red flare stack. */
export const TANK_WHITE = '#dcdfdf'
export const PIPE_GREY = '#8a9096'
export const LATTICE = '#9aa1a6'
export const FLARE_RED = '#a2463a'

/** A kit piece placed by a landmark (same shape as detail.ts KitPiece). */
export type LandmarkPiece = { kind: 'xbrace' | 'derrick'; pos: Vec3; yaw: number; sx: number; sy: number; sz?: number }

/**
 * Oil works where the church stood (cell -22, 66): a three-level steel process platform with switchback stairs on its
 * east side, a lattice derrick tower rising out of its north half, two white storage tanks and a horizontal vessel in
 * the yard, pipe runs between them and a flare stack. The platform is the high perch: climb flight by flight to the
 * top deck at 9.6 m. Decks, columns, cladding and rails are colliders; stair flights and the round tanks are hidden
 * solid boxes (the treads and tanks are drawn over them) so walking up is smooth for players and bots.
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
    { pos: [x, y0 + (i + 1) * STEP_RISE - 0.025, z + dirZ * (i + 0.5) * STEP_RUN], size: [LANE_W, 0.05, STEP_RUN + 0.02], color: STEEL } as Solid,
    { pos: [x + LANE_W / 2 - 0.03, y0 + (i + 0.5) * STEP_RISE, z + dirZ * (i + 0.5) * STEP_RUN], size: [0.06, STEP_RISE, STEP_RUN], color: STEEL } as Solid,
    { pos: [x - LANE_W / 2 + 0.03, y0 + (i + 0.5) * STEP_RISE, z + dirZ * (i + 0.5) * STEP_RUN], size: [0.06, STEP_RISE, STEP_RUN], color: STEEL } as Solid,
  ]).flat()
}

function siteParts() {
  const { x0, x1, z0, z1 } = SITE
  const cx = (x0 + x1) / 2
  const solids: Solid[] = []
  const hidden: Solid[] = []
  const boxes: Solid[] = []
  const pipes: Pipe[] = []
  const top = DECKS[DECKS.length - 1]
  // H-section columns on a 5 x 4 m grid, up to the top deck
  for (const x of [x0, cx, x1]) for (const z of [z0, 64, 68, z1]) solids.push({ pos: [x, top / 2, z], size: [0.26, top, 0.26], color: STEEL })
  // grating decks: the lower two cover the whole frame; the top one only its south half (the tower stands in the north)
  for (const y of DECKS.slice(0, 2)) solids.push({ pos: [cx, y - 0.1, (z0 + z1) / 2], size: [x1 - x0 + POST, 0.2, z1 - z0 + POST], color: GRATE })
  solids.push({ pos: [cx, top - 0.1, (64 + z1) / 2], size: [x1 - x0 + POST, 0.2, z1 - 64 + POST], color: GRATE })
  // edge beams round every deck (drawn only)
  for (const y of DECKS) {
    for (const z of [z0, z1]) boxes.push({ pos: [cx, y - 0.32, z], size: [x1 - x0, 0.3, 0.16], color: STEEL })
    for (const x of [x0, x1]) boxes.push({ pos: [x, y - 0.32, (z0 + z1) / 2], size: [0.16, 0.3, z1 - z0], color: STEEL })
  }
  // corrugated cladding over part of the frame, so the levels give cover
  solids.push(
    { pos: [x0 - 0.05, 1.2, 63], size: [0.06, 2.4, 6], color: CLAD },
    { pos: [x0 + 2.5, DECKS[0] + 1.2, z0 - 0.05], size: [5, 2.4, 0.06], color: CLAD },
    { pos: [cx + 2.5, DECKS[1] + 1.2, z1 + 0.05], size: [5, 2.4, 0.06], color: CLAD },
    { pos: [x0 - 0.05, DECKS[1] + 1.2, 69], size: [0.06, 2.4, 6], color: CLAD },
  )
  // a process vessel and pump skids on the ground floor (cover inside the frame)
  solids.push({ pos: [cx + 2.5, 0.6, 70], size: [2.4, 1.2, 1.4], color: STEEL }, { pos: [cx - 2.5, 0.45, 66], size: [1.6, 0.9, 1.2], color: STEEL })
  pipes.push({ a: [cx, 0, 66], b: [cx, DECKS[0] - 0.2, 66], r: 0.9, color: TANK_WHITE })
  hidden.push({ pos: [cx, (DECKS[0] - 0.2) / 2, 66], size: [1.5, DECKS[0] - 0.2, 1.5], color: 'none' })
  // switchback stairs up the east side: two lanes, turning at each landing
  const flights: Array<[number, number, 1 | -1, number]> = [
    [LANE_A, 61, 1, 0],
    [LANE_B, 65.8, -1, DECKS[0]],
    [LANE_A, 61, 1, DECKS[1]],
  ]
  for (const [x, z, dir, y0] of flights) {
    hidden.push(...flight(x, z, dir, y0, DECKS[0]))
    boxes.push(...treads(x, z, dir, y0, DECKS[0]))
  }
  // landings, joined to the decks along x = -17, with a yellow handrail on the open side
  const landing = (y: number, za: number, zb: number) => {
    solids.push({ pos: [(x1 + LANE_B + LANE_W / 2) / 2, y - 0.05, (za + zb) / 2], size: [LANE_B + LANE_W / 2 - x1, 0.1, zb - za], color: GRATE })
    solids.push({ pos: [LANE_B + LANE_W / 2 + 0.05, y + 0.5, (za + zb) / 2], size: [0.06, 1, zb - za], color: SAFETY })
  }
  landing(DECKS[0], 65.8, 67.8)
  landing(DECKS[1], 59, 61)
  landing(DECKS[2], 65.8, 67.8)
  // stair tower uprights (drawn only)
  for (const z of [59, 61, 63.4, 65.8, 67.8]) {
    for (const x of [LANE_A - LANE_W / 2, LANE_B + LANE_W / 2]) boxes.push({ pos: [x, (top + 1) / 2, z], size: [0.1, top + 1, 0.1], color: STEEL })
  }
  // handrails: top deck all round (open where the stairs arrive), and the lower decks' open edges
  const rail = (pos: Vec3, size: Vec3) => solids.push({ pos, size, color: SAFETY })
  rail([cx, top + 0.5, z1 + 0.05], [x1 - x0, 1, 0.06])
  rail([x0 - 0.05, top + 0.5, (64 + z1) / 2], [0.06, 1, z1 - 64])
  rail([cx, top + 0.5, 64], [x1 - x0, 1, 0.06])
  rail([x1 + 0.05, top + 0.5, 64.9], [0.06, 1, 1.8])
  rail([x1 + 0.05, top + 0.5, 70], [0.06, 1, 4.4])
  for (const y of DECKS.slice(0, 2)) boxes.push({ pos: [cx, y + 1.0, z0 - 0.05], size: [x1 - x0, 0.05, 0.05], color: SAFETY }, { pos: [cx, y + 0.5, z0 - 0.05], size: [x1 - x0, 0.05, 0.05], color: SAFETY })
  // lattice derrick tower out of the north half: four legs tapering to a crown, ring girts and X bracing every bay
  const TOWER_H = 27
  const base = { x0: x0 + 0.4, x1: cx - 0.4, z0: z0 + 0.4, z1: 63.6 }
  const tcx = (base.x0 + base.x1) / 2
  const tcz = (base.z0 + base.z1) / 2
  const leg = (x: number, z: number, y: number): Vec3 => {
    const k = 1 - 0.72 * (y / TOWER_H)
    return [tcx + (x - tcx) * k, y, tcz + (z - tcz) * k]
  }
  const corners: Array<[number, number]> = [[base.x0, base.z0], [base.x1, base.z0], [base.x1, base.z1], [base.x0, base.z1]]
  for (const [x, z] of corners) pipes.push({ a: leg(x, z, 0), b: leg(x, z, TOWER_H), r: 0.11, color: LATTICE })
  const BAY = 3
  for (let y = 0; y < TOWER_H - 0.1; y += BAY) {
    const y1 = Math.min(TOWER_H, y + BAY)
    for (let i = 0; i < 4; i += 1) {
      const [ax, az] = corners[i]
      const [bx, bz] = corners[(i + 1) % 4]
      pipes.push({ a: leg(ax, az, y1), b: leg(bx, bz, y1), r: 0.06, color: LATTICE })
      pipes.push({ a: leg(ax, az, y), b: leg(bx, bz, y1), r: 0.04, color: LATTICE }, { a: leg(bx, bz, y), b: leg(ax, az, y1), r: 0.04, color: LATTICE })
    }
  }
  // the crown: a small platform and a mast
  boxes.push({ pos: [tcx, TOWER_H + 0.05, tcz], size: [1.6, 0.1, 1.6], color: GRATE })
  pipes.push({ a: [tcx, TOWER_H, tcz], b: [tcx, TOWER_H + 4, tcz], r: 0.07, color: LATTICE })
  for (const [x, z] of corners) hidden.push({ pos: [x, 1.5, z], size: [0.24, 3, 0.24], color: 'none' })
  // yard: two white storage tanks to the west with ladders, a horizontal vessel on saddles out front, pipe runs between
  const tank = (x: number, z: number, r: number, h: number) => {
    pipes.push({ a: [x, 0, z], b: [x, h, z], r, color: TANK_WHITE }, { a: [x, h, z], b: [x, h + 0.35, z], r: r * 0.55, color: TANK_WHITE })
    hidden.push({ pos: [x, h / 2, z], size: [r * 1.5, h, r * 1.5], color: 'none' })
    boxes.push({ pos: [x + r + 0.12, h / 2, z], size: [0.08, h, 0.5], color: SAFETY })
  }
  tank(-30.5, 73.5, 2.1, 6.5)
  tank(-30.8, 58, 1.8, 5.2)
  pipes.push({ a: [-25, 1.1, 57.2], b: [-19, 1.1, 57.2], r: 1.05, color: TANK_WHITE })
  hidden.push({ pos: [-22, 1.0, 57.2], size: [6, 2.0, 1.6], color: 'none' })
  for (const x of [-24, -20]) boxes.push({ pos: [x, 0.35, 57.2], size: [0.3, 0.7, 1.8], color: STEEL })
  // pipe rack: three lines from the tanks along the west face and over to the vessel, on steel bents
  for (const [y, r] of [[2.7, 0.16], [2.95, 0.12], [3.15, 0.09]] as const) {
    pipes.push({ a: [-27.9, y, 73.5], b: [-27.9, y, 58], r, color: PIPE_GREY }, { a: [-27.9, y, 66], b: [x0, y, 66], r, color: PIPE_GREY })
  }
  for (const z of [59, 63, 67, 71.5]) boxes.push({ pos: [-27.9, 1.3, z], size: [0.18, 2.6, 0.18], color: STEEL }, { pos: [-27.9, 2.55, z], size: [0.18, 0.12, 0.8], color: STEEL })
  pipes.push({ a: [-26.5, 2.7, 58], b: [-26.5, 2.7, 57.2], r: 0.12, color: PIPE_GREY }, { a: [-26.5, 2.7, 57.2], b: [-25, 1.4, 57.2], r: 0.12, color: PIPE_GREY })
  // flare stack behind the tanks: rust-red with a guy-wired tip
  pipes.push({ a: [-31.5, 0, 66], b: [-31.5, 16, 66], r: 0.32, color: FLARE_RED }, { a: [-31.5, 16, 66], b: [-31.5, 16.8, 66], r: 0.45, color: PIPE_GREY })
  hidden.push({ pos: [-31.5, 1.5, 66], size: [0.5, 3, 0.5], color: 'none' })
  const signs: LandmarkSign[] = [{ pos: [cx, DECKS[0] + 1.6, z0 - 0.15], yaw: Math.PI, text: 'SILVER CREEK OIL WORKS', w: 6 }]
  return { solids, hidden, boxes, pipes, signs }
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
    pieces: boot.pieces,
    pipes: site.pipes,
    /** landmark buildings that get the usual frames, trim and glazing (none now) */
    buildings: [] as BuildingDef[],
  }
}
