import { describe, expect, it } from 'vitest'
import { BOMB_GOAL, DEFUSE_SEC, FUSE_SEC, GAP_SEC, MAX_BLASTS, initBombs, tickBombs, type BombState } from './bombSquad'

const rand = () => 0
const run = (state: BombState, seconds: number, holding: boolean) => {
  let s = state
  const events: string[] = []
  for (let i = 0; i < Math.round(seconds * 10); i += 1) {
    const step = tickBombs(s, 0.1, holding, 8, rand)
    s = step.state
    if (step.event) events.push(step.event)
  }
  return { s, events }
}

describe('tickBombs', () => {
  it('plants the first bomb after a short gap', () => {
    const { s, events } = run(initBombs(), GAP_SEC + 0.2, false)
    expect(events).toEqual(['planted'])
    expect(s.live?.spot).toBeGreaterThanOrEqual(0)
  })

  it('defuses a bomb held long enough and plants the next somewhere else', () => {
    const first = run(initBombs(), GAP_SEC + 0.2, false).s
    const done = run(first, DEFUSE_SEC + 0.2, true)
    expect(done.events).toEqual(['defused'])
    expect(done.s.defused).toBe(1)
    expect(run(done.s, GAP_SEC + 0.2, false).s.live?.spot).not.toBe(first.live?.spot)
  })

  it('plants only where allowed', () => {
    let s = initBombs()
    for (let i = 0; i < 60 && !s.live; i += 1) s = tickBombs(s, 0.1, false, 8, rand, (spot) => spot === 5).state
    expect(s.live?.spot).toBe(5)
  })

  it('loses the defusing progress when the player lets go', () => {
    const first = run(initBombs(), GAP_SEC + 0.2, false).s
    const half = run(first, DEFUSE_SEC / 2, true).s
    expect(half.progress).toBeGreaterThan(0)
    expect(run(half, DEFUSE_SEC, false).s.progress).toBe(0)
  })

  it('blows up when the fuse runs out, and loses after too many', () => {
    let s = initBombs()
    for (let i = 0; i < MAX_BLASTS; i += 1) s = run(s, GAP_SEC + FUSE_SEC + 1, false).s
    expect(s.blasts).toBe(MAX_BLASTS)
    expect(s.result).toBe('lost')
    expect(run(s, 100, false).events).toEqual([])
  })

  it('wins after the last defuse', () => {
    let s = initBombs()
    for (let i = 0; i < BOMB_GOAL; i += 1) s = run(run(s, GAP_SEC + 0.2, false).s, DEFUSE_SEC + 0.2, true).s
    expect(s.result).toBe('won')
  })
})
