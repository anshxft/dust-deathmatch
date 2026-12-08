import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HANDOVER, lensFov, lensRadius, LENS_SIZE, RAISE_SEC, risen, scopePose, stepRaise } from './scopeView'

describe('scope view', () => {
  it('raises and lowers in 0.16 s, over several frames even when one is slow', () => {
    expect(RAISE_SEC).toBe(0.16)
    expect(stepRaise(0, true, 0.04)).toBeCloseTo(0.25)
    expect(stepRaise(0, true, 0.5)).toBeLessThan(0.5)
    expect(risen(HANDOVER)).toBeCloseTo(0)
    expect(risen(1)).toBe(1)
  })

  it('ends dead centre at full size, so the lens centre is the point of aim', () => {
    const end = scopePose(1, 100)
    expect([end.x, end.y, end.scale]).toEqual([0, 0, 1])
    expect(scopePose(HANDOVER, 100).y).toBeGreaterThan(100)
  })

  it('shows things in the lens exactly `mag` times bigger than outside it', () => {
    const [h, diameter, mag] = [390, 202, 3]
    const main = new THREE.PerspectiveCamera(75, 844 / h)
    const lens = new THREE.PerspectiveCamera(lensFov(75, mag, diameter, h), 1)
    for (const cam of [main, lens]) cam.updateMatrixWorld()
    const p = new THREE.Vector3(0, 0.4, -20)
    const outsidePx = p.clone().project(main).y * (h / 2)
    const lensPx = p.clone().project(lens).y * (diameter / 2)
    expect(lensPx / outsidePx).toBeCloseTo(mag)
  })

  it('keeps the lens on screen in both orientations', () => {
    for (const [w, h] of [[844, 390], [390, 844], [1920, 1080]]) {
      for (const optic of Object.keys(LENS_SIZE) as Array<keyof typeof LENS_SIZE>) expect(lensRadius(w, h, optic) * 1.3 * 2).toBeLessThanOrEqual(Math.min(w, h))
      expect(lensRadius(w, h, 'sniper')).toBeGreaterThan(lensRadius(w, h, '4x'))
    }
  })
})
