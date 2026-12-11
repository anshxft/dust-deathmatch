import { describe, expect, it } from 'vitest'
import { CONTROL_IDS, CONTROL_PX, DEFAULT_LAYOUT, sanitizeLayout, TOP_SAFE, type ControlId } from './touchLayout'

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

/** Landscape phones, as the safe box the controls are laid out in (screen minus notch and home-bar insets). */
const PHONES = [
  { name: 'iPhone Pro Max', w: 956 - 124, h: 440 - 21 },
  { name: 'iPhone 15', w: 852 - 118, h: 393 - 21 },
  { name: 'iPhone SE', w: 667, h: 375 },
  { name: 'Android 20:9', w: 915, h: 412 },
]
const MARGIN = 4
/** the phone minimap in the top-left corner (index.css: 184 px canvas at half size, 8 px in) */
const RADAR = { l: 0, r: 104, t: 0, b: 104 }

describe('default layout', () => {
  for (const phone of PHONES) {
    it(`has no overlapping controls on ${phone.name}`, () => {
      const box = (id: ControlId) => {
        const p = DEFAULT_LAYOUT[id]
        const { w, h } = CONTROL_PX[id]
        const cx = (p.x / 100) * phone.w
        const cy = (p.y / 100) * phone.h
        return { l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 }
      }
      for (const a of CONTROL_IDS) {
        const A = box(a)
        expect(A.l, `${a} off the left edge`).toBeGreaterThanOrEqual(0)
        expect(A.r, `${a} off the right edge`).toBeLessThanOrEqual(phone.w)
        expect(A.b, `${a} off the bottom edge`).toBeLessThanOrEqual(phone.h)
        const clearOfRadar = A.l >= RADAR.r || A.t >= RADAR.b
        expect(clearOfRadar, `${a} sits on the minimap`).toBe(true)
        for (const b of CONTROL_IDS) {
          if (a >= b) continue
          const B = box(b)
          const apart = A.r + MARGIN <= B.l || B.r + MARGIN <= A.l || A.b + MARGIN <= B.t || B.b + MARGIN <= A.t
          expect(apart, `${a} overlaps ${b}`).toBe(true)
        }
      }
    })
  }
})
