import { describe, expect, it } from 'vitest'
import type { KillLog } from './match'
import { MISSIONS, missionProgress } from './missions'

const kill = (killer: string, victim: string, headshot = false): KillLog => ({ killer, victim, t: 1, ...(headshot ? { headshot } : {}) })
const byId = (log: KillLog[], crates = 0) => Object.fromEntries(missionProgress(log, 'player', crates).map((m) => [m.id, m]))

describe('missionProgress', () => {
  it('starts with nothing done', () => {
    expect(missionProgress([], 'player', 0).every((m) => m.value === 0 && !m.done)).toBe(true)
    expect(missionProgress([], 'player', 0)).toHaveLength(MISSIONS.length)
  })

  it('counts only the player\'s own kills and headshots', () => {
    const m = byId([kill('player', 'a', true), kill('b', 'c', true), kill('player', 'd', true)])
    expect(m.first.done).toBe(true)
    expect(m.head.value).toBe(2)
    expect(m.head.done).toBe(true)
  })

  it('keeps the best streak and restarts it on a death', () => {
    const log = [kill('player', 'a'), kill('player', 'b'), kill('a', 'player'), kill('player', 'c')]
    expect(byId(log).streak.value).toBe(2)
    expect(byId([...log, kill('player', 'd'), kill('player', 'e')]).streak.done).toBe(true)
  })

  it('does not let a mission go past its goal', () => {
    expect(byId([], 9).crates.value).toBe(2)
  })
})
