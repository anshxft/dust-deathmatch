import { describe, expect, it } from 'vitest'
import { toRadar } from './radarMath'

const close = (a: [number, number] | null, b: [number, number]) => {
  expect(a).not.toBeNull()
  expect(a![0]).toBeCloseTo(b[0])
  expect(a![1]).toBeCloseTo(b[1])
}

describe('toRadar', () => {
  it('puts things ahead at the top, right on the right (looking -Z)', () => {
    close(toRadar(0, -10, 0, -1, 20, 100), [0, -50])
    close(toRadar(10, 0, 0, -1, 20, 100), [50, 0])
  })

  it('rotates with the look direction (looking +X)', () => {
    close(toRadar(10, 0, 1, 0, 20, 100), [0, -50])
    close(toRadar(0, 10, 1, 0, 20, 100), [50, 0])
  })

  it('hides or clamps far points', () => {
    expect(toRadar(0, -50, 0, -1, 20, 100)).toBeNull()
    close(toRadar(0, -50, 0, -1, 20, 100, true), [0, -100])
  })
})
