import { describe, expect, it } from 'vitest'
import { interior } from './interiors'
import { TOWN_BUILDINGS } from './town'

describe('shop interiors', () => {
  it('every named shop gets furnished and lit (pieces in a doorway lane or on the stairs are dropped, not all of them)', () => {
    for (const { def, name, front } of TOWN_BUILDINGS) {
      const room = interior(def, name, front)
      expect(room.boxes.length, name).toBeGreaterThanOrEqual(4)
      expect(room.lamps.length, name).toBeGreaterThanOrEqual(1)
    }
  })

  it('the saloon keeps its long bar counter', () => {
    const s = TOWN_BUILDINGS.find((b) => b.name === 'SALOON')
    if (!s) throw new Error('no saloon')
    const bar = interior(s.def, s.name, s.front).boxes.filter((b) => b.size[1] === 1.1 && Math.max(b.size[0], b.size[2]) > 4)
    expect(bar.length).toBe(1)
  })
})
