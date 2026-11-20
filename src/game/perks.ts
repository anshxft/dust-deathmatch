import { ARMOR_CAP, MAX_HP } from './health'

/** What a vault-crate perk (tier 1-4) does at the start of a match: extra armor HP, a helmet, a damage buff. */
export type PerkEffect = { armor: number; helmet: boolean; damage: { mult: number; sec: number } | null }

export function perkEffect(tier: number): PerkEffect | null {
  switch (tier) {
    case 1:
      return { armor: 25, helmet: false, damage: null }
    case 2:
      return { armor: 0, helmet: true, damage: null }
    case 3:
      return { armor: 50, helmet: true, damage: null }
    case 4:
      return { armor: 75, helmet: true, damage: { mult: 1.25, sec: 60 } }
    default:
      return null
  }
}

/** Starting health after a perk's armor, never above the armor cap. */
export function startingHp(tier: number | null): number {
  const fx = tier ? perkEffect(tier) : null
  return Math.min(ARMOR_CAP, MAX_HP + (fx?.armor ?? 0))
}
