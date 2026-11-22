import { hexlify } from 'ethers'
import { describe, expect, it } from 'vitest'
import { ACTION_CRATE, actionDigest } from './vaultDigest'

describe('actionDigest', () => {
  it('matches DustVault.actionDigest byte for byte (golden vector from contracts/test/DustVault.ts)', () => {
    const digest = actionDigest(ACTION_CRATE, '0x00000000000000000000000000000000000d0575', 31337, '0x1111111111111111111111111111111111111111', 7n, 1_900_000_000n)
    expect(hexlify(digest)).toBe('0xfd56e6a749aa8b6b93318958d8e0e1b2a1e96e057758e8da2e3550a0616da67d')
  })
})
