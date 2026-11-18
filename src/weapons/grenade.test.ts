import { describe, expect, it } from 'vitest'
import { flashAmount, heDamage, HE_MAX_DAMAGE, inFire, lobVelocity, smokeBlocks } from './grenade'

describe('smoke', () => {
  const smoke = [{ pos: [0, 1, 0] as const, r: 4 }]
  it('blocks a line through the cloud', () => {
    expect(smokeBlocks([-10, 1.6, 0], [10, 1.6, 0], smoke)).toBe(true)
  })
  it('does not block a line that passes beside it', () => {
    expect(smokeBlocks([-10, 1.6, 6], [10, 1.6, 6], smoke)).toBe(false)
    expect(smokeBlocks([-10, 1.6, 0], [-6, 1.6, 0], smoke)).toBe(false)
  })
})

describe('flash', () => {
  it('is strongest when looking straight at it close up', () => {
    expect(flashAmount([0, 0, 0], [0, 0, -1], [0, 0, -2])).toBeGreaterThan(0.9)
  })
  it('is much weaker when facing away, and zero out of range', () => {
    const front = flashAmount([0, 0, 0], [0, 0, -1], [0, 0, -5])
    const back = flashAmount([0, 0, 0], [0, 0, 1], [0, 0, -5])
    expect(back).toBeLessThan(front * 0.3)
    expect(flashAmount([0, 0, 0], [0, 0, -1], [0, 0, -30])).toBe(0)
  })
})

describe('HE', () => {
  it('falls off with distance to zero at the radius', () => {
    expect(heDamage(0)).toBe(HE_MAX_DAMAGE)
    expect(heDamage(3)).toBeLessThan(HE_MAX_DAMAGE)
    expect(heDamage(6)).toBe(0)
  })
})

describe('molotov', () => {
  it('burns only inside the patch, at roughly ground level', () => {
    expect(inFire([1, 0, 1], [0, 0, 0])).toBe(true)
    expect(inFire([5, 0, 0], [0, 0, 0])).toBe(false)
    expect(inFire([0, 6, 0], [0, 0, 0])).toBe(false)
  })
})

describe('lob', () => {
  it('lands near the target on flat ground', () => {
    const [vx, vy, vz] = lobVelocity([0, 0, 0], [12, 0, 0])
    const t = (2 * vy) / 9.81
    expect(vx * t).toBeCloseTo(12, 0)
    expect(vz).toBeCloseTo(0)
  })
})
