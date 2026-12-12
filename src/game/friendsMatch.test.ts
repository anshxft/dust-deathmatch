import { describe, expect, it } from 'vitest'
import { createMatch, finishMatch, recordKill, withoutIdlePlayer, withPlayer } from './match'

const solo = () => createMatch([{ id: 'player', name: 'You' }], 600, 15)

describe('a friends match', () => {
  it('adds a friend once, with an empty score', () => {
    const m = withPlayer(solo(), { id: 'net-2', name: 'Bo' })
    expect(m.scores['net-2']).toEqual({ name: 'Bo', kills: 0, deaths: 0 })
    expect(withPlayer(m, { id: 'net-2', name: 'Bo' })).toBe(m)
  })

  it('drops a leaver only when they never scored', () => {
    const m = withPlayer(solo(), { id: 'net-2', name: 'Bo' })
    expect(withoutIdlePlayer(m, 'net-2').scores['net-2']).toBeUndefined()
    const fought = recordKill(m, 'net-2', 'player', false, 0)
    expect(withoutIdlePlayer(fought, 'net-2')).toBe(fought)
  })

  it('can be ended without a kill limit', () => {
    const m = finishMatch(solo(), 'player')
    expect([m.over, m.winner]).toEqual([true, 'player'])
    expect(finishMatch(m, null)).toBe(m)
  })
})
