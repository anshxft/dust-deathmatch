import { describe, expect, it } from 'vitest'
import { findVault, VAULTS, type Vault } from './vaults'

const wall: Vault = { x: 0, z: 0, nx: 0, nz: 1, sill: 1 } // window in a wall along x, outside is +z

describe('findVault', () => {
  it('town has ground-floor windows to climb through', () => expect(VAULTS.length).toBeGreaterThan(10))
  it('vaults from outside to 1 m inside when facing the window', () => {
    expect(findVault(0.1, 0.8, 0, -1, [wall])?.to).toEqual([0, -1])
  })
  it('works from inside too', () => {
    expect(findVault(0, -0.8, 0, 1, [wall])?.to).toEqual([0, 1])
  })
  it('needs you to look at the window and stand next to it', () => {
    expect(findVault(0, 0.8, 0, 1, [wall])).toBeNull()
    expect(findVault(0, 3, 0, -1, [wall])).toBeNull()
    expect(findVault(2, 0.8, 0, -1, [wall])).toBeNull()
  })
})
