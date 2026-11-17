import { describe, expect, it } from 'vitest'
import { createMatch, ranking, recordKill, tickMatch } from './match'

const players = [{ id: 'player', name: 'You' }, { id: 'bot-0', name: 'Jesse' }, { id: 'bot-1', name: 'Cole' }]

describe('match', () => {
  it('counts kills and deaths and adds a feed entry', () => {
    const m = recordKill(createMatch(players), 'bot-0', 'player', true, 1)
    expect(m.scores['bot-0'].kills).toBe(1)
    expect(m.scores.player.deaths).toBe(1)
    expect(m.feed[0]).toMatchObject({ killer: 'bot-0', victim: 'player', headshot: true })
  })
  it('does not change the original state', () => {
    const m0 = createMatch(players)
    recordKill(m0, 'bot-0', 'player', false, 1)
    expect(m0.scores['bot-0'].kills).toBe(0)
  })
  it('ends when someone reaches the kill limit', () => {
    let m = createMatch(players, 600, 2)
    m = recordKill(m, 'bot-1', 'player', false, 1)
    expect(m.over).toBe(false)
    m = recordKill(m, 'bot-1', 'bot-0', false, 2)
    expect(m.over).toBe(true)
    expect(m.winner).toBe('bot-1')
  })
  it('ends on time and picks the top scorer', () => {
    let m = recordKill(createMatch(players, 10), 'player', 'bot-0', false, 1)
    m = tickMatch(m, 11)
    expect(m.over).toBe(true)
    expect(m.timeLeft).toBe(0)
    expect(m.winner).toBe('player')
  })
  it('ignores kills after the match is over and unknown ids', () => {
    let m = tickMatch(createMatch(players, 1), 2)
    m = recordKill(m, 'player', 'bot-0', false, 3)
    expect(m.scores.player.kills).toBe(0)
    expect(recordKill(createMatch(players), 'ghost', 'player', false, 1).scores.player.deaths).toBe(1)
  })
  it('ranks by kills then fewer deaths', () => {
    let m = createMatch(players)
    m = recordKill(m, 'bot-0', 'bot-1', false, 1)
    m = recordKill(m, 'player', 'bot-1', false, 2)
    m = recordKill(m, 'bot-1', 'bot-0', false, 3)
    expect(ranking(m).map((r) => r.id)).toEqual(['player', 'bot-0', 'bot-1'])
  })
  it('keeps a full kill log with match-elapsed seconds', () => {
    let m = tickMatch(createMatch(players, 600), 30)
    m = recordKill(m, 'bot-0', 'player', false, 1)
    for (let i = 0; i < 10; i += 1) m = recordKill(m, 'player', 'bot-1', false, 2 + i)
    expect(m.log).toHaveLength(11)
    expect(m.log[0]).toEqual({ killer: 'bot-0', victim: 'player', t: 30 })
  })
})
