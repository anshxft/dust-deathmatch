import { describe, expect, it } from 'vitest'
import { BOT_STEP_DISTANCE, trackStep, type StepTracker } from './spatial'

describe('trackStep', () => {
  it('fires once per step distance walked', () => {
    const t: StepTracker = new Map()
    expect(trackStep(t, 'b', 0, 0)).toBe(false)
    let fired = 0
    for (let i = 1; i <= 50; i += 1) if (trackStep(t, 'b', i * 0.1, 0)) fired += 1
    expect(fired).toBe(Math.floor(5 / BOT_STEP_DISTANCE))
  })

  it('ignores teleports', () => {
    const t: StepTracker = new Map()
    trackStep(t, 'b', 0, 0)
    expect(trackStep(t, 'b', 40, 40)).toBe(false)
  })
})
