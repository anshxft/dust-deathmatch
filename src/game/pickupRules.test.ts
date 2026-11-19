import { describe, expect, it } from 'vitest'
import { PICKUP_SPOTS, pickupEffect } from './pickupRules'
import { TOWN_SOLIDS } from '../map/town'

describe('pickups', () => {
  it('scatters every kind around the map, never inside a solid', () => {
    expect(PICKUP_SPOTS.length).toBeGreaterThan(12)
    expect(new Set(PICKUP_SPOTS.map((p) => p.kind)).size).toBe(5)
    for (const p of PICKUP_SPOTS) {
      for (const s of TOWN_SOLIDS) {
        const inside = Math.abs(p.pos[0] - s.pos[0]) < s.size[0] / 2 && Math.abs(p.pos[2] - s.pos[2]) < s.size[2] / 2
        expect(inside).toBe(false)
      }
    }
  })
  it('heals up to 150, armor up to 200, and is left on the floor when useless', () => {
    expect(pickupEffect('medkit', 100, false)).toEqual({ heal: 75, cap: 150 })
    expect(pickupEffect('medkit', 150, false)).toBeNull()
    expect(pickupEffect('armor', 150, false)).toEqual({ heal: 50, cap: 200 })
    expect(pickupEffect('armor', 200, false)).toBeNull()
    expect(pickupEffect('helmet', 150, true)).toBeNull()
    expect(pickupEffect('helmet', 150, false)?.helmet).toBe(true)
    expect(pickupEffect('inhaler', 150, false)?.boost).toBeGreaterThan(0)
  })
})
