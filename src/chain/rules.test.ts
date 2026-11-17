import { describe, expect, it } from 'vitest'
import { bountyRound, bountySummary, LOOT, tierOf } from './rules'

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

describe('LOOT', () => {
  it('has an effect for every tier', () => {
    expect([1, 2, 3, 4].every((t) => LOOT[t as 1 | 2 | 3 | 4].label.length > 0)).toBe(true)
  })
})
