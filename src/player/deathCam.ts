/**
 * After a death the camera turns to face whoever got you (a killcam without replaying the fight).
 * Angles match the player camera: Euler 'YXZ', looking along (-sin yaw, -cos yaw) on the ground, positive pitch looks up.
 */
export const DEATH_TURN_RATE = 3.5
/** how far the fallen view may tilt sideways */
export const DEATH_ROLL_MAX = 0.28

type P = { x: number; y: number; z: number }

/** Yaw and pitch that point a camera at `from` towards `to`. */
export function lookAt(from: P, to: P): { yaw: number; pitch: number } {
  const dx = to.x - from.x
  const dz = to.z - from.z
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(to.y - from.y, Math.hypot(dx, dz)) }
}

/** Moves angle `a` towards `b` the short way round by fraction `k` (0..1). */
export function easeAngle(a: number, b: number, k: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a))
  return a + d * Math.min(1, Math.max(0, k))
}
