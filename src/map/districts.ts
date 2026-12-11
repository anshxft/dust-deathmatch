import { buildBuilding, HIDDEN, stairs, type BuildingDef, type Side, type Solid, type Vec3 } from './building'
import { inLandmarkZone } from './zones'

/**
 * Outer districts around the core town: a 9×9 lattice of 16 m blocks with 6 m streets.
 * Each block gets one of a few layouts (house, twin row with alley, corral, shed plaza, dead-end court),
 * turned by a seeded RNG, and some street segments are barricaded so routes twist.
 */

import { SNOW } from './theme'

const WOOD = '#a88a64'
const WOOD_DARK = '#7a6248'
const ADOBE = '#c4a27a'
const CRATE = '#8a6a44'
const BARREL = '#6b4a2e'
// modern cladding on the snow map (materials.ts maps them to plaster), timber and adobe on the sand map
const HOUSE_COLORS = SNOW ? ['#e9edf0', '#7d8a96', '#d9cfbd', '#454b52'] : [WOOD, ADOBE, WOOD_DARK, WOOD_DARK]

export const CELL_CENTERS = [-88, -66, -44, -22, 0, 22, 44, 66, 88]

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const box = (pos: Vec3, size: Vec3, color: string): Solid => ({ pos, size, color })

/** Cells left to the hand-made core, the windmill yard, the long main street and the train line. */
export function isReserved(cx: number, cz: number): boolean {
  if (Math.abs(cx) <= 22 && Math.abs(cz) <= 44) return true // core town + its back alleys
  if (cx === 0) return true // main street runs the full length: the long sniper lane
  if (cx === -44 && (cz === -22 || cz === 0)) return true // windmill yard
  if (cx === 88) return true // train line
  if (cx === -22 && cz === 66) return true // the stockyard (stockyard.ts)
  if (cx === -44 && cz === 22) return true // the hay barn (barn.ts)
  if (cx === -22 && cz === -66) return true // Boot Hill graveyard (graveyard.ts)
  return false
}

// --- quarter turns around the block centre: (x, z) -> (-z, x) ---
const ROT_SIDE: Record<Side, Side> = { n: 'e', e: 's', s: 'w', w: 'n' }
const flipAt = (side: Side, at: number) => (side === 'e' || side === 'w' ? -at : at)

function rotDef(d: BuildingDef): BuildingDef {
  return {
    ...d,
    x: -d.z,
    z: d.x,
    w: d.d,
    d: d.w,
    doors: d.doors.map((o) => ({ side: ROT_SIDE[o.side], at: flipAt(o.side, o.at) })),
    windows: d.windows?.map((o) => ({ ...o, side: ROT_SIDE[o.side], at: flipAt(o.side, o.at) })),
  }
}
const rotSolid = (s: Solid): Solid => ({ ...s, pos: [-s.pos[2], s.pos[1], s.pos[0]], size: [s.size[2], s.size[1], s.size[0]] })

type Layout = { defs: BuildingDef[]; props: Solid[]; named?: boolean }

const crate = (x: number, z: number, stack = 1): Solid[] =>
  Array.from({ length: stack }, (_, i) => box([x, 0.6 + i * 1.2, z], [1.2, 1.2, 1.2], CRATE))
const barrel = (x: number, z: number) => box([x, 0.45, z], [0.8, 0.9, 0.8], BARREL)
const fence = (x: number, z: number, lx: number, lz: number) => box([x, 0.6, z], [lx, 1.2, lz], WOOD_DARK)
/** Wagons are exactly 2 × 1.6 × 4 so TownDetail can find them and add wheels. */
export const WAGON_SIZE: Vec3 = [2, 1.6, 4]
const wagon = (x: number, z: number) => box([x, 0.8, z], [...WAGON_SIZE], WOOD_DARK)
const trough = (x: number, z: number) => box([x, 0.4, z], [2.2, 0.8, 0.9], WOOD)

const pick = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)]

