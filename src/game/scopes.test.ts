import { describe, expect, it } from 'vitest'
import { TOWN_SOLIDS } from '../map/town'
import { SCOPE_FITS, SCOPE_MOUNT, SCOPE_SPOTS, SCOPE_ZOOM, scopeTarget, zoomFov } from './scopes'

describe('scopes', () => {
  it('never clamps a scope on a handgun, and a 4x only on the rifle', () => {
    expect(SCOPE_FITS.pistol).toEqual([])
    expect(SCOPE_FITS.heavy).toEqual([])
    expect(scopeTarget('4x', 'pistol', ['smg', 'pistol', 'sniper'], {})).toBeNull()
    for (const [id, kinds] of Object.entries(SCOPE_FITS)) expect(!!SCOPE_MOUNT[id as keyof typeof SCOPE_MOUNT], id).toBe(kinds.length > 0)
  })

  it('goes on the gun in hand, else on another carried gun that takes it', () => {
    expect(scopeTarget('2x', 'rifle', ['rifle', 'pistol'], {})).toBe('rifle')
    expect(scopeTarget('2x', 'pistol', ['rifle', 'pistol'], {})).toBe('rifle')
    expect(scopeTarget('2x', 'rifle', ['rifle'], { rifle: '2x' })).toBeNull()
  })

  it('magnifies three times on the sniper, two and four times on the scopes, barely on the red dot', () => {
    expect(SCOPE_ZOOM).toEqual({ sniper: 3, red: 1.25, '2x': 2, '4x': 4 })
    expect(Math.round(zoomFov(2))).toBe(42)
  })

  it('lies on open floor inside six houses', () => {
    expect(SCOPE_SPOTS).toHaveLength(6)
    for (const { pos } of SCOPE_SPOTS) {
      const inside = TOWN_SOLIDS.filter((s) => Math.abs(s.pos[0] - pos[0]) < s.size[0] / 2 && Math.abs(s.pos[2] - pos[2]) < s.size[2] / 2 && s.pos[1] - s.size[1] / 2 < 0.5 && s.pos[1] + s.size[1] / 2 > 0.1)
      expect(inside, pos.join()).toEqual([])
    }
  })
})
