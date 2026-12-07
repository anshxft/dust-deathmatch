import { describe, expect, it } from 'vitest'
import { roadAlpha } from './road'

describe('roadAlpha', () => {
  it('is clear at both edges and solid down the middle, with no hard step in between', () => {
    for (let v = 0.05; v < 0.95; v += 0.013) {
      expect(roadAlpha(0, v)).toBe(0)
      expect(roadAlpha(1, v)).toBe(0)
      expect(roadAlpha(0.5, v)).toBeGreaterThan(0.55)
      expect(roadAlpha(0.5 + 1.3 / 16, v)).toBeGreaterThan(roadAlpha(0.5, v)) // the rut shows
      for (let u = 0; u < 1; u += 1 / 64) expect(Math.abs(roadAlpha(u + 1 / 64, v) - roadAlpha(u, v))).toBeLessThan(0.2)
    }
  })
})
