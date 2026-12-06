import { describe, expect, it } from 'vitest'
import { damageFor, initGun, recoilAt, spreadFor, tickGun } from './gun'
import { RIFLE } from './rifle'

function fireFor(seconds: number, dt: number) {
  let state = initGun(RIFLE)
  let shots = 0
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    const r = tickGun(state, RIFLE, dt, true, false)
    state = r.state
    shots += r.shots
  }
  return { state, shots }
}

describe('tickGun', () => {
  it('fires 10 shots per second at 600 rpm regardless of frame rate', () => {
    expect(fireFor(1, 1 / 30).shots).toBe(10)
    expect(fireFor(1, 1 / 240).shots).toBe(10)
  })

  it('auto-reloads at empty, blocks fire during reload, refills after', () => {
    const { state, shots } = fireFor(5.1, 1 / 120)
    expect(shots).toBe(RIFLE.magSize)
    expect(state.ammo).toBe(0)
    expect(state.reloadLeft).toBeGreaterThan(0)
    let s = state
    let during = 0
    for (let t = 0; t < 2.1; t += 1 / 120) {
      const r = tickGun(s, RIFLE, 1 / 120, true, false)
      s = r.state
      during += r.shots
    }
    expect(during).toBe(0)
    for (let t = 0; t < 0.3; t += 1 / 120) s = tickGun(s, RIFLE, 1 / 120, false, false).state
    expect(s.ammo).toBe(RIFLE.magSize)
    expect(s.ammo).toBeGreaterThanOrEqual(0)
  })

  it('resets recoil index after recoilResetSec without firing', () => {
    let { state } = fireFor(0.5, 1 / 120)
    expect(state.shotIndex).toBeGreaterThan(0)
    for (let t = 0; t < 0.4; t += 1 / 120) state = tickGun(state, RIFLE, 1 / 120, false, false).state
    expect(state.shotIndex).toBe(0)
  })
})

describe('spreadFor', () => {
  it('orders accuracy: crouch < stand < run < air', () => {
    const stand = spreadFor(RIFLE, 0, true, false, false)
    const crouch = spreadFor(RIFLE, 0, true, true, false)
    const run = spreadFor(RIFLE, 5, true, false, false)
    const air = spreadFor(RIFLE, 5, false, false, false)
    expect(crouch).toBeLessThan(stand)
    expect(run).toBeGreaterThan(stand)
    expect(air).toBeGreaterThan(run)
  })
})

describe('damageFor', () => {
  it('applies headshot multiplier and distance falloff with a floor', () => {
    expect(damageFor(RIFLE, 10, true)).toBe(51)
    expect(damageFor(RIFLE, 10, false)).toBe(17)
    expect(damageFor(RIFLE, 200, false)).toBe(10)
  })
})

describe('recoilAt', () => {
  it('clamps past the end of the pattern', () => {
    expect(recoilAt(RIFLE, 999)).toEqual(recoilAt(RIFLE, 29))
  })
})

describe('gunDt', () => {
  it('passes real frame time through at low FPS and caps long tab-return frames', async () => {
    const { gunDt } = await import('./gun')
    expect(gunDt(0.05)).toBe(0.05)
    expect(gunDt(1)).toBe(0.25)
  })
})
