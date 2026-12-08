import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { zoomFov } from '../game/scopes'
import { HANDOVER, lensRadius, LENS_SIZE, RAISE_SEC, risen, scopePose, stepRaise } from './scopeView'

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

  it('shows the whole scoped view exactly `mag` times bigger than the unscoped one', () => {
    const mag = 3
    const hip = new THREE.PerspectiveCamera(75, 844 / 390)
    const scoped = new THREE.PerspectiveCamera(zoomFov(mag), 844 / 390)
    for (const cam of [hip, scoped]) cam.updateMatrixWorld()
    const p = new THREE.Vector3(0, 0.4, -20)
    expect(p.clone().project(scoped).y / p.clone().project(hip).y).toBeCloseTo(mag)
  })

  it('keeps the lens on screen in both orientations', () => {
    for (const [w, h] of [[844, 390], [390, 844], [1920, 1080]]) {
      for (const optic of Object.keys(LENS_SIZE) as Array<keyof typeof LENS_SIZE>) expect(lensRadius(w, h, optic) * 1.3 * 2).toBeLessThanOrEqual(Math.min(w, h))
      expect(lensRadius(w, h, 'sniper')).toBeGreaterThan(lensRadius(w, h, '4x'))
    }
  })
})
