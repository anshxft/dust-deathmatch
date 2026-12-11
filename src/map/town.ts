import { CRATE_SPOTS } from '../game/crateSpots'
import { buildBuilding, frontage, overlaps, type BuildingDef, type Solid, type Vec3 } from './building'
import { buildDistricts } from './districts'
import { landmarks } from './landmarks'
import { inLandmarkZone } from './zones'
import { laneCover } from './lanes'
import { depotSolids, insideDepot } from './compound'
import { SNOW } from './theme'
import { WINDMILL_SOLIDS } from './windmill'
import { BARN_BALES, BARN_HIDDEN } from './barn'
import { vaultParts } from './vault'
import { bankSolids } from './interiors'

/** Grey-box western town. North = -z, south = +z. Main street runs N–S along x = 0. */

export const TOWN_BOUNDS = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }

const WOOD = '#a88a64'
const WOOD_DARK = '#7a6248'
const ADOBE = '#c4a27a'
const ROCK = '#8e7a64'
const CRATE = '#8a6a44'
// modern house walls: painted cladding in white, slate, charcoal and sand (materials.ts maps them to smooth plaster)
// the sand map keeps the old timber and adobe
const HOUSE_WHITE = SNOW ? '#e9edf0' : WOOD
const HOUSE_SLATE = SNOW ? '#7d8a96' : ADOBE
const HOUSE_DARK = SNOW ? '#454b52' : WOOD_DARK
const HOUSE_SAND = SNOW ? '#d9cfbd' : ADOBE

// West row faces the street through east-side doors; back doors open to the west alley.
const westRow: BuildingDef[] = [
  { x: -13, z: -30, w: 10, d: 14, floors: 2, color: HOUSE_WHITE, doors: [{ side: 'e', at: 0 }, { side: 'w', at: 3 }], windows: [{ side: 'e', at: -4, floor: 1 }, { side: 'e', at: 4, floor: 1 }, { side: 'e', at: 0, floor: 1, tall: true }, { side: 'n', at: 0, floor: 1 }] }, // saloon (upstairs door onto the balcony)
  { x: -13, z: -12, w: 10, d: 10, floors: 1, color: HOUSE_SAND, doors: [{ side: 'e', at: 0 }, { side: 's', at: 2 }], windows: [{ side: 'e', at: 3, floor: 0 }] }, // general store
  { x: -13, z: 4, w: 10, d: 10, floors: 1, color: HOUSE_SAND, doors: [{ side: 'e', at: 0 }, { side: 'w', at: -2 }], windows: [{ side: 'e', at: -3, floor: 0 }] }, // bank
  { x: -13, z: 22, w: 10, d: 14, floors: 1, color: HOUSE_DARK, doors: [{ side: 'e', at: 2 }, { side: 'e', at: -3 }, { side: 'w', at: 0 }] }, // stable
]

// East row faces the street through west-side doors; back doors open to the east alley.
const eastRow: BuildingDef[] = [
  { x: 13, z: -28, w: 10, d: 10, floors: 1, color: HOUSE_SLATE, doors: [{ side: 'w', at: 0 }, { side: 'e', at: 2 }], windows: [{ side: 'w', at: 3, floor: 0 }] }, // sheriff office
  // the Grand Hotel: three storeys, a switchback stair inside, a balcony on each upper floor over the boardwalk
  {
    x: 14, z: -10, w: 12, d: 16, floors: 3, color: HOUSE_WHITE,
    doors: [{ side: 'w', at: 0 }, { side: 'e', at: -3 }],
    windows: [
      { side: 'w', at: -4.5, floor: 0 }, { side: 'w', at: 4.5, floor: 0 },
      ...([1, 2] as const).flatMap((floor) => [
        ...[-5.6, -2.8, 2.8, 5.6].map((at) => ({ side: 'w' as const, at, floor })),
        { side: 'w' as const, at: 0, floor, tall: true },
        ...[-3, 3].flatMap((at) => [{ side: 'n' as const, at, floor }, { side: 's' as const, at, floor }]),
        ...[-4.5, 4.5].map((at) => ({ side: 'e' as const, at, floor })),
      ]),
    ],
  },
  { x: 13, z: 8, w: 8, d: 8, floors: 1, color: HOUSE_DARK, doors: [{ side: 'w', at: 0 }], windows: [{ side: 's', at: 0, floor: 0 }] }, // barber
  { x: 13, z: 24, w: 10, d: 10, floors: 1, color: HOUSE_SAND, doors: [{ side: 'w', at: -2 }, { side: 'n', at: 0 }], windows: [{ side: 'w', at: 2, floor: 0 }] }, // telegraph
]

