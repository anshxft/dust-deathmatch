const ease = (t: number) => t * t * (3 - 2 * t)
const span = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)))
const bump = (p: number, a: number, b: number) => {
  const t = span(p, a, b)
  return t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0
}

export type ReloadPose = {
  /** gun rolled and canted toward the player, 0..1 */
  tilt: number
  /** support hand dropped to strip the magazine, 0..1 */
  handOut: number
  magInHand: boolean
  /** seating slap, 0..1 */
  slap: number
  /** support hand at the bolt / slide and how far it is pulled back, 0..1 */
  bolt: number
}

/** Moments (progress 0..1) at which the reload sounds play. */
export const RELOAD_CUES = { magOut: 0.18, magIn: 0.62, bolt: 0.8 } as const

/**
 * Reload choreography by progress p (0..1), shooter-style: cant the gun, strip the magazine, bring a fresh one,
 * seat it with a slap, rack the bolt, then level the gun again.
 */
export function reloadPose(p: number): ReloadPose {
  if (p <= 0 || p >= 1) return { tilt: 0, handOut: 0, magInHand: false, slap: 0, bolt: 0 }
  const tilt = ease(span(p, 0, 0.12)) * (1 - ease(span(p, 0.88, 1)))
  const down = ease(span(p, 0.12, 0.3))
  const up = ease(span(p, 0.42, 0.6))
  return {
    tilt,
    handOut: down * (1 - up),
    magInHand: p > 0.3 && p < 0.62,
    slap: bump(p, 0.6, 0.68),
    bolt: bump(p, 0.72, 0.9),
  }
}
