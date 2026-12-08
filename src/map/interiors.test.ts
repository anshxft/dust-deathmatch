import { describe, expect, it } from 'vitest'
import { overlaps } from './building'
import { bankSolids, interior } from './interiors'
import { TOWN_BUILDINGS, TOWN_SOLIDS } from './town'
import { vaultParts } from './vault'

describe('shop interiors', () => {
  it('every named shop gets furnished and lit (pieces in a doorway lane or on the stairs are dropped, not all of them)', () => {
    for (const { def, name, front } of TOWN_BUILDINGS) {
      const room = interior(def, name, front)
      expect(room.boxes.length, name).toBeGreaterThanOrEqual(4)
      expect(room.lamps.length, name).toBeGreaterThanOrEqual(1)
    }
  })

  it('the bank has solid goods along its walls that leave the doors and the vault clear', () => {
    const { def, front } = TOWN_BUILDINGS.find((b) => b.name === 'BANK')!
    const goods = bankSolids(def, front)
    expect(goods.length).toBeGreaterThanOrEqual(5)
    for (const g of goods) {
      expect(TOWN_SOLIDS).toContainEqual(g)
      expect(vaultParts(def, front).solids.some((s) => overlaps(s, g))).toBe(false)
    }
    // straight in through the front door and across the middle of the room
    expect(goods.some((g) => overlaps(g, { pos: [def.x + 1.5, 0.95, def.z], size: [6, 1.7, 1] }))).toBe(false)
  })

  it('the saloon keeps its long bar counter', () => {
    const s = TOWN_BUILDINGS.find((b) => b.name === 'SALOON')
    if (!s) throw new Error('no saloon')
    const bar = interior(s.def, s.name, s.front).boxes.filter((b) => b.size[1] === 1.1 && Math.max(b.size[0], b.size[2]) > 4)
    expect(bar.length).toBe(1)
  })
})
