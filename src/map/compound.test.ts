import { beforeAll, describe, expect, it } from 'vitest'
import { buildNavGrid, findPath, isOpen } from '../bots/navGrid'
import { buildNavMesh, meshPath } from '../bots/navMesh'
import { DEPOT, DEPOT_SPOTS, insideDepot } from './compound'
import { townDetail } from './detail'
import { DECOR_SOLIDS } from './decorSolids'
import { TOWN_BARRIERS, TOWN_BOUNDS, TOWN_SOLIDS } from './town'

const solids = [...TOWN_SOLIDS, ...DECOR_SOLIDS, ...TOWN_BARRIERS]
const grid = buildNavGrid(solids, TOWN_BOUNDS)
const at = (du: number, dv: number): [number, number] => [DEPOT.x - DEPOT.w / 2 + du, DEPOT.z - DEPOT.d / 2 + dv]
const west = at(-2, 10.5)

describe('the Depot', () => {
  beforeAll(async () => {
    await buildNavMesh(solids, TOWN_BOUNDS)
  })

  it('can be walked through between its entrances', () => {
    const east = at(DEPOT.w + 1, 10.5)
    const north = at(15, -2)
    for (const [a, b] of [[west, east], [north, west], [north, east]]) expect(findPath(grid, a, b)).not.toBeNull()
  })

  it('has a bot route (navmesh) from outside into every room', () => {
    for (const spot of DEPOT_SPOTS) expect(meshPath(west, spot), `room at ${spot}`).not.toBeNull()
  })

  it('keeps every room spot free to stand on', () => {
    for (const [x, z] of DEPOT_SPOTS) expect(isOpen(grid, x, z), `spot ${x},${z}`).toBe(true)
  })

  it('has no outside fence or prop poking into it', () => {
    const stray = townDetail().pieces.filter((p) => insideDepot({ pos: p.pos, size: [0, 0, 0] }, 0))
    expect(stray).toEqual([])
  })
})
