import type { KillLog } from '../game/match'
import type { GunId } from '../weapons/loadout'

export type Tier = 1 | 2 | 3 | 4

/** Mirror of DustLoot.tierOf — used only for the offline fallback and for labels. */
export function tierOf(roll: number): Tier {
  if (roll < 64) return 1
  if (roll < 96) return 2
  if (roll < 120) return 3
  return 4
}

export const ROLL_RANGE = 128

export type LootEffect = {
  label: string
  detail: string
  color: string
  heal: number
  hpCap: number
  damageMult: number
  buffSec: number
  refill: boolean
  /** the crate hands over one of these */
  guns?: readonly GunId[]
}

export const LOOT: Record<Tier, LootEffect> = {
  1: { label: 'Common', detail: 'SMG or Tommy gun + ammo refilled', color: '#e8e2d4', heal: 0, hpCap: 150, damageMult: 1, buffSec: 0, refill: true, guns: ['smg', 'tommy'] },
  2: { label: 'Armor', detail: '+50 armor HP + shotgun or Winchester', color: '#6fb3ff', heal: 50, hpCap: 200, damageMult: 1, buffSec: 0, refill: true, guns: ['shotgun', 'lever'] },
  3: { label: 'Rare', detail: '1.3x damage for 60 s + M4, Mauser or heavy pistol', color: '#c07bff', heal: 0, hpCap: 150, damageMult: 1.3, buffSec: 60, refill: true, guns: ['m4', 'mauser', 'heavy'] },
  4: { label: 'Legendary', detail: '1.6x damage for 45 s + full armor + machine gun or coach gun', color: '#ffc94a', heal: 200, hpCap: 200, damageMult: 1.6, buffSec: 45, refill: true, guns: ['lmg', 'double'] },
}

export const BOUNTY_ROUNDS = 3

export function bountyRound(elapsed: number, duration: number, rounds = BOUNTY_ROUNDS): number {
  return Math.min(rounds - 1, Math.max(0, Math.floor((elapsed / duration) * rounds)))
}

export type BountyRoundResult = { round: number; bountyId: string; hunters: Record<string, number> }

/** Who was each round's bounty, and who killed them during that round. */
export function bountySummary(log: KillLog[], bountyPlayers: number[], playerIds: string[], duration: number): BountyRoundResult[] {
  const rounds = bountyPlayers.length
  return bountyPlayers.map((index, round) => {
    const bountyId = playerIds[index] ?? playerIds[0]
    const hunters: Record<string, number> = {}
    for (const k of log) {
      if (k.victim !== bountyId || bountyRound(k.t, duration, rounds) !== round) continue
      hunters[k.killer] = (hunters[k.killer] ?? 0) + 1
    }
    return { round, bountyId, hunters }
  })
}
