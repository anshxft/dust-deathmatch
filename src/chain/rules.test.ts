import { describe, expect, it } from 'vitest'
import { bountyKillMap, bountyRound, bountySummary, LOOT, tierOf } from './rules'

describe('tierOf (mirror of DustLoot.tierOf)', () => {
  it('matches the contract boundaries', () => {
    expect([0, 63, 64, 95, 96, 119, 120, 127].map(tierOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4])
  })
})

describe('bountyRound', () => {
  it('splits the match evenly into rounds', () => {
    expect(bountyRound(0, 600, 3)).toBe(0)
    expect(bountyRound(199.9, 600, 3)).toBe(0)
    expect(bountyRound(200, 600, 3)).toBe(1)
    expect(bountyRound(599, 600, 3)).toBe(2)
    expect(bountyRound(700, 600, 3)).toBe(2)
  })
})

describe('bountySummary', () => {
  it('credits kills on the bounty only inside its own round', () => {
    const ids = ['player', 'bot-0', 'bot-1']
    const log = [
      { killer: 'player', victim: 'bot-0', t: 10 },
      { killer: 'bot-1', victim: 'bot-0', t: 50 },
      { killer: 'player', victim: 'bot-0', t: 310 },
      { killer: 'player', victim: 'bot-1', t: 320 },
    ]
    const rounds = bountySummary(log, [1, 2], ids, 600)
    expect(rounds[0]).toMatchObject({ bountyId: 'bot-0', hunters: { player: 1, 'bot-1': 1 } })
    expect(rounds[1]).toMatchObject({ bountyId: 'bot-1', hunters: { player: 1 } })
  })
})

describe('bountyKillMap', () => {
  const ids = ['player', 'bot-0', 'bot-1']
  const cell = (round: number, index: number, n: number) => BigInt(n) << BigInt((round * 16 + index) * 4)
  const kill = (killer: string, victim: string, t: number) => ({ killer, victim, t, headshot: false })

  it('counts only the player\'s own kills, per round and per victim', () => {
    const log = [kill('player', 'bot-0', 10), kill('player', 'bot-0', 20), kill('bot-1', 'bot-0', 30), kill('player', 'player', 40), kill('player', 'bot-1', 450)]
    expect(bountyKillMap(log, ids, 600, 50)).toBe(cell(0, 1, 2) + cell(2, 2, 1))
  })

  it('never holds more kills than the match reports, nor more than 15 in a cell', () => {
    const log = Array.from({ length: 20 }, (_, i) => kill('player', 'bot-0', i))
    expect(bountyKillMap(log, ids, 600, 3)).toBe(cell(0, 1, 3))
    expect(bountyKillMap(log, ids, 600, 50)).toBe(cell(0, 1, 15))
  })
})

describe('LOOT', () => {
  it('has an effect for every tier', () => {
    expect([1, 2, 3, 4].every((t) => LOOT[t as 1 | 2 | 3 | 4].label.length > 0)).toBe(true)
  })
})
