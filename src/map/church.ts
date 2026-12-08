import { buildBuilding, type BuildingDef, type Solid, type Vec3 } from './building'
import type { LandmarkRoof, LandmarkSign } from './landmarks'

/**
 * The white church at the head of main street: two floors (a choir loft up the stairs), pews and an altar inside, and
 * a steeple with an open belfry, bell and cross that can be seen from all over town.
 */

const X = 0
const Z = -53
const W = 10
const D = 14
const WHITE = '#e6ddcc'
const TRIM = '#5a4532'
const PEW = '#8a6a44'
const CLOTH = '#d8d0c0'
const BRASS = '#b48a3c'

export const CHURCH: BuildingDef = {
  x: X, z: Z, w: W, d: D, floors: 2, color: WHITE,
  doors: [{ side: 's', at: 0 }, { side: 'n', at: 2 }],
  windows: [
    ...[-4, 0, 4].flatMap((at) => ([0, 1] as const).flatMap((floor) => [{ side: 'e' as const, at, floor }, { side: 'w' as const, at, floor }])),
    { side: 's', at: -3, floor: 0 }, { side: 's', at: 3, floor: 0 }, { side: 's', at: 0, floor: 1 },
  ],
}

export function church(): { solids: Solid[]; boxes: Solid[]; roofs: LandmarkRoof[]; signs: LandmarkSign[] } {
  const roofY = 2 * 3.2 + 0.3
  const rise = W * 0.32
  const boxes: Solid[] = []
  const box = (pos: Vec3, size: Vec3, color: string) => boxes.push({ pos, size, color })
  // pews either side of the aisle (the west side starts past the stairs), altar and cross at the north end
  for (let k = 0; k < 4; k += 1) {
    const z = Z + 3.2 - k * 1.7
    for (const x of [X + 2.6, X - 1.9]) {
      box([x, 0.45, z], [2, 0.08, 0.45], PEW)
      box([x, 0.8, z + 0.24], [2, 0.55, 0.06], PEW)
      for (const e of [-0.95, 0.95]) box([x + e, 0.22, z], [0.08, 0.44, 0.45], TRIM)
    }
  }
  box([X - 1.4, 0.5, Z - D / 2 + 1.1], [2, 1, 0.8], PEW)
  box([X - 1.4, 1.02, Z - D / 2 + 1.1], [2.2, 0.05, 0.9], CLOTH)
  box([X - 1.4, 2.2, Z - D / 2 + 0.22], [0.16, 1.4, 0.08], BRASS)
  box([X - 1.4, 2.45, Z - D / 2 + 0.22], [0.8, 0.16, 0.08], BRASS)
  // the steeple rises through the roof over the front door
  const tz = Z + D / 2 - 2
  const base = roofY + rise + 1.4
  box([X, (roofY + base) / 2, tz], [3, base - roofY, 3], WHITE)
  box([X, base + 0.1, tz], [3.4, 0.2, 3.4], TRIM)
  for (const dx of [-1.25, 1.25]) for (const dz of [-1.25, 1.25]) box([X + dx, base + 1.3, tz + dz], [0.3, 2.2, 0.3], WHITE)
  box([X, base + 1.95, tz], [2.5, 0.14, 0.14], TRIM) // bell beam
  box([X, base + 1.4, tz], [0.8, 0.8, 0.8], BRASS)
  box([X, base + 1, tz], [1.05, 0.18, 1.05], BRASS)
  box([X, base + 2.5, tz], [3.4, 0.2, 3.4], TRIM)
  for (let k = 0; k < 8; k += 1) box([X, base + 2.8 + k * 0.4, tz], [2.9 - k * 0.34, 0.4, 2.9 - k * 0.34], TRIM) // spire
  const tip = base + 2.8 + 8 * 0.4
  box([X, tip + 0.5, tz], [0.14, 1.4, 0.14], BRASS)
  box([X, tip + 0.75, tz], [0.7, 0.14, 0.14], BRASS)
  // a step along the front and two lamp-black door posts
  const steps: Solid[] = [{ pos: [X, 0.1, Z + D / 2 + 0.6], size: [4, 0.2, 1.2], color: PEW }]
  for (const dx of [-1.1, 1.1]) box([X + dx, 1.4, Z + D / 2 + 0.25], [0.2, 2.8, 0.2], TRIM)
  box([X, 2.85, Z + D / 2 + 0.3], [2.8, 0.2, 0.5], TRIM)
  return {
    solids: [...buildBuilding(CHURCH), ...steps],
    boxes,
    roofs: [{ pos: [X, roofY + 0.02, Z], w: W + 0.6, d: D + 0.6, rise, alongX: false }],
    signs: [{ pos: [X, 3.3, Z + D / 2 + 0.2], yaw: 0, text: 'SILVER CREEK CHAPEL', w: 5 }],
  }
}
