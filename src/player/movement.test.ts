import { describe, expect, it } from 'vitest'
import { MOVE, nextVelocity } from './movement'

const speed = (v: [number, number]) => Math.hypot(v[0], v[1])
function run(v: [number, number], wish: [number, number], ground: boolean, secs: number, max = MOVE.runSpeed) {
  for (let t = 0; t < secs; t += 1 / 120) v = nextVelocity(v, wish, ground, max, 1 / 120)
  return v
}

describe('nextVelocity', () => {
  it('reaches run speed within 0.5s on ground', () => {
    expect(speed(run([0, 0], [0, 1], true, 0.5))).toBeCloseTo(MOVE.runSpeed, 1)
  })
  it('never exceeds max speed', () => {
    expect(speed(run([0, 0], [0.7071, 0.7071], true, 2))).toBeLessThanOrEqual(MOVE.runSpeed + 1e-6)
  })
  it('stops within 0.3s with no input on ground', () => {
    expect(speed(run([MOVE.runSpeed, 0], [0, 0], true, 0.3))).toBeLessThan(0.1)
  })
  it('air control is much weaker than ground control', () => {
    const ground = speed(run([0, 0], [0, 1], true, 0.1))
    const air = speed(run([0, 0], [0, 1], false, 0.1))
    expect(air).toBeLessThan(ground / 3)
  })

  it('counter-strafing stops faster than releasing the key', () => {
    const v: [number, number] = [MOVE.runSpeed, 0]
    const released = nextVelocity(v, [0, 0], true, MOVE.runSpeed, 0.05)[0]
    const countered = nextVelocity(v, [-1, 0], true, MOVE.runSpeed, 0.05)[0]
    expect(countered).toBeLessThan(released)
  })
})
