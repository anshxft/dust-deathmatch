import { describe, expect, it } from 'vitest'
import { overlaps, STAIR_FOOT } from './building'
import { TOWN_SOLIDS } from './town'

describe('stair foot', () => {
  it('has room to stand in front of every ground flight', () => {
    const feet = TOWN_SOLIDS.flatMap((s) => (s.flight && s.flight.base === 0 && s.flight.rise > 2 ? [s.flight] : []))
    expect(feet.length).toBeGreaterThan(0)
    for (const f of feet) {
      // a player-sized box just in front of the first step
      const spot = { pos: [f.x, 1, f.z - (f.dirZ * STAIR_FOOT) / 2] as [number, number, number], size: [0.7, 1.4, 0.7] as [number, number, number] }
      expect(TOWN_SOLIDS.filter((s) => overlaps(s, spot))).toEqual([])
    }
  })
})
