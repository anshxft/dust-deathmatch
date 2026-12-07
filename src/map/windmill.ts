import layout from './windmill.json'
import { HIDDEN, type Solid, type Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * The water-pumping windmill in the yard west of town (Blender: kit_landmarks.py, from windmill.json). Its tower is
 * one kit piece; the wheel turns (TownDetail's WindWheel) about the hub. The ladder up it is in ladder.ts.
 */

const [X, Z] = layout.pos
/** The wheel faces east, toward town: the kit's +z (out) turns to world +x. */
export const WINDMILL_YAW = Math.PI / 2
const { height: H, base: BASE, top: TOP } = layout

/** World position of the wheel's hub (kit [x, y, z] turned by WINDMILL_YAW). */
export const WINDMILL_HUB: Vec3 = [X + layout.hub[2], layout.hub[1], Z - layout.hub[0]]

const half = (y: number) => BASE / 2 + ((TOP / 2 - BASE / 2) * y) / H

/** The tower is solid to walk against (stepped boxes following the taper), with the deck on top and the mast on it. */
export const WINDMILL_SOLIDS: Solid[] = [
  ...[0, 1, 2].map((k): Solid => {
    const y = ((k + 0.5) * H) / 3
    return { pos: [X, y, Z], size: [2 * half(y) + 0.2, H / 3, 2 * half(y) + 0.2], color: HIDDEN }
  }),
  { pos: [X, H + 0.04, Z], size: [1.7, 0.08, 1.7], color: HIDDEN }, // deck
  { pos: [X, H + 0.5, Z], size: [0.16, 0.84, 0.16], color: HIDDEN }, // mast
]

export const WINDMILL_PIECES: KitPiece[] = [{ kind: 'windmill', pos: [X, 0, Z], yaw: WINDMILL_YAW, sx: 1, sy: 1 }]
