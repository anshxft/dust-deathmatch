import { describe, expect, it } from 'vitest'
import { aimErrorRad, decide, DIFFICULTY, initialBrain, type Perception, botBulletDamage } from './brain'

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

describe('human-like aim', () => {
  it('tracks toward the target at a limited turn rate instead of snapping', async () => {
    const { stepAim } = await import('./brain')
    const next = stepAim([0, 0], [1, 0], 2, 0.1)
    expect(next[0]).toBeCloseTo(0.2, 6)
    expect(stepAim([0, 0], [0.05, 0], 2, 0.1)[0]).toBeCloseTo(0.05, 6)
  })
  it('fires in bursts with pauses, longer pauses on easy', async () => {
    const { burstStep, initialBurst } = await import('./brain')
    let b = initialBurst()
    let allowedTime = 0
    let fired = 0
    for (let t = 0; t < 3; t += 0.05) {
      const r = burstStep(b, DIFFICULTY.easy, 0.05, true, fired)
      b = r.state
      // a 600 rpm rifle fires one shot every other 0.05 s tick
      fired = r.mayFire && Math.round(t / 0.05) % 2 === 0 ? 1 : 0
      if (r.mayFire) allowedTime += 0.05
    }
    expect(allowedTime).toBeLessThan(2)
    expect(DIFFICULTY.easy.burstPause).toBeGreaterThan(DIFFICULTY.pro.burstPause)
  })
  it('ends a burst after its shot count', async () => {
    const { burstStep, initialBurst } = await import('./brain')
    let b = initialBurst()
    let r = burstStep(b, DIFFICULTY.normal, 0.01, true, DIFFICULTY.normal.burstShots)
    b = r.state
    r = burstStep(b, DIFFICULTY.normal, 0.01, true, 0)
    expect(r.mayFire).toBe(false)
  })
  it('easy aims much worse than pro', () => {
    expect(DIFFICULTY.easy.sway).toBeGreaterThan(DIFFICULTY.pro.sway * 2)
    expect(DIFFICULTY.easy.trackRate).toBeLessThan(DIFFICULTY.pro.trackRate)
  })
})

describe('botBulletDamage', () => {
  it('bots need many hits to kill a 150 HP player, even on pro', () => {
    for (const d of [DIFFICULTY.easy, DIFFICULTY.normal, DIFFICULTY.pro]) {
      expect(Math.ceil(150 / botBulletDamage(17, false, d))).toBeGreaterThanOrEqual(11)
      expect(Math.ceil(150 / botBulletDamage(17, true, d))).toBeGreaterThanOrEqual(6)
    }
  })

  it('ducks into cover to reload when an enemy is near, but not when the coast is clear', () => {
    const base = { targetVisible: true, targetDist: 12, hp: 100, underFire: false, heardShotAt: null }
    expect(decide(initialBrain(), { ...base, reloading: true }, DIFFICULTY.normal, 0.1).mode).toBe('cover')
    expect(decide(initialBrain(), { ...base, targetVisible: false, reloading: true }, DIFFICULTY.normal, 0.1).mode).not.toBe('cover')
  })
})
