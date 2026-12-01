import { describe, expect, it } from 'vitest'
import { inMesaZone, MESA, MESA_NAV_BOXES, minePieces } from './mesa'
import { TOWN_SOLIDS } from './town'

describe('mesa and mine', () => {
  it('keeps the rest of the town out of its footprint', () => {
    const intruders = TOWN_SOLIDS.filter((s) => inMesaZone(s.pos[0], s.pos[2], 0))
    expect(intruders).toEqual([])
  })

  it('gives the bots its rock as walls but leaves the adit open', () => {
    expect(MESA_NAV_BOXES.length).toBeGreaterThan(50)
    const [mx, mz] = MESA.tunnels[0].points[1] // inside the east adit, under the rock
    const blocked = MESA_NAV_BOXES.some((b) => Math.abs(mx - b.pos[0]) < b.size[0] / 2 && Math.abs(mz - b.pos[2]) < b.size[2] / 2)
    expect(blocked).toBe(false)
  })

  it('timbers, lights and lays track through the adits, with ore carts', () => {
    const kinds = minePieces().reduce<Record<string, number>>((n, p) => ({ ...n, [p.kind]: (n[p.kind] ?? 0) + 1 }), {})
    expect(kinds.mineset).toBeGreaterThan(5)
    expect(kinds.rail).toBeGreaterThan(10)
    expect(kinds.lantern).toBeGreaterThan(6)
    expect(kinds.minecart).toBe(2)
  })
})
