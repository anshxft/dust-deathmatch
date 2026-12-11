import { describe, expect, it } from 'vitest'
import { DEPLOY_MAX_MS, DEPLOY_MIN_MS, SMOOTH_FRAMES, shouldLift } from './deployGate'

const ready = { elapsedMs: DEPLOY_MIN_MS, smoothFrames: SMOOTH_FRAMES, probing: false }

describe('deploy screen', () => {
  it('lifts once the minimum time has passed, frames are smooth and quality is settled', () => {
    expect(shouldLift(ready)).toBe(true)
  })
  it('stays up while the graphics quality is still being measured', () => {
    expect(shouldLift({ ...ready, probing: true })).toBe(false)
  })
  it('stays up before the minimum time or while frames stutter', () => {
    expect(shouldLift({ ...ready, elapsedMs: DEPLOY_MIN_MS - 1 })).toBe(false)
    expect(shouldLift({ ...ready, smoothFrames: SMOOTH_FRAMES - 1 })).toBe(false)
  })
  it('never holds the player past the maximum time', () => {
    expect(shouldLift({ elapsedMs: DEPLOY_MAX_MS, smoothFrames: 0, probing: true })).toBe(true)
  })
})
