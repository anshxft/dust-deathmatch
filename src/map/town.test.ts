import { describe, expect, it } from 'vitest'
import { overlaps } from './building'
import { TOWN_BOUNDS, TOWN_SOLIDS, TOWN_SPAWNS } from './town'

const capsule = (p: [number, number, number]) => ({ pos: p, size: [0.8, 1.8, 0.8] as [number, number, number] })

describe('town', () => {
  it('has at least 12 spawns', () => {
    expect(TOWN_SPAWNS.length).toBeGreaterThanOrEqual(12)
  })
  it('no spawn is inside geometry', () => {
    for (const s of TOWN_SPAWNS) {
      const hit = TOWN_SOLIDS.find((solid) => overlaps(solid, capsule(s.pos)))
      expect(hit, `spawn ${s.pos} overlaps ${hit?.pos}`).toBeUndefined()
    }
  })
  it('all spawns are inside the bounds', () => {
    for (const { pos } of TOWN_SPAWNS) {
      expect(pos[0]).toBeGreaterThan(TOWN_BOUNDS.minX)
      expect(pos[0]).toBeLessThan(TOWN_BOUNDS.maxX)
      expect(pos[2]).toBeGreaterThan(TOWN_BOUNDS.minZ)
      expect(pos[2]).toBeLessThan(TOWN_BOUNDS.maxZ)
    }
  })
  it('spawns are spread at least 8 m apart', () => {
    TOWN_SPAWNS.forEach((a, i) =>
      TOWN_SPAWNS.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2])).toBeGreaterThanOrEqual(8)
      }),
    )
  })
  it('boundary walls close all four sides', () => {
    const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
    const spanX = maxX - minX
    const spanZ = maxZ - minZ
    const covers = (fixedAxis: 0 | 2, value: number, along: 0 | 2, span: number) =>
      TOWN_SOLIDS.some(
        (s) => Math.abs(s.pos[fixedAxis] - value) < 2 && s.size[along] >= span && s.size[1] >= 6,
      )
    expect(covers(0, minX, 2, spanZ)).toBe(true)
    expect(covers(0, maxX, 2, spanZ)).toBe(true)
    expect(covers(2, minZ, 0, spanX)).toBe(true)
    expect(covers(2, maxZ, 0, spanX)).toBe(true)
  })
})