function house(r: () => number): Layout {
  const two = r() < 0.4
  const def: BuildingDef = {
    x: 0,
    z: 0,
    w: pick(r, [10, 12, 12]),
    d: pick(r, [12, 14]),
    floors: two ? 2 : 1,
    color: pick(r, HOUSE_COLORS),
    doors: [{ side: 's', at: 0 }, { side: pick(r, ['e', 'w', 'n'] as Side[]), at: pick(r, [-2, 2]) }],
    windows: [
      { side: 's', at: -3, floor: 0 },
      { side: 'e', at: 2, floor: 0 },
      { side: 'w', at: -2, floor: 0 },
      ...(two ? [{ side: 's' as Side, at: 3, floor: 1 as const }, { side: 'n' as Side, at: 0, floor: 1 as const }] : []),
    ],
  }
  return { defs: [def], props: [...crate(-6.8, -7.2, 2), barrel(6.8, -7.2)], named: true }
}

function twinRow(r: () => number): Layout {
  const a: BuildingDef = { x: -4.5, z: 0, w: 7, d: 14, floors: 1, color: pick(r, HOUSE_COLORS), doors: [{ side: 'w', at: -3 }, { side: 'e', at: 4 }], windows: [{ side: 'w', at: 3, floor: 0 }] }
  const b: BuildingDef = { x: 4.5, z: 0, w: 7, d: 14, floors: r() < 0.3 ? 2 : 1, color: HOUSE_COLORS[1], doors: [{ side: 'e', at: 3 }, { side: 'w', at: -4 }], windows: [{ side: 'e', at: -3, floor: 0 }, { side: 's', at: 0, floor: 0 }] }
  // a crate stack half-blocks the narrow alley between them
  return { defs: [a, b], props: crate(0, r() < 0.5 ? -2 : 2, 2) }
}

function corral(r: () => number): Layout {
  const northGate = r() < 0.5
  return {
    defs: [],
    props: [
      // fence perimeter, 3 m gate on the south and sometimes the north, 0.2 m gaps at two corners
      fence(-4.75, 7.9, 6.5, 0.2), fence(4.75, 7.9, 6.5, 0.2),
      ...(northGate ? [fence(-4.75, -7.9, 6.5, 0.2), fence(4.75, -7.9, 6.5, 0.2)] : [fence(0, -7.9, 16, 0.2)]),
      fence(-7.9, -2, 0.2, 11.6), fence(7.9, 2, 0.2, 11.6),
      trough(-3, -3), wagon(3, -1), barrel(-5, 4), barrel(-4, 4.9), ...crate(5.5, 5.5),
    ],
  }
}

function shedPlaza(r: () => number): Layout {
  const color = pick(r, HOUSE_COLORS)
  const shed = (x: number, z: number, door: Side): BuildingDef => ({ x, z, w: 6, d: 6, floors: 1, color, doors: [{ side: door, at: 0 }] })
  return { defs: [shed(-5, -5, 's'), shed(5, -5, 'w'), shed(-5, 5, 'e'), shed(5, 5, 'n')], props: [box([0, 0.5, 0], [2, 1, 2], ADOBE)] } // well
}

function deadEndCourt(r: () => number): Layout {
  const main: BuildingDef = { x: 0, z: -5, w: 16, d: 6, floors: r() < 0.5 ? 2 : 1, color: pick(r, HOUSE_COLORS), doors: [{ side: 's', at: -4 }, { side: 'n', at: 3 }], windows: [{ side: 's', at: 3, floor: 0 }, { side: 's', at: 0, floor: 1 }] }
  const shed: BuildingDef = { x: -5, z: 5, w: 6, d: 6, floors: 1, color: HOUSE_COLORS[3], doors: [{ side: 'e', at: 1 }] }
  // tall plank fence closes the east side: the court opens only to the south
  return { defs: [main, shed], props: [box([7.9, 1.1, 2.5], [0.2, 2.2, 5], WOOD_DARK), ...crate(3, 1), ...crate(4.2, 1), barrel(-1, 6.5)] }
}

const LAYOUTS = [house, house, twinRow, corral, shedPlaza, deadEndCourt]
const SHOP_NAMES = ['ASSAYER', 'GUNSMITH', 'UNDERTAKER', 'BLACKSMITH', 'CHAPEL', 'DOCTOR', 'MERCANTILE', 'LIVERY', 'SCHOOL', 'JAIL', 'POST OFFICE', 'FEED & SEED']

