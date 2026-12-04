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
  it('the oil works platform climbs flight by flight to the 9.6 m top deck', () => {
    const tops = LANDMARKS.hidden.map((s) => s.pos[1] + s.size[1] / 2)
    // three flights, each ending at a deck level
    for (const deck of [3.2, 6.4, 9.6]) expect(tops.some((t) => Math.abs(t - deck) < 1e-6)).toBe(true)
    // and the top deck is there to stand on
    expect(LANDMARKS.solids.some((s) => Math.abs(s.pos[1] + s.size[1] / 2 - 9.6) < 1e-6 && s.size[0] > 5)).toBe(true)
  })

  it('the oil works tower roof and tanks are drawn round, with box colliders inside the tanks', () => {
    const tall = LANDMARKS.pipes.filter((p) => Math.max(p.a[1], p.b[1]) > 20)
    expect(tall.length).toBeGreaterThanOrEqual(4) // silo, stacks and riser on the process tower roof
    const tanks = LANDMARKS.pipes.filter((p) => p.r > 1.5)
    for (const t of tanks) expect(LANDMARKS.hidden.some((h) => Math.abs(h.pos[0] - t.a[0]) < 0.01 && Math.abs(h.pos[2] - t.a[2]) < 0.01)).toBe(true)
  })
})
