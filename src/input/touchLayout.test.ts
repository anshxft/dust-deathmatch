import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, sanitizeLayout, TOP_SAFE } from './touchLayout'

describe('sanitizeLayout', () => {
  it('fills missing controls with defaults', () => {
    expect(sanitizeLayout(null)).toEqual(DEFAULT_LAYOUT)
    expect(sanitizeLayout({ fire: { x: 70 } }).fire).toEqual({ ...DEFAULT_LAYOUT.fire, x: 70 })
  })
  it('keeps every control on screen and within the size range', () => {
    const l = sanitizeLayout({ jump: { x: -50, y: 400, s: 9 }, aim: { x: 'a', s: 0.1 } })
    expect(l.jump).toEqual({ x: 2, y: 98, s: 1.8 })
    expect(l.aim.x).toBe(DEFAULT_LAYOUT.aim.x)
    expect(l.aim.s).toBe(0.6)
  })
  it('keeps controls out of the top strip iPhone Safari swallows taps in', () => {
    expect(sanitizeLayout({ pause: { y: 3 } }).pause.y).toBe(TOP_SAFE)
    for (const p of Object.values(DEFAULT_LAYOUT)) expect(p.y).toBeGreaterThanOrEqual(TOP_SAFE)
  })
})
