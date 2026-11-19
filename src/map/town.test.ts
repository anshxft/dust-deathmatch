import { describe, expect, it } from 'vitest'
import { overlaps } from './building'
import { CACTUS, TOWN_BARRIERS, TOWN_BOUNDS, TOWN_SOLIDS, TOWN_SPAWNS } from './town'
import { CRATE_SPOTS } from '../game/crateSpots'
import { buildNavGrid, findPath } from '../bots/navGrid'

const capsule = (p: [number, number, number]) => ({ pos: p, size: [0.8, 1.8, 0.8] as [number, number, number] })

describe('town', () => {
  it('has at least 16 spawns', () => {
    expect(TOWN_SPAWNS.length).toBeGreaterThanOrEqual(16)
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
  it('is at least 200 m across', () => {
    expect(TOWN_BOUNDS.maxX - TOWN_BOUNDS.minX).toBeGreaterThanOrEqual(200)
    expect(TOWN_BOUNDS.maxZ - TOWN_BOUNDS.minZ).toBeGreaterThanOrEqual(200)
  })
  it('has no visible boundary walls', () => {
    const { maxX } = TOWN_BOUNDS
    expect(TOWN_SOLIDS.some((s) => s.size[1] >= 6 && Math.max(s.size[0], s.size[2]) >= maxX)).toBe(false)
  })
  it('is dense: many buildings worth of solids', () => {
    expect(TOWN_SOLIDS.length).toBeGreaterThan(1500)
  })
  it('every spawn can reach every other spawn', () => {
    const grid = buildNavGrid(TOWN_SOLIDS, TOWN_BOUNDS)
    const [a, ...rest] = TOWN_SPAWNS
    for (const b of rest) {
      expect(findPath(grid, [a.pos[0], a.pos[2]], [b.pos[0], b.pos[2]]), `${b.pos}`).not.toBeNull()
    }
  })
  it('invisible barriers close all four sides', () => {
    const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
    const spanX = maxX - minX
    const spanZ = maxZ - minZ
    const covers = (fixedAxis: 0 | 2, value: number, along: 0 | 2, span: number) =>
      TOWN_BARRIERS.some(
        (s) => Math.abs(s.pos[fixedAxis] - value) < 2 && s.size[along] >= span && s.size[1] >= 6,
      )
    expect(covers(0, minX, 2, spanZ)).toBe(true)
    expect(covers(0, maxX, 2, spanZ)).toBe(true)
    expect(covers(2, minZ, 0, spanX)).toBe(true)
    expect(covers(2, maxZ, 0, spanX)).toBe(true)
  })

  it('places cacti clear of spawns, crates and other solids', () => {
    const cacti = TOWN_SOLIDS.filter((s) => s.color === CACTUS)
    expect(cacti.length).toBeGreaterThan(10)
    for (const c of cacti) {
      for (const p of [...TOWN_SPAWNS.map((s) => s.pos), ...CRATE_SPOTS]) expect(Math.hypot(c.pos[0] - p[0], c.pos[2] - p[2])).toBeGreaterThan(4)
      for (const s of TOWN_SOLIDS) if (s !== c && s.color !== CACTUS) expect(overlaps(c, s)).toBe(false)
    }
  })
})
