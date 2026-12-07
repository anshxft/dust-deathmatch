import { stairs, type Solid, type Vec3 } from './building'
import { HAY } from './barn'
import type { KitPiece } from './detail'
import type { LandmarkLean, LandmarkSign } from './landmarks'

/**
 * Silver Creek Stockyard (cell -22, 66): a post-and-rail corral with a gate arch on the town side, a roofed hay loft
 * you can climb to by its stair (the south end's high perch), wagons, troughs, barrels and bales for cover.
 * Fences, wagons, troughs, crates and bales are drawn by their Blender models; only the loft is plain timber.
 */

export const LOFT_Y = 3
const WOOD = '#a88a64'
const WOOD_DARK = '#7a6248'
const ARCH = '#5a4532'
const BARREL = '#6b4a2e'
const CRATE = '#8a6a44'

const box = (pos: Vec3, size: Vec3, color: string): Solid => ({ pos, size, color })

/** Corral runs, open at a gate in the north, south and east sides. */
function fences(): Solid[] {
  const run = (x: number, z: number, lx: number, lz: number) => box([x, 0.6, z], [lx, 1.2, lz], WOOD_DARK)
  return [
    run(-27, 58, 6, 0.2), run(-17.5, 58, 7, 0.2),
    run(-25, 74, 10, 0.2), run(-15.5, 74, 3, 0.2),
    run(-30, 66, 0.2, 16),
    run(-14, 61, 0.2, 6), run(-14, 71, 0.2, 6),
  ]
}

/** The loft: deck on four posts that carry on up to a little pitched roof, rails on three sides, stair from the south. */
function loft(): Solid[] {
  const [x, z] = [-27.5, 61]
  const posts = [-1.9, 1.9].flatMap((dx) => [-1.9, 1.9].map((dz) => box([x + dx, 2.6, z + dz], [0.22, 5.2, 0.22], ARCH)))
  const rail = (px: number, pz: number, lx: number, lz: number) => box([px, LOFT_Y + 0.5, pz], [lx, 1, lz], WOOD)
  return [
    box([x, LOFT_Y - 0.125, z], [4, 0.25, 4], WOOD),
    ...posts,
    rail(x, z - 1.95, 3.8, 0.1), rail(x - 1.95, z, 0.1, 3.8), rail(x + 1.95, z, 0.1, 3.8),
    ...stairs(x, 63 + 4.5, -1, LOFT_Y, 1.4, WOOD),
  ]
}

/** [x, y, z, along x] of every bale. */
const BALES: Array<[number, number, number, boolean]> = [
  [-29.2, 0, 70, false], [-29.2, 0.45, 70, false], [-29.2, 0, 71.1, false], [-29.2, 0.45, 71.1, false], [-28.6, 0, 70.5, false],
  [-18, 0, 66.5, true], [-17, 0, 66.5, true], [-17.5, 0.45, 66.5, true],
  [-28.6, LOFT_Y, 59.6, true], [-27.5, LOFT_Y, 59.6, true],
]

export function stockyard(): { solids: Solid[]; pieces: KitPiece[]; leans: LandmarkLean[]; signs: LandmarkSign[] } {
  const gate = (z: number) => box([-14, 1.7, z], [0.24, 3.4, 0.24], ARCH)
  const cover: Solid[] = [
    box([-18, 0.8, 61], [2, 1.6, 4], WOOD_DARK), // wagons
    box([-22, 0.8, 71], [4, 1.6, 2], WOOD_DARK),
    box([-22.5, 0.4, 59], [2.2, 0.8, 0.9], WOOD), // troughs
    box([-24.5, 0.4, 73], [2.2, 0.8, 0.9], WOOD),
    box([-15, 0.45, 59.2], [0.8, 0.9, 0.8], BARREL),
    box([-15.2, 0.45, 60.2], [0.8, 0.9, 0.8], BARREL),
    box([-15.5, 0.6, 72.6], [1.2, 1.2, 1.2], CRATE),
  ]
  const bales = BALES.map(([x, y, z, alongX]) => box([x, y + 0.225, z], alongX ? [1, 0.45, 0.5] : [0.5, 0.45, 1], HAY))
  const pitch = Math.atan2(0.5, 2.2)
  return {
    solids: [...fences(), gate(63.85), gate(68.15), box([-14, 3.45, 66], [0.24, 0.2, 4.8], ARCH), ...loft(), ...cover, ...bales],
    pieces: BALES.map(([x, y, z, alongX]): KitPiece => ({ kind: 'haybale', pos: [x, y, z], yaw: alongX ? 0 : Math.PI / 2, sx: 1, sy: 1 })),
    leans: [
      { pos: [-28.6, 5.45, 61], len: 4.6, depth: 2.35, pitch, side: 'w' },
      { pos: [-26.4, 5.45, 61], len: 4.6, depth: 2.35, pitch, side: 'e' },
    ],
    signs: [{ pos: [-13.85, 3.45, 66], yaw: Math.PI / 2, text: 'SILVER CREEK STOCKYARD', w: 4.6 }],
  }
}
