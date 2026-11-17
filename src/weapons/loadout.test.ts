import { describe, expect, it } from 'vitest'
import { initGun, tickGun } from './gun'
import { LOADOUT, nextSlot } from './loadout'

const pistol = LOADOUT.find((g) => g.id === 'pistol')!.spec
const sniper = LOADOUT.find((g) => g.id === 'sniper')!.spec

describe('semi-auto', () => {
  it('pistol fires once per trigger press, even when held', () => {
    let s = initGun(pistol)
    let shots = 0
    for (let t = 0; t < 1; t += 1 / 120) {
      const r = tickGun(s, pistol, 1 / 120, true, false)
      s = r.state
      shots += r.shots
    }
    expect(shots).toBe(1)
  })
  it('pistol fires again after the trigger is released', () => {
    let s = initGun(pistol)
    let shots = 0
    for (let i = 0; i < 3; i += 1) {
      for (let t = 0; t < 0.2; t += 1 / 120) {
        const r = tickGun(s, pistol, 1 / 120, true, false)
        s = r.state
        shots += r.shots
      }
      for (let t = 0; t < 0.1; t += 1 / 120) s = tickGun(s, pistol, 1 / 120, false, false).state
    }
    expect(shots).toBe(3)
  })
})

describe('loadout', () => {
  it('has rifle, pistol and sniper in slots 1-3', () => {
    expect(LOADOUT.map((g) => g.id)).toEqual(['rifle', 'pistol', 'sniper'])
  })
  it('sniper is far more accurate scoped than unscoped', () => {
    expect(sniper.spreadStand * sniper.aimSpreadMult).toBeLessThan(sniper.spreadStand / 20)
  })
  it('wheel cycles slots and wraps', () => {
    expect(nextSlot(0, 3, 1)).toBe(1)
    expect(nextSlot(2, 3, 1)).toBe(0)
    expect(nextSlot(0, 3, -1)).toBe(2)
    expect(nextSlot(1, 3, 0)).toBe(1)
  })
})
