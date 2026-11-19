import { describe, expect, it } from 'vitest'
import { overlaps } from './building'
import { townDetail } from './detail'
import { DISTRICT_NAMED, TOWN_SPAWNS } from './town'

describe('town detail', () => {
  const { boxes, signs } = townDetail()
  it('has a sign per street building', () => expect(signs.length).toBe(8 + DISTRICT_NAMED.length))
  it('names at least 8 district buildings', () => expect(DISTRICT_NAMED.length).toBeGreaterThanOrEqual(8))
  it('no decoration sits on a spawn', () => {
    for (const s of TOWN_SPAWNS) {
      const hit = boxes.find((b) => overlaps(b, { pos: s.pos, size: [0.8, 1.8, 0.8] }))
      expect(hit, `spawn ${s.pos} under ${hit?.pos}`).toBeUndefined()
    }
  })
})
