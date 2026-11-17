import { describe, expect, it } from 'vitest'
import { overlaps } from '../map/building'
import { TOWN_SOLIDS } from '../map/town'
import { CRATE_SIZE, CRATE_SPOTS } from './crateSpots'

describe('crate spots', () => {
  it('no crate sits inside map geometry', () => {
    for (const [x, y, z] of CRATE_SPOTS) {
      const box = { pos: [x, y + CRATE_SIZE / 2, z] as [number, number, number], size: [CRATE_SIZE, CRATE_SIZE * 0.98, CRATE_SIZE] as [number, number, number] }
      const hit = TOWN_SOLIDS.find((s) => overlaps(s, box))
      expect(hit, `crate at ${x},${z} overlaps ${hit?.pos}`).toBeUndefined()
    }
  })
})
