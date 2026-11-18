import { GRENADE_KINDS } from './loadout'

export const GRENADES_PER_LIFE = 1
export const NADE_NAMES = ['Smoke', 'Flash', 'HE', 'Molotov'] as const

/** What the player is holding, shared by Weapon (switching) and Grenades (throwing). Mutated each frame like a ref. */
export const arsenal = {
  slot: 0,
  nade: 0,
  counts: GRENADE_KINDS.map(() => GRENADES_PER_LIFE),
}

export function refillGrenades(): void {
  arsenal.counts = GRENADE_KINDS.map(() => GRENADES_PER_LIFE)
}
