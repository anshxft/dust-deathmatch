/**
 * Aim friction: turning slows a little while the crosshair is on or right next to a visible enemy, so a shaky
 * thumb settles on a target instead of sliding past it. It never moves the view on its own - it only scales the
 * player's own look input - and it fades in smoothly, so it feels like steady hands rather than a pull.
 */

/** Largest slowdown when the crosshair is dead on a body: phones get more help than a mouse. */
export const STRENGTH = { touch: 0.35, mouse: 0.15 }
/** Beyond this the assist is off (long sniper shots stay pure skill). */
export const MAX_RANGE = 60
/** Half-width of a body (m): full slowdown inside it. */
const BODY_R = 0.45
/** Edge of the slowdown zone (m from the body's centre line): fades to nothing out here. */
const ZONE_R = 1.6
/** Angular floors so far targets still get a usable zone (radians). */
const MIN_INNER = 0.012
const MIN_OUTER = 0.035

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Look-speed multiplier for one target `dist` metres away that sits `angle` radians off the crosshair.
 * 1 = untouched; 1 - strength = dead on.
 */
export function frictionFor(angle: number, dist: number, strength: number): number {
  if (dist <= 0 || dist > MAX_RANGE) return 1
  const inner = Math.max(Math.atan(BODY_R / dist), MIN_INNER)
  const outer = Math.max(Math.atan(ZONE_R / dist), MIN_OUTER)
  return 1 - strength * (1 - smoothstep(inner, outer, angle))
}

type V = { x: number; y: number; z: number }

/**
 * Strongest slowdown over all enemies, checking line of sight only for the best one (one ray per frame).
 * `forward` must be unit length. `visible(to, dist)` says whether nothing solid stands in between.
 */
export function aimSlowdown(eye: V, forward: V, targets: V[], strength: number, visible: (to: V, dist: number) => boolean): number {
  let best = 1
  let bestTarget: V | null = null
  let bestDist = 0
  for (const t of targets) {
    const dx = t.x - eye.x
    const dy = t.y - eye.y
    const dz = t.z - eye.z
    const dist = Math.hypot(dx, dy, dz)
    if (dist < 0.5 || dist > MAX_RANGE) continue
    const cos = (dx * forward.x + dy * forward.y + dz * forward.z) / dist
    if (cos < 0.9) continue // more than ~25 degrees off: nowhere near the crosshair
    const f = frictionFor(Math.acos(Math.min(1, cos)), dist, strength)
    if (f < best) {
      best = f
      bestTarget = t
      bestDist = dist
    }
  }
  if (!bestTarget || !visible(bestTarget, bestDist)) return 1
  return best
}
