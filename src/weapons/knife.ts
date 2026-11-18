export type KnifeAttack = 'slash' | 'stab'

export const KNIFE_RANGE_M = 1.8
export const KNIFE = {
  slash: { damage: 40, backstab: 90, interval: 0.45 },
  stab: { damage: 65, backstab: 180, interval: 1.0 },
} as const

/** True when the attacker stands behind the target (target facing away from them). Vectors are [x, z]. */
export function isBackstab(targetFacing: [number, number], targetPos: [number, number], attackerPos: [number, number]): boolean {
  const dx = attackerPos[0] - targetPos[0]
  const dz = attackerPos[1] - targetPos[1]
  const len = Math.hypot(dx, dz) * Math.hypot(targetFacing[0], targetFacing[1])
  if (len < 1e-6) return false
  return (dx * targetFacing[0] + dz * targetFacing[1]) / len < -0.3
}

export function knifeDamage(kind: KnifeAttack, backstab: boolean): number {
  return backstab ? KNIFE[kind].backstab : KNIFE[kind].damage
}
