import type { Solid, Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * Main-street dressing (decoration only, no colliders): oil lamp posts down both sides, water troughs by
 * some of them (both Blender models, see scripts/blender/building_kit.py), and two worn wheel ruts along the road.
 */

/** Mapped to the gravel texture in materials.ts. */
export const RUT = '#6e5c48'

const LAMP_X = 4.6
const LAMP_EVERY = 16
const LAMP_H = 3.4

export function streetProps(): { boxes: Solid[]; lamps: Vec3[]; pieces: KitPiece[] } {
  const boxes: Solid[] = []
  const lamps: Vec3[] = []
  const pieces: KitPiece[] = []
  for (let z = -40; z <= 40; z += LAMP_EVERY) {
    for (const side of [-1, 1]) {
      // stagger the two sides so the street is lit in a zigzag
      const lz = z + side * 4
      const x = side * LAMP_X
      // the post's arm (model +x) reaches over the road
      pieces.push({ kind: 'lamppost', pos: [x, 0, lz], yaw: side > 0 ? Math.PI : 0, sx: 1, sy: 1 })
      lamps.push([x - side * 0.55, LAMP_H - 0.65, lz])
      // trough model is 1 m cubed, long along x: turned to run along the street, 2 m long, 0.7 high, 0.6 wide
      // every other lamp gets a trough, alternating sides (row index, so it holds for negative z too)
      if ((Math.round((z + 40) / LAMP_EVERY) + (side > 0 ? 1 : 0)) % 2 === 0) pieces.push({ kind: 'trough', pos: [x, 0, lz + 1.6], yaw: Math.PI / 2, sx: 2, sy: 0.7, sz: 0.6 })
    }
  }
  for (const x of [-1.3, 1.3]) boxes.push({ pos: [x, 0.006, 0], size: [0.55, 0.012, 190], color: RUT })
  return { boxes, lamps, pieces }
}
