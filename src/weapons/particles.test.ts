import { beforeEach, describe, expect, it } from 'vitest'
import { clearParticles, explosion, glow, impact, impactFor, Pool, soft } from './particles'

describe('particle pool', () => {
  it('expires particles after their life', () => {
    const p = new Pool(4)
    p.spawn({ pos: [0, 1, 0], vel: [0, 0, 0], from: [1, 1, 1], size: 1, life: 0.5 })
    expect(p.step(0.2)).toBe(1)
    expect(p.step(0.4)).toBe(0)
  })

  it('reuses the oldest slot when full', () => {
    const p = new Pool(2)
    for (let i = 0; i < 3; i += 1) p.spawn({ pos: [i, 1, 0], vel: [0, 0, 0], from: [1, 1, 1], size: 1, life: 1 })
    expect(p.pos[0]).toBe(2)
    expect(p.step(0.01)).toBe(2)
  })

  it('bouncing debris never sinks below the ground', () => {
    const p = new Pool(1)
    p.spawn({ pos: [0, 0.5, 0], vel: [1, -5, 0], from: [1, 1, 1], size: 0.05, life: 3, gravity: 9.8, bounce: true })
    for (let i = 0; i < 100; i += 1) {
      p.step(0.02)
      expect(p.pos[1]).toBeGreaterThanOrEqual(0.0199) // float32
    }
  })
})

describe('effects', () => {
  beforeEach(clearParticles)

  it('maps surfaces to impacts', () => {
    expect(impactFor('metal')).toBe('metal')
    expect(impactFor('planks')).toBe('wood')
    expect(impactFor('plaster')).toBe('stone')
    expect(impactFor(undefined)).toBe('dust')
  })

  it('metal hits spark, sand hits do not', () => {
    impact('dust', [0, 0, 0])
    expect(glow.step(0.001)).toBe(0)
    impact('metal', [0, 1, 0], [1, 0, 0])
    expect(glow.step(0.001)).toBeGreaterThan(0)
  })

  it('an explosion fits in the pools and leaves smoke after the fire is gone', () => {
    explosion([0, 0, 0])
    expect(glow.step(0.001)).toBeLessThanOrEqual(glow.cap)
    for (let t = 0; t < 1.5; t += 0.05) {
      glow.step(0.05)
      soft.step(0.05)
    }
    expect(glow.alive).toBe(0)
    expect(soft.alive).toBeGreaterThan(0)
  })
})
