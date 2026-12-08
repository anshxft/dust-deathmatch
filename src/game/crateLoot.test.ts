import { beforeEach, describe, expect, it } from 'vitest'
import { overlaps, type Vec3 } from '../map/building'
import { townDetail } from '../map/detail'
import { TOWN_SOLIDS } from '../map/town'
import { getItems, resetItems, spillCrate, spillSpots, takeItem } from './crateLoot'
import { CRATE_SPOTS } from './crateSpots'
import { getDrops, resetDrops } from './droppedGuns'
import { getScopeDrops } from './scopes'

describe('crate loot', () => {
  beforeEach(() => {
    resetDrops()
    resetItems()
  })

  it('lands on clear ground in front of every crate', () => {
    const solids = [...TOWN_SOLIDS, ...townDetail().solids]
    const hit = CRATE_SPOTS.flatMap((c) =>
      spillSpots(c).filter((p) => solids.some((s) => overlaps({ pos: [p[0], p[1] + 0.45, p[2]] as Vec3, size: [0.4, 0.5, 0.4] }, s))).map((p) => ({ crate: c, at: p })),
    )
    expect(hit).toEqual([])
  })

  it('puts the gun, the sight and the items on the floor instead of in your hands', () => {
    const guns = getDrops().length
    const scopes = getScopeDrops().length
    spillCrate(4, CRATE_SPOTS[0], () => 0)
    expect(getDrops()).toHaveLength(guns + 1)
    expect(getScopeDrops()).toHaveLength(scopes + 1)
    expect(getItems().map((i) => i.kind)).toEqual(['ammo', 'armor', 'tonic'])
    takeItem(getItems()[0])
    expect(getItems().map((i) => i.kind)).toEqual(['armor', 'tonic'])
  })
})
