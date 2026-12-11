import { describe, expect, it } from 'vitest'
import { easeAngle, lookAt } from './deathCam'

const dir = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) })

describe('death camera', () => {
  it('points at the killer on the ground plane', () => {
    for (const to of [{ x: 5, y: 0, z: 0 }, { x: -3, y: 0, z: 4 }, { x: 0, y: 0, z: -7 }, { x: 2, y: 0, z: 9 }]) {
      const { yaw } = lookAt({ x: 0, y: 0, z: 0 }, to)
      const d = dir(yaw)
      const len = Math.hypot(to.x, to.z)
      expect(d.x).toBeCloseTo(to.x / len, 6)
      expect(d.z).toBeCloseTo(to.z / len, 6)
    }
  })
  it('looks up at a killer standing over you', () => {
    expect(lookAt({ x: 0, y: 0.35, z: 0 }, { x: 0, y: 1.7, z: -3 }).pitch).toBeGreaterThan(0)
  })
  it('turns the short way round', () => {
    expect(easeAngle(3, -3, 1)).toBeCloseTo(3 + (2 * Math.PI - 6), 6)
    expect(easeAngle(0, 1, 0.5)).toBeCloseTo(0.5, 6)
  })
})
