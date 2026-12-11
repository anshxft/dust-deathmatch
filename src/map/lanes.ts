import { overlaps, type Solid, type Vec3 } from './building'
import { inLandmarkZone } from './zones'

/**
 * Competitive-map structure laid over the town: named callouts, and cover along every lane so that no open stretch
 * is longer than about 12 m. The main street stays the one long sniper lane (cover sits at its edges, the middle
 * stays open); every other street gets a chicane: cover on alternating sides, always leaving a 3 m gap to run through.
 */

export type Callout = { name: string; x: number; z: number; w: number; d: number; color: string }

/** Named areas, shown on the minimap and in the callout debug view (`?callouts`). */
export const CALLOUTS: Callout[] = [
  { name: 'Depot Corridor', x: -30, z: 7, w: 20, d: 2, color: '#e8a548' },
  { name: 'Depot Loft', x: -37.5, z: 14.8, w: 4, d: 2.4, color: '#e8a548' },
  { name: 'Depot', x: -30, z: 7, w: 20, d: 18, color: '#c8553d' },
  { name: 'Main Street', x: 0, z: 0, w: 12, d: 80, color: '#e8a548' },
  { name: 'North Gate', x: 0, z: -90, w: 18, d: 18, color: '#d6d6d6' },
  { name: 'South Square', x: 0, z: 48, w: 24, d: 16, color: '#d6d6d6' },
  { name: 'Saloon', x: -13, z: -30, w: 10, d: 14, color: '#c8553d' },
  { name: 'Bank', x: -13, z: 4, w: 10, d: 10, color: '#3d7ac8' },
  { name: 'Stable', x: -13, z: 22, w: 10, d: 14, color: '#6f9a4a' },
  { name: 'Sheriff', x: 13, z: -28, w: 10, d: 10, color: '#3d7ac8' },
  { name: 'Hotel', x: 14, z: -10, w: 12, d: 16, color: '#c8553d' },
  { name: 'Telegraph', x: 13, z: 24, w: 10, d: 10, color: '#6f9a4a' },
  { name: 'West Alley', x: -26, z: 0, w: 8, d: 90, color: '#9a8fd0' },
  { name: 'East Alley', x: 26, z: 0, w: 8, d: 90, color: '#9a8fd0' },
  { name: 'Windmill', x: -45, z: -10, w: 22, d: 22, color: '#e8a548' },
  { name: 'Barn', x: -44, z: 22, w: 16, d: 12, color: '#c8553d' },
  { name: 'Stockyard', x: -22, z: 66, w: 18, d: 18, color: '#6f9a4a' },
  { name: 'Boot Hill', x: -22, z: -66, w: 18, d: 18, color: '#9a8fd0' },
  { name: 'Rail Platform', x: 86, z: 0, w: 14, d: 80, color: '#e8a548' },
]

export function calloutAt(x: number, z: number): Callout | undefined {
  return CALLOUTS.find((c) => Math.abs(x - c.x) <= c.w / 2 && Math.abs(z - c.z) <= c.d / 2)
}

const WOOD_DARK = '#7a6248'
const CRATE = '#8a6a44'
const BARREL = '#6b4a2e'
const ROCK = '#8e7a64'
const SNOW_WALL = '#e9edf0'
const GAP = 12 // metres between cover pieces along a lane
const STREETS = [-77, -55, -33, -11, 11, 33, 55, 77]
const CELLS = [-88, -66, -44, -22, 0, 22, 44, 66, 88]
const WAGON: Vec3 = [2, 1.6, 4]

/** One piece of cover, picked by a counter so neighbours differ: crate stack, barrels, snow wall, rock, wagon. */
function piece(x: number, z: number, along: 'x' | 'z', k: number): Solid[] {
  const kind = k % 5
  if (kind === 0) return [{ pos: [x, 0.6, z], size: [1.2, 1.2, 1.2], color: CRATE }, { pos: [x + (along === 'z' ? 0 : 1.2), 0.6, z + (along === 'z' ? 1.2 : 0)], size: [1.2, 1.2, 1.2], color: CRATE }]
  if (kind === 1) return [{ pos: [x, 0.45, z], size: [0.8, 0.9, 0.8], color: BARREL }, { pos: [x + 0.9, 0.45, z], size: [0.8, 0.9, 0.8], color: BARREL }, { pos: [x + 0.45, 1.35, z], size: [0.8, 0.9, 0.8], color: BARREL }]
  if (kind === 2) return [{ pos: [x, 0.65, z], size: along === 'z' ? [0.6, 1.3, 3] : [3, 1.3, 0.6], color: SNOW_WALL }]
  if (kind === 3) return [{ pos: [x, 0.8, z], size: [2.2, 1.6, 2.2], color: ROCK }]
  return [{ pos: [x, WAGON[1] / 2, z], size: along === 'z' ? [WAGON[0], WAGON[1], WAGON[2]] : [WAGON[2], WAGON[1], WAGON[0]], color: WOOD_DARK }]
}

/**
 * Cover for every lane. `taken` is everything already standing (buildings, props), `keepClear` the spawn and crate
 * positions: a piece that would touch either is skipped, so nothing blocks a doorway, a spawn or a crate.
 */
export function laneCover(taken: Solid[], keepClear: Vec3[]): Solid[] {
  const out: Solid[] = []
  let n = 0
  const tryAdd = (list: Solid[]) => {
    const ok = list.every(
      (s) =>
        Math.abs(s.pos[0]) < 97 &&
        Math.abs(s.pos[2]) < 97 &&
        !inLandmarkZone(s.pos[0], s.pos[2], 3) &&
        !taken.some((t) => overlaps({ pos: s.pos, size: [s.size[0] + 2.4, s.size[1], s.size[2] + 2.4] }, t)) &&
        !out.some((t) => overlaps(s, t)) &&
        keepClear.every((p) => Math.hypot(s.pos[0] - p[0], s.pos[2] - p[2]) > 4.5),
    )
    if (ok) out.push(...list)
  }
  // the long street: cover along both edges, alternating, so the middle stays one open sniper lane
  for (let z = -92; z <= 92; z += GAP) {
    n += 1
    tryAdd(piece(n % 2 === 0 ? -4.4 : 4.4, z, 'z', n))
  }
  // every other street: a chicane, cover on alternating sides of the centre line
  for (const s of STREETS) {
    for (const c of CELLS) {
      for (const half of [-GAP / 2, GAP / 2]) {
        n += 1
        const side = (n % 2 === 0 ? 1 : -1) * 1.5
        tryAdd(piece(s + side, c + half, 'z', n)) // street running north-south
        n += 1
        tryAdd(piece(c + half, s - side, 'x', n)) // street running east-west
      }
    }
  }
  return out
}
