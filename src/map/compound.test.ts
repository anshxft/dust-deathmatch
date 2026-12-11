import { describe, expect, it } from 'vitest'
import { buildNavGrid, findPath } from '../bots/navGrid'
import { DEPOT } from './compound'
import { TOWN_BOUNDS, TOWN_SOLIDS } from './town'

const grid = buildNavGrid(TOWN_SOLIDS, TOWN_BOUNDS)
const at = (du: number, dv: number): [number, number] => [DEPOT.x - DEPOT.w / 2 + du, DEPOT.z - DEPOT.d / 2 + dv]

describe('the Depot', () => {
  it('can be walked through from each of its three entrances', () => {
    const west = at(-3, 9)
    const east = at(DEPOT.w + 0.9, 9)
    const north = at(9, -3)
    for (const [a, b] of [[west, east], [north, west], [north, east]]) expect(findPath(grid, a, b)).not.toBeNull()
  })
  it('lets a bot reach every room by its door', () => {
    const rooms = [at(3, 4), at(9, 4), at(16, 4), at(5, 11.5), at(11, 14), at(17, 14)]
    for (const room of rooms) expect(findPath(grid, at(-3, 9), room), `room at ${room}`).not.toBeNull()
  })
})
