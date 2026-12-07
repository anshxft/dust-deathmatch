import { describe, expect, it } from 'vitest'
import { overlaps, type Vec3 } from './building'
import { DECK_SPOT, DECK_Y, handOnLadder, ladderGrab, LADDER_TOP, onLadder, rungX } from './ladder'
import { WINDMILL_SOLIDS } from './windmill'

const body = ([x, y, z]: Vec3) => ({ pos: [x, y + 0.86, z] as Vec3, size: [0.6, 1.7, 0.6] as Vec3 })

describe('windmill ladder', () => {
  it('is got on by walking into its foot or back over the deck edge', () => {
    expect(ladderGrab({ x: rungX(0) - 0.4, y: 0, z: -10 }, 1)).not.toBeNull()
    expect(ladderGrab({ x: rungX(0) - 0.4, y: 0, z: -10 }, -1)).toBeNull()
    expect(ladderGrab({ x: DECK_SPOT[0] - 0.2, y: DECK_Y, z: -10 }, -1)).toBeCloseTo(LADDER_TOP, 0)
    expect(ladderGrab({ x: DECK_SPOT[0], y: DECK_Y, z: -10 }, 1)).toBeNull()
  })

  it('keeps the climber outside the tower and puts him down clear on the deck', () => {
    for (let y = 0.05; y <= LADDER_TOP; y += 0.5) expect(onLadder(y)[0]).toBeLessThan(rungX(y))
    expect(WINDMILL_SOLIDS.filter((s) => overlaps(s, body([DECK_SPOT[0], DECK_Y + 0.02, DECK_SPOT[2]])))).toEqual([])
  })

  it('moves one hand at a time and never drops one', () => {
    for (let y = 0; y < LADDER_TOP; y += 0.05) {
      const moved = ([1, -1] as const).filter((s) => handOnLadder(y + 0.05, s)[1] - handOnLadder(y, s)[1] > 1e-6)
      expect(moved.length).toBeLessThanOrEqual(1)
      for (const s of [1, -1] as const) expect(Math.abs(handOnLadder(y, s)[1] - (y + 1.72))).toBeLessThan(0.75)
    }
  })

  it('cannot be walked through: the tower is solid up to the deck', () => {
    for (const y of [0.5, 4, 8]) expect(WINDMILL_SOLIDS.some((s) => overlaps(s, { pos: [-45, y, -10.6], size: [0.2, 0.2, 0.2] }))).toBe(true)
  })
})