function box(pos: Vec3, size: Vec3, color: string): Solid {
  return { pos, size, color }
}

function windmillYard(): Solid[] {
  // the windmill itself (windmill.ts, drawn by its Blender model); a post-and-rail corral round the yard with gaps
  const out: Solid[] = [...WINDMILL_SOLIDS]
  out.push(box([-45, 0.6, -20], [16, 1.2, 0.2], WOOD), box([-45, 0.6, 0], [10, 1.2, 0.2], WOOD), box([-53, 0.6, -10], [0.2, 1.2, 20], WOOD))
  out.push(box([-41, 0.7, -14], [2, 1.4, 1.2], WOOD), box([-48, 0.7, -4], [1.4, 1.4, 1.4], CRATE)) // trough, crate
  return out
}

function streetCover(): Solid[] {
  return [
    box([-3, 0.8, -20], [2, 1.6, 4], WOOD_DARK), // wagon
    box([4, 0.6, -2], [1.2, 1.2, 1.2], CRATE),
    box([5.2, 0.6, -2], [1.2, 1.2, 1.2], CRATE),
    box([4.6, 1.8, -2], [1.2, 1.2, 1.2], CRATE),
    box([-4, 0.45, 12], [0.8, 0.9, 0.8], '#6b4a2e'), // barrels
    box([-4, 0.45, 13], [0.8, 0.9, 0.8], '#6b4a2e'),
    box([3, 0.8, 30], [2, 1.6, 4], WOOD_DARK), // wagon
    box([0, 1, 42], [6, 2, 1.2], ADOBE), // well wall at south square
    box([-28, 0.6, -18], [1.2, 1.2, 1.2], CRATE), // west alley
    box([28, 0.6, 16], [1.2, 1.2, 1.2], CRATE), // east alley
    box([-30, 1.5, 40], [8, 3, 6], ROCK), // rocks south-west
    box([30, 1.2, 46], [6, 2.4, 5], ROCK), // rocks south-east
    box([-32, 1.2, -46], [6, 2.4, 6], ROCK), // rocks north-west
  ]
}

/** Street-facing buildings with their sign names (west row then east row). */
export const TOWN_BUILDINGS: Array<{ def: BuildingDef; name: string; front: 'e' | 'w' }> = [
  ...['SALOON', 'GENERAL STORE', 'BANK', 'STABLE'].map((name, i) => ({ def: westRow[i], name, front: 'e' as const })),
  ...['SHERIFF', 'GRAND HOTEL', 'BARBER', 'TELEGRAPH'].map((name, i) => ({ def: eastRow[i], name, front: 'w' as const })),
]

const DISTRICTS = buildDistricts()
/** Stockyard with a climbable hay loft, Boot Hill, covered railway platform: colliders here, decoration in detail.ts. */
export const LANDMARKS = landmarks()
/** Buildings of the outer districts (roofs/frames in detail.ts); `named` ones get a porch and sign. */
export const DISTRICT_BUILDINGS = DISTRICTS.buildings
export const DISTRICT_NAMED = DISTRICTS.named

/** Invisible colliders just outside the bounds, hidden inside the dust storm. Not rendered. */
export const TOWN_BARRIERS: Solid[] = (() => {
  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  const len = maxX - minX + 4
  const h = 40
  return [
    box([minX - 1, h / 2, 0], [2, h, len], 'none'),
    box([maxX + 1, h / 2, 0], [2, h, len], 'none'),
    box([0, h / 2, minZ - 1], [len, h, 2], 'none'),
    box([0, h / 2, maxZ + 1], [len, h, 2], 'none'),
    // the barn shell: its walls, roof and loft are drawn by the Blender model
    ...BARN_HIDDEN,
  ]
})()

