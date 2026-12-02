import { describe, expect, it } from 'vitest'
import { pickQuality, shortGpuName, wrapAround } from './atmosphereConfig'
import { stormFogDensity } from './atmosphereConfig'

describe('pickQuality', () => {
  it('uses low on phones and weak CPUs, high otherwise', () => {
    expect(pickQuality({ isMobile: true, cores: 8 })).toBe('low')
    expect(pickQuality({ isMobile: false, cores: 2 })).toBe('low')
    expect(pickQuality({ isMobile: false, cores: 8 })).toBe('high')
  })
  it('starts integrated graphics on medium', () => {
    expect(pickQuality({ isMobile: false, cores: 8, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('medium')
    expect(pickQuality({ isMobile: false, cores: 8, gpu: 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('medium')
    expect(pickQuality({ isMobile: false, cores: 8, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)' })).toBe('high')
  })
  it('shortens the GPU name for the HUD', () => {
    expect(shortGpuName('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('Intel(R) UHD Graphics 620')
    expect(shortGpuName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('NVIDIA GeForce RTX 3060')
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
  it('is the base haze deep inside the town', () => expect(stormFogDensity(60)).toBeCloseTo(0.0075))
  it('thickens toward the edge', () => {
    expect(stormFogDensity(10)).toBeGreaterThan(stormFogDensity(20))
    expect(stormFogDensity(0)).toBeCloseTo(0.0525)
  })
})

describe('stormVisibility', () => {
  it('hides the storm unless you are close to that edge', async () => {
    const { stormVisibility } = await import('./atmosphereConfig')
    expect(stormVisibility(80)).toBe(0)
    expect(stormVisibility(25)).toBe(0)
    expect(stormVisibility(0)).toBe(1)
    expect(stormVisibility(12.5)).toBeGreaterThan(0)
    expect(stormVisibility(12.5)).toBeLessThan(1)
  })
})
