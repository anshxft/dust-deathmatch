import { describe, expect, it } from 'vitest'
import { buildBuilding, overlaps, stairs, type BuildingDef } from './building'

const base: BuildingDef = {
  x: 0, z: 0, w: 10, d: 12, floors: 2,
  doors: [{ side: 's', at: 0 }, { side: 'e', at: 2 }],
  windows: [{ side: 'n', at: 0, floor: 1 }],
  color: '#999',
}

const capsuleAt = (pos: [number, number, number]) => ({ pos, size: [0.7, 1.8, 0.7] as [number, number, number] })

describe('buildBuilding', () => {
  it('leaves a walkable door gap on each door side', () => {
    const solids = buildBuilding(base)
    const southDoor = capsuleAt([0, 0.95, base.d / 2])
    const eastDoor = capsuleAt([base.w / 2, 0.95, 2])
    expect(solids.some((s) => overlaps(s, southDoor))).toBe(false)
    expect(solids.some((s) => overlaps(s, eastDoor))).toBe(false)
  })
  it('blocks the wall where there is no door', () => {
    const solids = buildBuilding(base)
    expect(solids.some((s) => overlaps(s, capsuleAt([0, 0.95, -base.d / 2])))).toBe(true)
  })
  it('has an upper floor slab only on 2-floor buildings', () => {
    const slab = (b: BuildingDef) => buildBuilding(b).some((s) => Math.abs(s.pos[1] - 3.1) < 0.05 && s.size[0] > 2 && s.size[2] > 2)
    expect(slab(base)).toBe(true)
    expect(slab({ ...base, floors: 1 })).toBe(false)
  })
  it('leaves the window opening clear on floor 2', () => {
    const solids = buildBuilding(base)
    const win = { pos: [0, 3.2 + 1.5, -base.d / 2] as [number, number, number], size: [1.0, 0.8, 0.6] as [number, number, number] }
    expect(solids.some((s) => overlaps(s, win))).toBe(false)
  })
})

describe('three storeys', () => {
  const tall: BuildingDef = { ...base, w: 12, d: 16, floors: 3 }
  const solids = buildBuilding(tall)
  const topAt = (x: number, z: number, below: number) =>
    Math.max(0, ...solids.filter((s) => Math.abs(x - s.pos[0]) < s.size[0] / 2 && Math.abs(z - s.pos[2]) < s.size[2] / 2 && s.pos[1] + s.size[1] / 2 <= below).map((s) => s.pos[1] + s.size[1] / 2))
  const lane0 = -tall.w / 2 + 0.15 + 0.6
  const lane1 = lane0 + 1.2

  it('climbs floor to floor by a switchback that never steps more than 0.2 m', () => {
    // walk up lane 0 heading +z, then back down lane 1 heading -z: the floor under you never jumps
    const path = [...Array.from({ length: 60 }, (_, i) => [lane0, -7.6 + i * 0.1]), ...Array.from({ length: 60 }, (_, i) => [lane1, -1.6 - i * 0.1])]
    let y = 0
    for (const [x, z] of path) {
      const next = topAt(x, z, y + 0.21)
      expect(next - y).toBeLessThanOrEqual(0.2 + 1e-6)
      y = Math.max(y, next)
    }
    expect(y).toBeCloseTo(6.4, 5)
  })

  it('has floor slabs at both upper levels, open only over the flight below', () => {
    expect(topAt(3, 0, 3.3)).toBeCloseTo(3.2, 5)
    expect(topAt(3, 0, 6.5)).toBeCloseTo(6.4, 5)
    expect(topAt(lane0, -6, 3.3)).toBeLessThan(3) // the stairwell over the first flight
    expect(topAt(lane1, -5.2, 6.5)).toBeLessThan(6) // and over the second (flights sit STAIR_FOOT off the north wall)
    expect(topAt(lane1, -6, 3.3)).toBeCloseTo(3.2, 5) // the turn is floor on level 1
  })
})

describe('stairs', () => {
  it('climbs in steps of at most 0.2 m', () => {
    const steps = stairs(0, 0, 1, 3.2, 1.2, '#888').map((s) => s.pos[1] + s.size[1] / 2).sort((a, b) => a - b)
    expect(steps.at(-1)).toBeCloseTo(3.2, 5)
    steps.forEach((top, i) => expect(top - (i === 0 ? 0 : steps[i - 1])).toBeLessThanOrEqual(0.2 + 1e-9))
  })
})
