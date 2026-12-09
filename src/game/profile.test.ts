import { describe, expect, it } from 'vitest'
import { DEFAULT_PROFILE, dailyKillsOn, levelOf, rankOf, sanitizeProfile, withMatch, xpOf } from './profile'

describe('profile', () => {
  it('adds a finished match to the career and to today', () => {
    const p = withMatch(DEFAULT_PROFILE, { kills: 7, deaths: 3, won: true }, '2026-01-02')
    expect(p).toMatchObject({ kills: 7, deaths: 3, matches: 1, wins: 1, dailyDay: '2026-01-02', dailyKills: 7 })
    expect(xpOf(p)).toBe(7 * 10 + 25 + 100)
  })

  it('keeps counting on the same day and restarts on a new one', () => {
    const a = withMatch(DEFAULT_PROFILE, { kills: 4, deaths: 0, won: false }, 'd1')
    const b = withMatch(a, { kills: 5, deaths: 1, won: false }, 'd1')
    expect(dailyKillsOn(b, 'd1')).toBe(9)
    expect(dailyKillsOn(b, 'd2')).toBe(0)
    expect(withMatch(b, { kills: 2, deaths: 0, won: false }, 'd2').dailyKills).toBe(2)
  })

  it('levels up on a growing curve and names the rank', () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, span: 50 })
    expect(levelOf(50).level).toBe(2)
    expect(levelOf(200).level).toBe(3)
    expect(rankOf(1)).toBe('Greenhorn')
    expect(rankOf(6)).toBe('Gunslinger')
  })

  it('repairs a damaged save', () => {
    expect(sanitizeProfile({ name: '  ', kills: -4, matches: 'x' })).toEqual(DEFAULT_PROFILE)
    expect(sanitizeProfile({ name: 'Ada', kills: 3.9 }).kills).toBe(3)
  })
})
