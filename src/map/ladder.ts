import layout from './windmill.json'
import type { Vec3 } from './building'

/**
 * The windmill's ladder (west face of the tower, leaning in as it rises): where the player stands on it, where it can
 * be got on and off, and which rung each hand holds. Pure, so the player and the first-person arms agree.
 */

const [X, Z] = layout.pos
const { height: H, base: BASE, top: TOP } = layout
export const DECK_Y = H + 0.08
/** Feet height at which the climber swings over the edge onto the deck. */
export const LADDER_TOP = DECK_Y - 0.55
export const CLIMB_SPEED = 2.2
/** Facing the ladder (east). */
export const LADDER_YAW = -Math.PI / 2
const RUNG = 0.35
/** How far the climber's middle hangs back from the rungs. */
const BACK = 0.42

const half = (y: number) => BASE / 2 + ((TOP / 2 - BASE / 2) * Math.min(y, H)) / H
export const rungX = (y: number) => X - half(y) - 0.08
/** The hands work about this far above the feet. */
const GRIP_H = 1.72
/** Feet position while on the ladder at height y: set back from the rung the hands are on (the ladder leans in). */
export const onLadder = (y: number): Vec3 => [rungX(y + GRIP_H) - BACK, y, Z]
export const DECK_SPOT: Vec3 = [X - 0.5, DECK_Y, Z]

/** Walking into the foot of the ladder, or back over the deck edge where it comes up: the height to take hold at. */
export function ladderGrab(feet: { x: number; y: number; z: number }, wishX: number): number | null {
  if (Math.abs(feet.z - Z) > 0.5) return null
  if (feet.y < 0.6 && wishX > 0.5 && feet.x > rungX(0) - 0.95 && feet.x < rungX(0) + 0.15) return 0.05
  if (Math.abs(feet.y - DECK_Y) < 0.35 && wishX < -0.5 && feet.x < X - 0.55 && feet.x > X - 1.1) return LADDER_TOP - 0.05
  return null
}

const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * Where a hand is with the feet at height y: holding its rung, then reaching up past the other hand to the next.
 * side: 1 right, -1 left. The two take turns.
 */
export function handOnLadder(y: number, side: 1 | -1): Vec3 {
  const u = y / (2 * RUNG) + (side === 1 ? 0 : 0.5)
  const swing = ease(Math.max(0, u - Math.floor(u) - 0.5) * 2)
  const hand = (Math.floor(u) + swing - (side === 1 ? 0 : 0.5)) * 2 * RUNG + GRIP_H
  return [rungX(hand) - 0.03 - Math.sin(Math.PI * swing) * 0.09, hand, Z + side * 0.17]
}
