import { describe, expect, it } from 'vitest'
import type { Solid } from '../map/building'
import { TOWN_BOUNDS, TOWN_SOLIDS } from '../map/town'
import { buildNavGrid, findPath, smoothPath, isOpen } from './navGrid'

const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }
const wall = (x: number, z: number, w: number, d: number): Solid => ({ pos: [x, 1.5, z], size: [w, 3, d], color: '#000' })

describe('findPath', () => {
  it('goes around a wall', () => {
    const grid = buildNavGrid([wall(0, 0, 1, 12)], bounds)
    const path = findPath(grid, [-5, 0], [5, 0])
    expect(path).not.toBeNull()
    expect(path!.every(([x, z]) => isOpen(grid, x, z))).toBe(true)
    expect(path!.some(([, z]) => Math.abs(z) > 6)).toBe(true)
  })
  it('returns null when the target is enclosed', () => {
    const box = [wall(5, 3, 6, 1), wall(5, 7, 6, 1), wall(2, 5, 1, 5), wall(8, 5, 1, 5)]
    expect(findPath(buildNavGrid(box, bounds), [-5, -5], [5, 5])).toBeNull()
  })
  it('never cuts a blocked corner diagonally', () => {
    const grid = buildNavGrid([wall(0.5, -0.5, 1, 1), wall(-0.5, 0.5, 1, 1)], bounds, 1, 0)
    const path = findPath(grid, [-0.5, -0.5], [0.5, 0.5])
    if (path) {
      for (let i = 1; i < path.length; i += 1) {
        const [ax, az] = path[i - 1]
        const [bx, bz] = path[i]
        if (ax !== bx && az !== bz) {
          expect(isOpen(grid, bx, az) && isOpen(grid, ax, bz)).toBe(true)
        }
      }
    }
  })
  it('reaches the saloon interior from the main street', () => {
    const grid = buildNavGrid(TOWN_SOLIDS, TOWN_BOUNDS)
    expect(findPath(grid, [0, -30], [-14, -30])).not.toBeNull()
  })
  it('crosses the whole 200 m town fast enough for bots', () => {
    const grid = buildNavGrid(TOWN_SOLIDS, TOWN_BOUNDS)
    let best = Infinity
    for (let i = 0; i < 4; i += 1) {
      const t0 = performance.now()
      expect(findPath(grid, [-77, -77], [77, 77])).not.toBeNull()
      best = Math.min(best, performance.now() - t0)
    }
    // best of 4 so a busy test runner doesn't make it flaky
    expect(best).toBeLessThan(40)
  })

  it('smoothPath collapses an open-field grid path to a straight line but keeps corners around walls', () => {
    const open = buildNavGrid([], { minX: -10, maxX: 10, minZ: -10, maxZ: 10 })
    const p = findPath(open, [-8, -8], [8, 5])
    expect(p && smoothPath(open, p)).toHaveLength(2)
    const wall = buildNavGrid([{ pos: [0, 1, 0], size: [1, 2, 16], color: '#000' }], { minX: -10, maxX: 10, minZ: -10, maxZ: 10 })
    const q = findPath(wall, [-5, 0], [5, 0])
    expect(q && smoothPath(wall, q).length).toBeGreaterThan(2)
  })

  it('gives up on a goal it cannot reach within the expansion budget', () => {
    const g = buildNavGrid([], { minX: -10, maxX: 10, minZ: -10, maxZ: 10 })
    expect(findPath(g, [-9, -9], [9, 9], 10)).toBeNull()
    expect(findPath(g, [-9, -9], [9, 9])).not.toBeNull()
  })
})
