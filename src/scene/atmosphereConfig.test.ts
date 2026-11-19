import { describe, expect, it } from 'vitest'
import { pickQuality, wrapAround } from './atmosphereConfig'
import { stormFogDensity } from './atmosphereConfig'

describe('pickQuality', () => {
  it('uses low on phones and weak CPUs, high otherwise', () => {
    expect(pickQuality({ isMobile: true, cores: 8 })).toBe('low')
    expect(pickQuality({ isMobile: false, cores: 2 })).toBe('low')
    expect(pickQuality({ isMobile: false, cores: 8 })).toBe('high')
  })
  it('respects an explicit override', () => {
    expect(pickQuality({ isMobile: true, cores: 8, override: 'high' })).toBe('high')
  })
})

describe('wrapAround', () => {
  it('keeps values within center ± half', () => {
    expect(wrapAround(31, 0, 30)).toBeCloseTo(-29, 6)
    expect(wrapAround(-31, 0, 30)).toBeCloseTo(29, 6)
    expect(wrapAround(10, 0, 30)).toBe(10)
    expect(wrapAround(105, 100, 30)).toBe(105)
  })
})

describe('stormFogDensity', () => {
  it('is the base haze deep inside the town', () => expect(stormFogDensity(60)).toBeCloseTo(0.012))
  it('thickens toward the edge', () => {
    expect(stormFogDensity(10)).toBeGreaterThan(stormFogDensity(20))
    expect(stormFogDensity(0)).toBeCloseTo(0.057)
  })
})
