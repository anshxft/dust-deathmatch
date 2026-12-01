import { describe, expect, it } from 'vitest'
import { overlaps, type Vec3 } from './building'
import { fencePieces, fenceRun, isWoodFence } from './fences'
import { GRAVEYARD_CENTRE, graveyard } from './graveyard'
import { TOWN_SOLIDS, TOWN_SPAWNS } from './town'
import { WINDMILL_HUB, WINDMILL_SOLIDS } from './windmill'
import { inLandmarkZone } from './zones'

describe('fence runs', () => {
  it('fill a run end to end with sections and close it with a post', () => {
    const run = fenceRun([10, 0, 5], 7, true, 'fence', 'fencepost')
    const sections = run.filter((p) => p.kind === 'fence')
    expect(sections.length).toBe(4) // 7 m in 1.75 m sections
    expect(sections.every((p) => Math.abs(p.sx * 2 - 1.75) < 1e-9)).toBe(true)
    const xs = sections.map((p) => p.pos[0])
    expect(Math.min(...xs) - 0.875).toBeCloseTo(10 - 3.5, 9)
    expect(run.at(-1)).toMatchObject({ kind: 'fencepost', pos: [13.5, 0, 5] })
  })

  it('draw every wooden fence collider in the town', () => {
    const walls = TOWN_SOLIDS.filter(isWoodFence)
    expect(walls.length).toBeGreaterThan(10)
    expect(fencePieces(walls).filter((p) => p.kind === 'fencepost').length).toBe(walls.length)
  })
})

describe('Boot Hill', () => {
  const { solids, pieces } = graveyard()
  const [cx, cz] = GRAVEYARD_CENTRE

  it('opens through its gate on the town side', () => {
    const body = { pos: [cx + 8, 0.95, cz] as Vec3, size: [0.7, 1.8, 0.7] as Vec3 }
    expect(solids.some((s) => overlaps(s, body))).toBe(false)
  })

  it('keeps every grave inside the fence, and no spawn in a landmark plot', () => {
    for (const p of pieces) {
      expect(Math.abs(p.pos[0] - cx)).toBeLessThan(8)
      expect(Math.abs(p.pos[2] - cz)).toBeLessThan(6)
    }
    expect(pieces.filter((p) => p.kind === 'grave').length).toBeGreaterThan(8)
    expect(TOWN_SPAWNS.some((s) => inLandmarkZone(s.pos[0], s.pos[2], 0))).toBe(false)
  })
})

describe('windmill', () => {
  it('stands on four legs with its wheel up at the hub, clear of the tower', () => {
    expect(WINDMILL_SOLIDS.length).toBe(13)
    expect(WINDMILL_HUB[1]).toBeGreaterThan(9)
    const wheel = { pos: WINDMILL_HUB, size: [0.3, 3.8, 3.8] as Vec3 }
    expect(WINDMILL_SOLIDS.some((s) => overlaps(s, wheel))).toBe(false)
  })
})
