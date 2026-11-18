import { describe, expect, it } from 'vitest'
import { aimErrorRad, decide, DIFFICULTY, initialBrain, type Perception } from './brain'

const normal = DIFFICULTY.normal
const see = (over: Partial<Perception> = {}): Perception => ({ targetVisible: true, targetDist: 20, hp: 100, underFire: false, heardShotAt: null, ...over })

describe('decide', () => {
  it('does not fire before its reaction time', () => {
    let b = initialBrain()
    b = decide(b, see(), normal, normal.reaction * 0.5)
    expect(b.wantsFire).toBe(false)
    b = decide(b, see(), normal, normal.reaction * 0.6)
    expect(b.wantsFire).toBe(true)
    expect(b.mode).toBe('engage')
  })
  it('forgets the reaction progress when sight is lost', () => {
    let b = decide(initialBrain(), see(), normal, normal.reaction * 0.9)
    b = decide(b, see({ targetVisible: false }), normal, 0.05)
    b = decide(b, see(), normal, normal.reaction * 0.5)
    expect(b.wantsFire).toBe(false)
  })
  it('flees on very low health and takes cover when hurt under fire', () => {
    expect(decide(initialBrain(), see({ hp: 20 }), normal, 0.1).mode).toBe('flee')
    expect(decide(initialBrain(), see({ hp: 40, underFire: true }), normal, 0.1).mode).toBe('cover')
  })
  it('investigates a heard gunshot when nothing is visible', () => {
    const b = decide(initialBrain(), see({ targetVisible: false, heardShotAt: [10, 5] }), normal, 0.1)
    expect(b.mode).toBe('investigate')
  })
})

describe('aimErrorRad', () => {
  it('shrinks as the bot keeps the target in sight', () => {
    expect(aimErrorRad(0, normal)).toBeGreaterThan(aimErrorRad(normal.aimSettle, normal))
  })
  it('pro aims tighter than easy', () => {
    expect(aimErrorRad(0.3, DIFFICULTY.pro)).toBeLessThan(aimErrorRad(0.3, DIFFICULTY.easy))
  })
})

describe('distance', () => {
  it('aims worse the farther the target is', () => {
    expect(aimErrorRad(1, normal, 40)).toBeGreaterThan(aimErrorRad(1, normal, 10) * 1.5)
  })
  it('never engages beyond its range, even with clear sight', () => {
    const b = decide(initialBrain(), see({ targetDist: normal.range + 1 }), normal, 2)
    expect(b.wantsFire).toBe(false)
  })
  it('normal bots only fight at mid range', () => {
    expect(DIFFICULTY.normal.range).toBeLessThanOrEqual(40)
  })
})
