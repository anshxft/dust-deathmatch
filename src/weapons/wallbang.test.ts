import { describe, expect, it } from 'vitest'
import { TOWN_SOLIDS } from '../map/town'
import { isPenetrable, tagSpeedMult, TAG_SPEED_MULT } from './wallbang'

describe('wallbang', () => {
  it('thin wood walls pierce, adobe and rock never do', () => {
    expect(isPenetrable({ pos: [0, 0, 0], size: [5, 3, 0.3], color: '#a88a64' })).toBe(true)
    expect(isPenetrable({ pos: [0, 0, 0], size: [5, 3, 0.3], color: '#c4a27a' })).toBe(false)
    expect(isPenetrable({ pos: [0, 0, 0], size: [6, 2.4, 0.3], color: '#8e7a64' })).toBe(false)
  })
  it('thick wood (crates, wagons) stops bullets', () => {
    expect(isPenetrable({ pos: [0, 0, 0], size: [1.2, 1.2, 1.2], color: '#8a6a44' })).toBe(false)
  })
  it('the town has some pierceable walls but most solids are not', () => {
    const n = TOWN_SOLIDS.filter(isPenetrable).length
    expect(n).toBeGreaterThan(10)
    expect(n).toBeLessThan(TOWN_SOLIDS.length)
  })
  it('tagging slows only until it expires', () => {
    expect(tagSpeedMult(1, 2)).toBe(TAG_SPEED_MULT)
    expect(tagSpeedMult(3, 2)).toBe(1)
  })
})
