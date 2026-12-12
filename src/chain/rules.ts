import type { KillLog } from '../game/match'
import type { ScopeKind } from '../game/scopes'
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
  /** the crate spills one of these... */
  guns?: readonly GunId[]
  /** ...and this sight */
  scope: ScopeKind
}

export const LOOT: Record<Tier, LootEffect> = {
  1: { label: 'Common', detail: 'SMG or Tommy gun, red dot sight, ammo', color: '#e8e2d4', heal: 0, hpCap: 150, damageMult: 1, buffSec: 0, refill: true, guns: ['smg', 'tommy'], scope: 'red' },
  2: { label: 'Armor', detail: 'shotgun or Winchester, 2x sight, +50 armor vest, ammo', color: '#6fb3ff', heal: 50, hpCap: 200, damageMult: 1, buffSec: 0, refill: true, guns: ['shotgun', 'lever'], scope: '2x' },
  3: { label: 'Rare', detail: 'M4, Mauser or heavy pistol, 4x sight, 1.3x damage tonic (60 s), ammo', color: '#c07bff', heal: 0, hpCap: 150, damageMult: 1.3, buffSec: 60, refill: true, guns: ['m4', 'mauser', 'heavy'], scope: '4x' },
  4: { label: 'Legendary', detail: 'machine gun or coach gun, 4x sight, full armor, 1.6x damage tonic (45 s), ammo', color: '#e8b04a', heal: 200, hpCap: 200, damageMult: 1.6, buffSec: 45, refill: true, guns: ['lmg', 'double'], scope: '4x' },
}

export const BOUNTY_ROUNDS = 3
/** The human player's id in the match log. */
const PLAYER_ID = 'player'

export function bountyRound(elapsed: number, duration: number, rounds = BOUNTY_ROUNDS): number {
  return Math.min(rounds - 1, Math.max(0, Math.floor((elapsed / duration) * rounds)))
}

/**
 * The player's kills per (round, victim), 4 bits each, as DustArena.settleMatch takes them: it is signed before
 * the targets are opened. Holds at most `maxKills` in all, which the contract requires.
 */
export function bountyKillMap(log: KillLog[], playerIds: string[], duration: number, maxKills: number): bigint {
  const cells = new Map<number, number>()
  let total = 0
  for (const k of log) {
    const index = playerIds.indexOf(k.victim)
    if (total >= maxKills || k.killer !== PLAYER_ID || k.victim === PLAYER_ID || index < 0 || index > 15) continue
    const cell = bountyRound(k.t, duration) * 16 + index
    const count = cells.get(cell) ?? 0
    if (count >= 15) continue
    cells.set(cell, count + 1)
    total += 1
  }
  return [...cells].reduce((map, [cell, n]) => map + (BigInt(n) << BigInt(cell * 4)), 0n)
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
