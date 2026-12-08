import { church, CHURCH } from './church'
import { graveyard } from './graveyard'
import { stockyard } from './stockyard'
import type { BuildingDef, Solid, Vec3 } from './building'

/**
 * Landmarks that give the map its shape: the stockyard with its hay loft at the south end, Boot Hill, and a covered
 * railway platform ("Dust Junction") on the east edge. `solids` are colliders; the rest is decoration.
 */

export type LandmarkRoof = { pos: Vec3; w: number; d: number; rise: number; alongX: boolean }
export type LandmarkLean = { pos: Vec3; len: number; depth: number; pitch: number; side: 'n' | 's' | 'e' | 'w' }
export type LandmarkSign = { pos: Vec3; yaw: number; text: string; w?: number }

const TRIM = '#5a4532'
const RAIL = '#7a6248'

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
  const yard = stockyard()
  const station = stationDecor()
  const boot = graveyard()
  const chapel = church()
  return {
    solids: [...yard.solids, ...boot.solids, ...chapel.solids],
    boxes: [...station.boxes, ...chapel.boxes],
    roofs: chapel.roofs,
    leans: [...yard.leans, ...station.leans],
    signs: [...yard.signs, ...station.signs, ...boot.signs, ...chapel.signs],
    pieces: [...yard.pieces, ...boot.pieces],
    /** landmark buildings that get the usual frames, trim, glazing, doors and a plank floor */
    buildings: [CHURCH] as BuildingDef[],
  }
}
