import { describe, expect, it } from 'vitest'
import { reloadPose } from './reloadPose'

describe('reloadPose', () => {
  it('rests before and after a reload', () => {
    expect(reloadPose(0)).toEqual({ handOut: 0, magInHand: false, slap: 0 })
    expect(reloadPose(1)).toEqual({ handOut: 0, magInHand: false, slap: 0 })
  })
  it('drops the hand, brings back a magazine, then slaps it in', () => {
    expect(reloadPose(0.4).handOut).toBeCloseTo(1)
    expect(reloadPose(0.5).magInHand).toBe(true)
    expect(reloadPose(0.75).slap).toBeGreaterThan(0.9)
    expect(reloadPose(0.9).handOut).toBe(0)
  })
})
