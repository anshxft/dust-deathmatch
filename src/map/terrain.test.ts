import { describe, expect, it } from 'vitest'
import { terrainHeight } from './terrain'

describe('terrainHeight', () => {
  it('is flat everywhere players can go', () => {
    for (const [x, z] of [[0, 0], [99, 99], [-100, 40], [104, 0]]) expect(terrainHeight(x, z)).toBe(0)
  })
  it('rises into dunes past the edge and hills on the horizon', () => {
    expect(terrainHeight(160, 0)).toBeGreaterThan(5)
    expect(terrainHeight(400, 0)).toBeGreaterThan(terrainHeight(160, 0))
  })
})