export type NamedBuilding = { def: BuildingDef; name: string; front: Side }

/** Boxcars on the siding by the platform (their centres). */
export const BOXCAR_X = 90
export const BOXCAR_Z = [-32, -12, 22]

function trainLine(): Solid[] {
  const x = 84
  const out: Solid[] = [box([x, 0.5, 0], [4, 1, 80], '#9a8670')] // platform
  out.push(...stairs(x, 41.5, -1, 1, 3, '#9a8670', 0, []), ...stairs(x, -41.5, 1, 1, 3, '#9a8670', 0, []))
  out.push(box([x, 2.1, -20], [3, 2.2, 6], WOOD)) // ticket booth on the platform
  // boxcars standing on the track: colliders here, drawn by the Blender boxcar (detail.ts)
  out.push(...BOXCAR_Z.map((z) => box([BOXCAR_X, 1.9, z], [3, 3.8, 12], HIDDEN)))
  // rails stay under body height so they never block movement
  out.push(box([89, 0.04, 0], [0.2, 0.08, 198], '#4a4038'), box([91, 0.04, 0], [0.2, 0.08, 198], '#4a4038'))
  out.push(...crate(80, -60, 2), ...crate(81.2, -60), barrel(80, 58), barrel(80.9, 58.6), wagon(95, 62))
  return out
}

/** Block some street segments between blocks so routes twist and some streets dead-end. */
function barricades(r: () => number): Solid[] {
  const out: Solid[] = []
  for (const s of [-77, -55, -33, 33, 55, 77]) {
    for (const c of CELL_CENTERS) {
      if (Math.abs(c) <= 22 || r() > 0.18) continue
      const alongZ = r() < 0.5 // street runs along z at x = s, segment centred at z = c (else mirrored)
      const [x, z] = alongZ ? [s, c] : [c, s]
      if (x >= 77) continue // keep the train approach open
      if (r() < 0.5) out.push(alongZ ? fence(x, z, 6, 0.2) : fence(x, z, 0.2, 6))
      else out.push(alongZ ? box([x, 0.8, z], [4.4, 1.6, 2], WOOD_DARK) : box([x, 0.8, z], [2, 1.6, 4.4], WOOD_DARK), ...crate(alongZ ? x + 2.5 : x, alongZ ? z : z + 2.5))
    }
  }
  return out
}

/** Cells in the south-west that were open ground: filled from their own RNG stream, so the rest of the town stays put. */
const WEST_QUARTER = new Set(['-88,44', '-88,66', '-88,88', '-66,44', '-66,66', '-66,88', '-44,66', '-44,88'])

export function buildDistricts(seed = 7): { solids: Solid[]; buildings: BuildingDef[]; named: NamedBuilding[] } {
  const r = mulberry32(seed)
  const west = mulberry32(seed + 1)
  const solids: Solid[] = []
  const buildings: BuildingDef[] = []
  const named: NamedBuilding[] = []
  for (const cx of CELL_CENTERS) {
    for (const cz of CELL_CENTERS) {
      if (isReserved(cx, cz)) continue
      const late = WEST_QUARTER.has(`${cx},${cz}`)
      const rr = late ? west : r
      const layout = pick(rr, LAYOUTS)(rr)
      const turns = Math.floor(rr() * 4)
      let { defs, props } = layout
      for (let t = 0; t < turns; t += 1) {
        defs = defs.map(rotDef)
        props = props.map(rotSolid)
      }
      const placed = defs.map((d) => ({ ...d, x: d.x + cx, z: d.z + cz }))
      buildings.push(...placed)
      solids.push(...placed.flatMap(buildBuilding))
      solids.push(...props.map((s) => ({ ...s, pos: [s.pos[0] + cx, s.pos[1], s.pos[2] + cz] as Vec3 })))
      if (!late && layout.named && named.length < SHOP_NAMES.length) named.push({ def: placed[0], name: SHOP_NAMES[named.length], front: placed[0].doors[0].side })
    }
  }
  solids.push(...trainLine(), ...barricades(r).filter((b) => !inLandmarkZone(b.pos[0], b.pos[2], 1)))
  return { solids, buildings, named }
}
