import type { Vec3 } from '../map/building'
import { TOWN_SOLIDS, TOWN_SPAWNS } from '../map/town'
import { MAX_HP, ARMOR_CAP } from './health'
import { CRATE_SPOTS } from './crateSpots'

export type PickupKind = 'medkit' | 'bandage' | 'inhaler' | 'armor' | 'helmet'

export const PICKUP_INFO: Record<PickupKind, { label: string; color: string }> = {
  medkit: { label: 'Medkit +75', color: '#e8e2d4' },
  bandage: { label: 'Bandage +20', color: '#d9c8a5' },
  inhaler: { label: 'Inhaler +40 & speed', color: '#5fa8e8' },
  armor: { label: 'Armor vest +50', color: '#4f6a3a' },
  helmet: { label: 'Helmet (less headshot damage)', color: '#6b6b5a' },
}

export const PICKUP_RESPAWN_SEC = 30
export const PICKUP_REACH = 1.3
export const INHALER_BOOST_SEC = 8

export type PickupEffect = { heal: number; cap: number; helmet?: boolean; boost?: number }

/** What a pickup does for a player at `hp` (with/without helmet), or null when it would be wasted (so it stays on the floor). */
export function pickupEffect(kind: PickupKind, hp: number, helmet: boolean): PickupEffect | null {
  switch (kind) {
    case 'medkit':
      return hp < MAX_HP ? { heal: 75, cap: MAX_HP } : null
    case 'bandage':
      return hp < MAX_HP ? { heal: 20, cap: MAX_HP } : null
    case 'inhaler':
      return { heal: hp < MAX_HP ? 40 : 0, cap: MAX_HP, boost: INHALER_BOOST_SEC }
    case 'armor':
      return hp < ARMOR_CAP ? { heal: 50, cap: ARMOR_CAP } : null
    case 'helmet':
      return helmet ? null : { heal: 0, cap: MAX_HP, helmet: true }
  }
}

const ORDER: PickupKind[] = ['medkit', 'bandage', 'armor', 'inhaler', 'bandage', 'helmet']
const MAX_SPOTS = 30

/** Seeded spots on open ground, clear of solids, spawns, crates and each other. */
function spots(): Array<{ pos: Vec3; kind: PickupKind }> {
  let seed = 11
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const out: Array<{ pos: Vec3; kind: PickupKind }> = []
  const keepOut = [...TOWN_SPAWNS.map((s) => s.pos), ...CRATE_SPOTS]
  for (let gx = -92; gx <= 92 && out.length < MAX_SPOTS; gx += 14) {
    for (let gz = -92; gz <= 92 && out.length < MAX_SPOTS; gz += 14) {
      const x = gx + (rand() - 0.5) * 9
      const z = gz + (rand() - 0.5) * 9
      if (rand() < 0.5) continue
      const clear =
        TOWN_SOLIDS.every((s) => Math.abs(x - s.pos[0]) > s.size[0] / 2 + 1 || Math.abs(z - s.pos[2]) > s.size[2] / 2 + 1) &&
        keepOut.every((p) => Math.hypot(x - p[0], z - p[2]) > 3) &&
        out.every((p) => Math.hypot(x - p.pos[0], z - p.pos[2]) > 10)
      if (clear) out.push({ pos: [x, 0, z], kind: ORDER[out.length % ORDER.length] })
    }
  }
  return out
}

export const PICKUP_SPOTS = spots()
