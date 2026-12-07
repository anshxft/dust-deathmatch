import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_GUNS, GRENADE_SLOT, KNIFE_SLOT, restoreGuns, slotAfterDrop, wheelStep } from '../weapons/loadout'
import { addDrop, DROP_CAP, getDrops, nearestDrop, PICK_REACH, removeDrop, resetDrops, STARTING_DROPS } from './droppedGuns'

describe('dropped guns', () => {
  beforeEach(resetDrops)

  it('keeps the ammo that was in the gun and can be taken away again', () => {
    addDrop('smg', 7, [100, 0, 100])
    const d = nearestDrop({ x: 100.5, y: 0, z: 100 })
    expect(d).toMatchObject({ gun: 'smg', ammo: 7 })
    removeDrop(d!.key)
    expect(nearestDrop({ x: 100.5, y: 0, z: 100 })).toBeNull()
  })

  it('is out of reach from far away or from another floor', () => {
    addDrop('smg', 7, [100, 0, 100])
    expect(nearestDrop({ x: 100 + PICK_REACH + 0.1, y: 0, z: 100 })).toBeNull()
    expect(nearestDrop({ x: 100, y: 3.5, z: 100 })).toBeNull()
  })

  it('never keeps more than the cap, dropping the oldest', () => {
    for (let i = 0; i < DROP_CAP + 3; i += 1) addDrop('rifle', i, [i * 10, 0, 100])
    expect(getDrops()).toHaveLength(DROP_CAP)
    expect(getDrops().at(-1)!.ammo).toBe(DROP_CAP + 2)
  })

  it('starts a match with guns lying around town', () => {
    expect(getDrops()).toHaveLength(STARTING_DROPS.length)
  })
})

describe('empty gun slots', () => {
  it('the wheel steps over them', () => {
    const held = [null, 'pistol', null] as const
    expect(wheelStep({ slot: 1, nade: 0 }, 1, held).slot).toBe(GRENADE_SLOT)
    expect(wheelStep({ slot: KNIFE_SLOT, nade: 0 }, 1, held).slot).toBe(1)
    expect(wheelStep({ slot: 1, nade: 0 }, -1, held).slot).toBe(KNIFE_SLOT)
  })

  it('after a drop the next gun comes up, or the knife when none is left', () => {
    expect(slotAfterDrop([null, 'pistol', 'sniper'])).toBe(1)
    expect(slotAfterDrop([null, null, null])).toBe(KNIFE_SLOT)
  })

  it('a respawn refills only the empty slots', () => {
    expect(restoreGuns([null, 'heavy', null])).toEqual([DEFAULT_GUNS[0], 'heavy', DEFAULT_GUNS[2]])
  })
})
