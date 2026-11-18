import { describe, expect, it } from 'vitest'
import { isBackstab, knifeDamage } from './knife'
import { DEFAULT_GUNS, grantGun, GRENADE_SLOT, KNIFE_SLOT, wheelStep } from './loadout'

describe('knife', () => {
  it('backstab only from behind', () => {
    expect(isBackstab([0, -1], [0, 0], [0, 1])).toBe(true) // target faces -z, attacker at +z
    expect(isBackstab([0, -1], [0, 0], [0, -1])).toBe(false)
    expect(isBackstab([0, -1], [0, 0], [1, 0])).toBe(false) // side
  })
  it('stab hits harder and a backstab stab kills', () => {
    expect(knifeDamage('stab', false)).toBeGreaterThan(knifeDamage('slash', false))
    expect(knifeDamage('stab', true)).toBeGreaterThanOrEqual(100)
  })
})

describe('arsenal', () => {
  it('new guns replace their own slot only', () => {
    expect(grantGun(DEFAULT_GUNS, 'shotgun')).toEqual(['shotgun', 'pistol', 'sniper'])
    expect(grantGun(DEFAULT_GUNS, 'heavy')).toEqual(['rifle', 'heavy', 'sniper'])
  })
  it('wheel steps through grenade types inside the grenade slot', () => {
    let sel = { slot: 2, nade: 0 }
    sel = wheelStep(sel, 1)
    expect(sel).toEqual({ slot: GRENADE_SLOT, nade: 0 })
    for (let i = 0; i < 3; i += 1) sel = wheelStep(sel, 1)
    expect(sel).toEqual({ slot: GRENADE_SLOT, nade: 3 })
    expect(wheelStep(sel, 1).slot).toBe(KNIFE_SLOT)
    expect(wheelStep({ slot: KNIFE_SLOT, nade: 0 }, -1)).toEqual({ slot: GRENADE_SLOT, nade: 3 })
  })
})
