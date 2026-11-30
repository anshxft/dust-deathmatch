import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildRoof } from './roofGeometry'

const roof = { pos: [10, 3.5, -4] as [number, number, number], w: 8.6, d: 12.6, rise: 1.8, alongX: false }

const box = (gs: THREE.BufferGeometry[]) => gs.reduce((b, g) => (g.computeBoundingBox(), b.union(g.boundingBox!)), new THREE.Box3())

describe('buildRoof', () => {
  it('slopes rise to the ridge cap over the centre and reach the eaves', () => {
    const { tin } = buildRoof(roof)
    const b = box(tin)
    expect(b.max.y).toBeCloseTo(roof.pos[1] + roof.rise + 0.03, 2)
    expect(b.min.x).toBeLessThan(roof.pos[0] - roof.w / 2 + 0.05)
    expect(b.max.x).toBeGreaterThan(roof.pos[0] + roof.w / 2 - 0.05)
  })

  it('every tin face is wound outward (the top skins face the sky)', () => {
    const [left] = buildRoof(roof).tin
    const n = left.attributes.normal
    let up = 0
    for (let i = 0; i < n.count; i += 1) if (n.getY(i) > 0.5) up += 1
    // top skin: 6 of the 36 vertices face up; the bottom skin faces down
    expect(up).toBe(6)
  })

  it('gable ends sit in the end walls, under the slopes', () => {
    const { gable } = buildRoof(roof)
    const b = box(gable)
    expect(b.max.z).toBeLessThanOrEqual(roof.pos[2] + roof.d / 2 - 0.3 + 0.031)
    expect(b.max.y).toBeLessThan(roof.pos[1] + roof.rise)
  })

  it('a roof along x is the same roof turned a quarter', () => {
    const b = box(buildRoof({ ...roof, alongX: true }).tin)
    expect(b.max.z - b.min.z).toBeCloseTo(roof.w, 1)
  })
})
