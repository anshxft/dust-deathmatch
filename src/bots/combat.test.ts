import { describe, expect, it } from 'vitest'
import { DIFFICULTY } from './brain'
import { approach, legPose, makePersonality, movingSpread, nextBurst, nextStrafe, plantsForBurst } from './combat'

const seq = (...xs: number[]) => {
  let i = 0
  return () => xs[i++ % xs.length]
}

describe('bot combat rhythm', () => {
  const d = DIFFICULTY.normal

  it('sprays longer up close and taps at range, never the same fixed burst', () => {
    const close = nextBurst(5, d, seq(0.5, 0.5))
    const far = nextBurst(35, d, seq(0.5, 0.5))
    expect(close.shots).toBeGreaterThan(far.shots)
    expect(close.pause).toBeLessThan(far.pause)
    const sizes = new Set(Array.from({ length: 30 }, (_, i) => nextBurst(15, d, seq(i / 30, 0.5)).shots))
    expect(sizes.size).toBeGreaterThan(1)
  })

  it('jiggles left-right in short steps up close and holds longer at range', () => {
    const p = { aggression: 0.5, patience: 0 }
    const a = nextStrafe(0, 5, p, 1, seq(0.9, 0.9, 0.5))
    expect(a.dir).toBe(-1)
    expect(a.until).toBeLessThan(0.75)
    const far = nextStrafe(0, 30, { aggression: 0.5, patience: 1 }, 1, seq(0.1, 0.9, 0.5))
    expect(far.dir).toBe(0)
  })

  it('speeds change smoothly, not instantly', () => {
    expect(approach(0, 2.2, 10, 0.05)).toBeCloseTo(0.5, 5)
    expect(approach(2.1, 2.2, 10, 0.05)).toBe(2.2)
    expect(approach(2, -2, 10, 0.1)).toBeCloseTo(1, 5)
  })

  it('shooting on the move is less accurate, standing still is not penalised', () => {
    expect(movingSpread(0)).toBe(0)
    expect(movingSpread(2.2)).toBeGreaterThan(0.03)
    expect(movingSpread(10)).toBeLessThanOrEqual(0.06)
  })

  it('careful bots plant their feet for long-range bursts, rushers keep moving', () => {
    expect(plantsForBurst(20, { aggression: 0.3, patience: 0.2 })).toBe(true)
    expect(plantsForBurst(20, { aggression: 0.9, patience: 0.2 })).toBe(false)
    expect(plantsForBurst(6, { aggression: 0.3, patience: 0.2 })).toBe(false)
  })

  it('legs lead the torso when strafing and walk backwards when retreating', () => {
    expect(legPose(0, Math.PI / 2)).toEqual({ legTurn: (70 * Math.PI) / 180, reverse: false })
    const back = legPose(0, Math.PI)
    expect(back.reverse).toBe(true)
    expect(Math.abs(back.legTurn)).toBeLessThan(1e-9)
    const slight = legPose(0, 0.3)
    expect(slight.legTurn).toBeCloseTo(0.3, 9)
    expect(slight.reverse).toBe(false)
  })

  it('personalities differ', () => {
    const a = makePersonality(seq(0))
    const b = makePersonality(seq(0.99))
    expect(b.aggression).toBeGreaterThan(a.aggression)
  })
})
