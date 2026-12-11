import { describe, expect, it } from 'vitest'
import { depotDressing } from './compound'
import { overlaps } from './building'
import { townDetail } from './detail'
import { LOFT_Y, stockyard } from './stockyard'
import { streetProps } from './street'
import { DISTRICT_NAMED, LANDMARKS, TOWN_SOLIDS, TOWN_SPAWNS } from './town'
import { CRATE_SPOTS } from '../game/crateSpots'

describe('town detail', () => {
  const { boxes, signs } = townDetail()
  it('modern houses carry no shop signs; only landmarks and the Depot sites have boards', () => expect(signs.length).toBe(LANDMARKS.signs.length + depotDressing().signs.length))
  it('names at least 8 district buildings', () => expect(DISTRICT_NAMED.length).toBeGreaterThanOrEqual(8))
  it('main street has a water trough by every other lamp, on both sides', () => {
    const troughs = streetProps().pieces.filter((p) => p.kind === 'trough')
    expect(troughs.length).toBe(6)
    expect(troughs.filter((t) => t.pos[0] > 0).length).toBe(3)
  })
  it('no collider stands on a spawn or a mystery crate', () => {
    for (const [x, y, z] of [...TOWN_SPAWNS.map((s) => s.pos), ...CRATE_SPOTS]) {
      const hit = TOWN_SOLIDS.find((b) => overlaps(b, { pos: [x, Math.max(y, 0) + 0.95, z], size: [0.7, 1.7, 0.7] }))
      expect(hit, `${[x, y, z]} inside ${hit?.pos}`).toBeUndefined()
    }
  })
  it('no decoration sits on a spawn', () => {
    for (const s of TOWN_SPAWNS) {
      const hit = boxes.find((b) => overlaps(b, { pos: s.pos, size: [0.8, 1.8, 0.8] }))
      expect(hit, `spawn ${s.pos} under ${hit?.pos}`).toBeUndefined()
    }
  })
})

describe('stockyard', () => {
  const { solids } = stockyard()

  it('climbs by its stair to the hay loft', () => {
    const deck = solids.find((s) => s.size[0] === 4 && s.size[2] === 4)!
    expect(deck.pos[1] + deck.size[1] / 2).toBeCloseTo(LOFT_Y)
    const top = Math.max(...solids.filter((s) => s.size[2] === 0.3).map((s) => s.pos[1] + s.size[1] / 2))
    expect(top).toBeCloseTo(LOFT_Y)
  })

  it('opens through its three gates', () => {
    for (const [x, z] of [[-22.5, 58], [-18.5, 74], [-14, 66]]) {
      expect(solids.some((s) => overlaps(s, { pos: [x, 0.95, z], size: [0.7, 1.8, 0.7] }))).toBe(false)
    }
  })
})
