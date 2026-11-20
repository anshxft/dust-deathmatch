import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, sanitizeLayout } from './touchLayout'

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
})
