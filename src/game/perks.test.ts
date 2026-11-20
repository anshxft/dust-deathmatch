import { describe, expect, it } from 'vitest'
import { perkEffect, startingHp } from './perks'

describe('vault perks', () => {
  it('stack armor on top of 150 health, capped at 200', () => {
    expect(startingHp(null)).toBe(150)
    expect(startingHp(1)).toBe(175)
    expect(startingHp(4)).toBe(200)
  })
  it('better tiers add a helmet and the legendary a damage buff', () => {
    expect(perkEffect(1)?.helmet).toBe(false)
    expect(perkEffect(2)?.helmet).toBe(true)
    expect(perkEffect(4)?.damage?.mult).toBeGreaterThan(1)
    expect(perkEffect(5)).toBeNull()
  })
})
