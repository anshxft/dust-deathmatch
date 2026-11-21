import { describe, expect, it } from 'vitest'
import { RELOAD_CUES, reloadPose } from './reloadPose'

describe('reloadPose', () => {
  it('rests before and after a reload', () => {
    expect(reloadPose(0)).toEqual({ tilt: 0, handOut: 0, magInHand: false, slap: 0, bolt: 0 })
    expect(reloadPose(1)).toEqual({ tilt: 0, handOut: 0, magInHand: false, slap: 0, bolt: 0 })
  })
  it('cants the gun, strips the mag, seats a new one, then racks the bolt', () => {
    expect(reloadPose(0.5).tilt).toBeCloseTo(1)
    expect(reloadPose(0.33).handOut).toBeGreaterThan(0.9)
    expect(reloadPose(0.5).magInHand).toBe(true)
    expect(reloadPose(0.64).slap).toBeGreaterThan(0.9)
    expect(reloadPose(0.81).bolt).toBeGreaterThan(0.9)
    expect(reloadPose(0.81).handOut).toBe(0)
  })
  it('sound cues fall inside their motions', () => {
    expect(reloadPose(RELOAD_CUES.magOut).handOut).toBeGreaterThan(0)
    expect(reloadPose(RELOAD_CUES.bolt).bolt).toBeGreaterThan(0.5)
  })
})
