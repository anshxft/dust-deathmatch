import { describe, expect, it } from 'vitest'
import barn from './barn.json'
import vault from './vault.json'
import { BARN_BALES, BARN_HIDDEN } from './barn'
import { overlaps, type Solid, type Vec3 } from './building'
import { TOWN_BUILDINGS, TOWN_SOLIDS } from './town'
import { vaultParts } from './vault'

const [CX, CZ] = barn.center
const capsule = (x: number, y: number, z: number) => ({ pos: [x, y + 0.95, z] as Vec3, size: [0.7, 1.8, 0.7] as Vec3 })
/** Highest top of any solid under (x, z) that is no higher than `below`. */
const topAt = (solids: Solid[], x: number, z: number, below: number) =>
  Math.max(0, ...solids.filter((s) => Math.abs(x - s.pos[0]) < s.size[0] / 2 && Math.abs(z - s.pos[2]) < s.size[2] / 2 && s.pos[1] + s.size[1] / 2 <= below).map((s) => s.pos[1] + s.size[1] / 2))

describe('hay barn', () => {
  it('lets you in through the big doors and the side door, and walls you out elsewhere', () => {
    expect(BARN_HIDDEN.some((s) => overlaps(s, capsule(CX + barn.length / 2 - 0.15, 0, CZ)))).toBe(false)
    expect(BARN_HIDDEN.some((s) => overlaps(s, capsule(CX + 3, 0, CZ - barn.width / 2 + 0.15)))).toBe(false)
    expect(BARN_HIDDEN.some((s) => overlaps(s, capsule(CX, 0, CZ - barn.width / 2 + 0.15)))).toBe(true)
  })

  it('climbs the stair to the loft in steps of at most 0.2 m, with headroom on the loft', () => {
    const { x0, z } = barn.stairs
    let y = 0
    for (let x = x0 - 0.5; x < barn.loft.x0 + 2; x += 0.1) {
      const next = topAt(BARN_HIDDEN, CX + x, CZ + z, y + 0.21)
      expect(next - y).toBeLessThanOrEqual(0.2 + 1e-6)
      y = Math.max(y, next)
    }
    expect(y).toBeCloseTo(barn.loft.top, 5)
    // the middle of the loft and the hay door are clear to stand in
    expect(BARN_HIDDEN.some((s) => overlaps(s, capsule(CX + 3, barn.loft.top + 0.01, CZ)))).toBe(false)
    expect(BARN_HIDDEN.some((s) => overlaps(s, capsule(CX + barn.length / 2 - 0.7, barn.loft.top + 0.01, CZ)))).toBe(false)
    // the hay door's sill is one 0.2 m step up from the loft floor, then open to the sky
    expect(topAt(BARN_HIDDEN, CX + barn.length / 2 - 0.15, CZ, 4)).toBeCloseTo(3.6, 5)
    expect(BARN_HIDDEN.some((s) => overlaps(s, capsule(CX + barn.length / 2 - 0.15, 3.61, CZ)))).toBe(false)
  })

  it('keeps the bales clear of the walls, and stacks every ground bale as cover too tall to step on', () => {
    expect(BARN_BALES.every((b) => !BARN_HIDDEN.some((s) => overlaps(s, b)))).toBe(true)
    const ground = BARN_BALES.filter((b) => b.pos[1] < 0.3)
    const stacked = (b: Solid) => BARN_BALES.some((o) => o !== b && Math.abs(o.pos[0] - b.pos[0]) < 0.01 && Math.abs(o.pos[2] - b.pos[2]) < 0.01)
    expect(ground.every(stacked)).toBe(true)
  })
})

describe('bank vault', () => {
  const bank = TOWN_BUILDINGS.find((b) => b.name === 'BANK')!
  const { solids, piece } = vaultParts(bank.def, bank.front)

  it('stands inside the bank and is part of the town', () => {
    const d = bank.def
    expect(Math.abs(piece.pos[0] - d.x)).toBeLessThan(d.w / 2)
    expect(Math.abs(piece.pos[2] - d.z)).toBeLessThan(d.d / 2)
    expect(TOWN_SOLIDS.some((s) => s.pos.every((v, i) => v === solids[0].pos[i]))).toBe(true)
  })

  it('walks in through the round door to a clear floor inside', () => {
    // this bank faces east (+x); the kit's +x runs to world -z, so the opening sits at z = centre - door.x
    const z = piece.pos[2] - vault.door.x
    for (let x = piece.pos[0] + 2.4; x > piece.pos[0] - 0.4; x -= 0.1) {
      const body = { pos: [x, vault.door.clear[1] + 0.95, z] as Vec3, size: [0.6, 1.8, 0.6] as Vec3 }
      expect(solids.some((s) => overlaps(s, body)), `x ${x.toFixed(1)}`).toBe(false)
    }
  })
})
