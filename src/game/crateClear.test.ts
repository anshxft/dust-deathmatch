import { describe, expect, it } from 'vitest'
import { overlaps, type Vec3 } from '../map/building'
import { townDetail } from '../map/detail'
import { TOWN_SOLIDS } from '../map/town'
import { CRATE_SIZE, CRATE_SPOTS } from './crateSpots'
import { STARTING_DROPS } from './droppedGuns'

describe('mystery crates', () => {
  it('stand clear of every wall, rail, post and piece of furniture', () => {
    const detail = townDetail()
    const room = CRATE_SIZE + 0.3
    const hit = CRATE_SPOTS.flatMap((p) => {
      const space = { pos: [p[0], p[1] + 0.55, p[2]] as Vec3, size: [room, 0.9, room] as Vec3 }
      const found = [...TOWN_SOLIDS, ...detail.solids].filter((s) => overlaps(space, s))
      return found.length ? [{ crate: p, by: found.slice(0, 3).map((s) => ({ pos: s.pos, size: s.size })) }] : []
    })
    expect(hit).toEqual([])
  })
})

describe('guns lying about', () => {
  it('are on clear floor, not inside a wall or a table', () => {
    const solids = [...TOWN_SOLIDS, ...townDetail().solids]
    const hit = STARTING_DROPS.filter(([, x, z]) => solids.some((s) => overlaps({ pos: [x, 0.5, z] as Vec3, size: [0.5, 0.6, 0.5] as Vec3 }, s)))
    expect(hit).toEqual([])
  })
})