const Y = 1.0
export const TOWN_SPAWNS: Array<{ pos: Vec3; yaw: number }> = [
  { pos: [0, Y, -32], yaw: Math.PI },
  { pos: [0, Y, 20], yaw: 0 },
  { pos: [0, Y, 52], yaw: 0 },
  { pos: [-21, Y, -40], yaw: Math.PI },
  { pos: [-21, Y, -5], yaw: 0 },
  { pos: [-21, Y, 32], yaw: 0 },
  { pos: [21, Y, -40], yaw: Math.PI },
  { pos: [21, Y, 0], yaw: 0 },
  { pos: [21, Y, 34], yaw: 0 },
  { pos: [-45, Y, 12], yaw: Math.PI / 2 },
  { pos: [-48, Y, -32], yaw: Math.PI / 2 },
  { pos: [30, Y, -48], yaw: -Math.PI / 2 },
  { pos: [32, Y, 30], yaw: -Math.PI / 2 },
  { pos: [-14, Y, 50], yaw: 0 },
  // outer districts: street intersections
  { pos: [-77, Y, -77], yaw: -Math.PI / 4 },
  { pos: [-77, Y, -11], yaw: Math.PI / 2 },
  { pos: [-77, Y, 33], yaw: Math.PI / 2 },
  { pos: [-33, Y, 77], yaw: 0 },
  { pos: [0, Y, -88], yaw: Math.PI },
  { pos: [0, Y, 88], yaw: 0 },
  { pos: [33, Y, -66], yaw: Math.PI },
  { pos: [55, Y, -33], yaw: -Math.PI / 2 },
  { pos: [55, Y, 33], yaw: -Math.PI / 2 },
  { pos: [33, Y, 77], yaw: 0 },
  { pos: [-33, Y, -77], yaw: Math.PI },
  { pos: [77, Y, -77], yaw: -Math.PI / 2 },
  { pos: [-77, Y, 55], yaw: Math.PI / 2 },
  { pos: [-55, Y, 77], yaw: 0 },
]

/** District props (barricades, fences, carts) never stand where a player spawns. */
const clearOfSpawns = (s: Solid) => !TOWN_SPAWNS.some(({ pos }) => overlaps(s, { pos: [pos[0], 0.95, pos[2]], size: [1.2, 1.8, 1.2] }))

const RAW_SOLIDS: Solid[] = [
  ...westRow.flatMap(buildBuilding),
  ...eastRow.flatMap(buildBuilding),
  // boardwalks along every shop front, balconies on the two-storey ones
  ...westRow.flatMap((d) => frontage(d, 'e')),
  ...eastRow.flatMap((d) => frontage(d, 'w')),
  ...DISTRICTS.named.flatMap((n) => frontage(n.def, n.front)),
  ...LANDMARKS.solids,
  ...BARN_BALES,
  ...vaultParts(westRow[2], 'e').solids, // the bank's walk-in vault (drawn by its Blender model)
  ...bankSolids(westRow[2], 'e'),
  ...windmillYard(),
  ...streetCover(),
  ...DISTRICTS.solids.filter(clearOfSpawns),
]

/** The Depot (compound.ts) replaces whatever props stood on its ground. */
const BASE_SOLIDS_BEFORE_LANES: Solid[] = [...RAW_SOLIDS.filter((s) => !insideDepot(s)), ...depotSolids()]

/** Cover along every lane (lanes.ts): skips anything that would touch a building, prop, spawn or crate. */
const LANE_COVER = laneCover(BASE_SOLIDS_BEFORE_LANES, [...TOWN_SPAWNS.map((p) => p.pos), ...CRATE_SPOTS])
const BASE_SOLIDS: Solid[] = [...BASE_SOLIDS_BEFORE_LANES, ...LANE_COVER]

export const CACTUS = '#4f6b3a'
const CACTUS_SIZE: Vec3 = [0.7, 3, 0.7]
const CACTUS_MAX = 36

/** Cacti on a seeded jittered grid, only where they block nothing: clear of every solid, the main street and spawn points. */
function cacti(): Solid[] {
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const out: Solid[] = []
  const clear = (x: number, z: number) =>
    Math.abs(x) > 9 &&
    !inLandmarkZone(x, z) &&
    BASE_SOLIDS.every((s) => Math.abs(x - s.pos[0]) > s.size[0] / 2 + 2.2 || Math.abs(z - s.pos[2]) > s.size[2] / 2 + 2.2) &&
    out.every((c) => Math.hypot(x - c.pos[0], z - c.pos[2]) > 12) &&
    [...TOWN_SPAWNS.map((p) => p.pos), ...CRATE_SPOTS].every((p) => Math.hypot(x - p[0], z - p[2]) > 4)
  for (let gx = -96; gx <= 96 && out.length < CACTUS_MAX; gx += 12) {
    for (let gz = -96; gz <= 96 && out.length < CACTUS_MAX; gz += 12) {
      const x = gx + (rand() - 0.5) * 8
      const z = gz + (rand() - 0.5) * 8
      if (rand() < 0.45 && clear(x, z)) out.push({ pos: [x, CACTUS_SIZE[1] / 2, z], size: [...CACTUS_SIZE], color: CACTUS })
    }
  }
  return out
}

export const TOWN_SOLIDS: Solid[] = [...BASE_SOLIDS]


// after TOWN_SPAWNS so cacti can keep clear of them
TOWN_SOLIDS.push(...cacti())
