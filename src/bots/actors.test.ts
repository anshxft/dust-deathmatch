import { describe, expect, it } from 'vitest'
import { emitShot, farthestSpawn, recentShotNear } from './actors'

describe('farthestSpawn', () => {
  it('picks the spawn whose nearest enemy is farthest away', () => {
    const spawns = [{ pos: [0, 1, 0] as [number, number, number], yaw: 0 }, { pos: [50, 1, 0] as [number, number, number], yaw: 0 }]
    expect(farthestSpawn(spawns, [[2, 0, 0]]).pos[0]).toBe(50)
    expect(farthestSpawn(spawns, [[48, 0, 0]]).pos[0]).toBe(0)
  })
  it('works with no enemies', () => {
    const spawns = [{ pos: [5, 1, 5] as [number, number, number], yaw: 0 }]
    expect(farthestSpawn(spawns, []).pos[0]).toBe(5)
  })
})

describe('shot hearing', () => {
  it('hears a recent shot within range, not one far away or old', () => {
    emitShot([10, 0, 0], 'a', 100)
    expect(recentShotNear([0, 0, 0], 'b', 100.5, 40)).toEqual([10, 0])
    expect(recentShotNear([200, 0, 0], 'b', 100.5, 40)).toBeNull()
    expect(recentShotNear([0, 0, 0], 'b', 110, 40)).toBeNull()
    expect(recentShotNear([0, 0, 0], 'a', 100.5, 40)).toBeNull()
  })
})
