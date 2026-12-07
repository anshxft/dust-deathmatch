import { describe, expect, it } from 'vitest'
import { TOWN_SOLIDS } from '../map/town'
import { SCOPE_FITS, SCOPE_FOV, SCOPE_MOUNT, SCOPE_SPOTS, scopeTarget } from './scopes'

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

  it('zooms about two and four times', () => {
    expect(SCOPE_FOV).toEqual({ '2x': 42, '4x': 22 })
  })

  it('lies on open floor inside six houses', () => {
    expect(SCOPE_SPOTS).toHaveLength(6)
    for (const { pos } of SCOPE_SPOTS) {
      const inside = TOWN_SOLIDS.filter((s) => Math.abs(s.pos[0] - pos[0]) < s.size[0] / 2 && Math.abs(s.pos[2] - pos[2]) < s.size[2] / 2 && s.pos[1] - s.size[1] / 2 < 0.5 && s.pos[1] + s.size[1] / 2 > 0.1)
      expect(inside, pos.join()).toEqual([])
    }
  })
})
