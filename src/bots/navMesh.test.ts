import { beforeAll, describe, expect, it } from 'vitest'
import { TOWN_BOUNDS, TOWN_SOLIDS, TOWN_SPAWNS } from '../map/town'
import { buildNavGrid, clearLine } from './navGrid'
import { buildNavMesh, meshPath } from './navMesh'

describe('town navmesh', () => {
  const grid = buildNavGrid(TOWN_SOLIDS, TOWN_BOUNDS)
  let built = false
  beforeAll(async () => {
    built = await buildNavMesh(TOWN_SOLIDS, TOWN_BOUNDS)
  }, 60000)

  it('builds', () => expect(built).toBe(true))

  it('connects every spawn to every other spawn', () => {
    const [a, ...rest] = TOWN_SPAWNS
    for (const b of rest) expect(meshPath([a.pos[0], a.pos[2]], [b.pos[0], b.pos[2]]), `${b.pos}`).not.toBeNull()
  })

  it('never routes a leg through a wall the grid knows about', () => {
    for (const { pos: a } of TOWN_SPAWNS) {
      for (const { pos: b } of TOWN_SPAWNS) {
        const p = meshPath([a[0], a[2]], [b[0], b[2]])!
        for (let k = 1; k < p.length; k += 1) expect(clearLine(grid, p[k - 1], p[k], 0), `${p[k - 1]}→${p[k]}`).toBe(true)
      }
    }
  })

  it('returns null for a goal off the map', () => {
    const s = TOWN_SPAWNS[0].pos
    expect(meshPath([s[0], s[2]], [500, 500])).toBeNull()
  })
})
