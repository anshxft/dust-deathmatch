import { describe, expect, it } from 'vitest'
import { aimSlowdown, frictionFor, MAX_RANGE, STRENGTH } from './aimAssist'

const eye = { x: 0, y: 1.6, z: 0 }
const fwd = { x: 0, y: 0, z: -1 }
const seen = () => true

describe('aim friction', () => {
  it('slows turning most when dead on a body, and not at all well off it', () => {
    expect(frictionFor(0, 15, 0.35)).toBeCloseTo(0.65, 5)
    expect(frictionFor(0.3, 15, 0.35)).toBe(1)
  })

  it('fades in smoothly as the crosshair approaches (no step the player could feel)', () => {
    let prev = 1
    for (let a = 0.2; a >= 0; a -= 0.002) {
      const f = frictionFor(a, 15, 0.35)
      expect(f).toBeLessThanOrEqual(prev + 1e-9)
      expect(prev - f).toBeLessThan(0.02)
      prev = f
    }
  })

  it('is off past the range limit', () => {
    expect(frictionFor(0, MAX_RANGE + 1, 0.35)).toBe(1)
  })

  it('needs line of sight: an enemy behind a wall gives nothing away', () => {
    const enemy = { x: 0, y: 1.3, z: -12 }
    expect(aimSlowdown(eye, fwd, [enemy], STRENGTH.touch, seen)).toBeLessThan(0.75)
    expect(aimSlowdown(eye, fwd, [enemy], STRENGTH.touch, () => false)).toBe(1)
  })

  it('ignores enemies far off to the side or behind', () => {
    expect(aimSlowdown(eye, fwd, [{ x: 10, y: 1.3, z: -2 }, { x: 0, y: 1.3, z: 8 }], STRENGTH.touch, seen)).toBe(1)
  })

  it('is gentler for a mouse than for a thumb', () => {
    const enemy = { x: 0, y: 1.4, z: -10 }
    expect(aimSlowdown(eye, fwd, [enemy], STRENGTH.mouse, seen)).toBeGreaterThan(aimSlowdown(eye, fwd, [enemy], STRENGTH.touch, seen))
  })
})
