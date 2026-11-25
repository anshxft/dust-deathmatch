import type { Solid, Vec3 } from './building'

/**
 * Main-street dressing (decoration only, no colliders): oil lamp posts down both sides, water troughs by
 * some of them, and two worn wheel ruts along the road.
 */

const POST = '#5a4532'
const TROUGH = '#7a6248'
/** Mapped to the gravel texture in materials.ts. */
export const RUT = '#6e5c48'

const LAMP_X = 4.6
const LAMP_EVERY = 16
const LAMP_H = 3.4

export function streetProps(): { boxes: Solid[]; lamps: Vec3[] } {
  const boxes: Solid[] = []
  const lamps: Vec3[] = []
  for (let z = -40; z <= 40; z += LAMP_EVERY) {
    for (const side of [-1, 1]) {
      // stagger the two sides so the street is lit in a zigzag
      const lz = z + side * 4
      const x = side * LAMP_X
      boxes.push({ pos: [x, LAMP_H / 2, lz], size: [0.14, LAMP_H, 0.14], color: POST })
      boxes.push({ pos: [x - side * 0.3, LAMP_H - 0.05, lz], size: [0.6, 0.08, 0.08], color: POST })
      lamps.push([x - side * 0.55, LAMP_H - 0.35, lz])
      if ((z / LAMP_EVERY + side) % 2 === 0) boxes.push({ pos: [x, 0.35, lz + 1.6], size: [0.6, 0.7, 2], color: TROUGH })
    }
  }
  for (const x of [-1.3, 1.3]) boxes.push({ pos: [x, 0.006, 0], size: [0.55, 0.012, 190], color: RUT })
  return { boxes, lamps }
}
