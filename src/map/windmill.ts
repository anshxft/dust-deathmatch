import layout from './windmill.json'
import { HIDDEN, type Solid, type Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * The water-pumping windmill in the yard west of town (Blender: kit_landmarks.py, from windmill.json). Its tower is
 * one kit piece; the wheel turns (TownDetail's WindWheel) about the hub. Colliders are the four slanting legs,
 * as stacked posts that follow the taper, and the pump.
 */

const [X, Z] = layout.pos
/** The wheel faces east, toward town: the kit's +z (out) turns to world +x. */
export const WINDMILL_YAW = Math.PI / 2
const { height: H, base: BASE, top: TOP } = layout

/** World position of the wheel's hub (kit [x, y, z] turned by WINDMILL_YAW). */
export const WINDMILL_HUB: Vec3 = [X + layout.hub[2], layout.hub[1], Z - layout.hub[0]]

const half = (y: number) => BASE / 2 + ((TOP / 2 - BASE / 2) * y) / H

export const WINDMILL_SOLIDS: Solid[] = [
  ...[-1, 1].flatMap((sx) =>
    [-1, 1].flatMap((sz) =>
      [0, 1, 2].map((k): Solid => {
        const y = ((k + 0.5) * H) / 3
        return { pos: [X + sx * half(y), y, Z + sz * half(y)], size: [0.25, H / 3, 0.25], color: HIDDEN }
      }),
    ),
  ),
  { pos: [X, 0.475, Z], size: [0.3, 0.95, 0.3], color: HIDDEN }, // pump
]

export const WINDMILL_PIECES: KitPiece[] = [{ kind: 'windmill', pos: [X, 0, Z], yaw: WINDMILL_YAW, sx: 1, sy: 1 }]
