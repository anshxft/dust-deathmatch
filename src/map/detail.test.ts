import { describe, expect, it } from 'vitest'
import { overlaps } from './building'
import { townDetail } from './detail'
import { streetProps } from './street'
import { DISTRICT_NAMED, LANDMARKS, TOWN_SPAWNS } from './town'

describe('town detail', () => {
  const { boxes, signs } = townDetail()
  it('has a sign per street building and landmark', () => expect(signs.length).toBe(8 + DISTRICT_NAMED.length + LANDMARKS.signs.length))
  it('names at least 8 district buildings', () => expect(DISTRICT_NAMED.length).toBeGreaterThanOrEqual(8))
  it('main street has a water trough by every other lamp, on both sides', () => {
    const troughs = streetProps().pieces.filter((p) => p.kind === 'trough')
    expect(troughs.length).toBe(6)
    expect(troughs.filter((t) => t.pos[0] > 0).length).toBe(3)
  })
  it('no decoration sits on a spawn', () => {
    for (const s of TOWN_SPAWNS) {
      const hit = boxes.find((b) => overlaps(b, { pos: s.pos, size: [0.8, 1.8, 0.8] }))
      expect(hit, `spawn ${s.pos} under ${hit?.pos}`).toBeUndefined()
    }
  })
})

describe('landmarks', () => {
  it('the bell tower stairs reach its top so the perch is climbable', () => {
    const steps = LANDMARKS.solids.filter((s) => s.color === '#7a6248' && s.size[0] === 1.4)
    const top = Math.max(...steps.map((s) => s.pos[1] + s.size[1] / 2))
    expect(top).toBeCloseTo(6, 5)
  })
})
