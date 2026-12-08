import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HANDOVER, lensFov, lensRadius, RAISE_SEC, risen, stepRaise } from './scopeView'

describe('scope view', () => {
  it('raises and lowers in 0.2 s', () => {
    expect(RAISE_SEC).toBe(0.2)
    expect(stepRaise(0, true, 0.1)).toBeCloseTo(0.5)
    expect(stepRaise(1, false, 0.25)).toBe(0)
    expect(risen(HANDOVER)).toBe(0)
    expect(risen(1)).toBe(1)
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
      expect(lensRadius(w, h) * 1.5 * 2).toBeLessThanOrEqual(Math.min(w, h))
    }
  })
})
