const ease = (t: number) => t * t * (3 - 2 * t)
const span = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)))

/**
 * Reload choreography by progress p (0..1): support hand drops to strip the magazine, comes back with a
 * fresh one (visible in hand), seats it with a slap, then the gun rolls back upright.
 */
export function reloadPose(p: number): { handOut: number; magInHand: boolean; slap: number } {
  if (p <= 0 || p >= 1) return { handOut: 0, magInHand: false, slap: 0 }
  const down = ease(span(p, 0.12, 0.35))
  const up = ease(span(p, 0.45, 0.7))
  const slapT = span(p, 0.7, 0.8)
  return { handOut: down * (1 - up), magInHand: p > 0.35 && p < 0.72, slap: slapT > 0 && slapT < 1 ? Math.sin(slapT * Math.PI) : 0 }
}
