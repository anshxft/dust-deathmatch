import { hexlify } from 'ethers'
import { describe, expect, it } from 'vitest'
import { ACTION_CRATE, arenaDigest } from './arena'

describe('arenaDigest', () => {
  // the same inputs and value are checked against the contract in contracts/test/DustArena.ts
  it('builds the message DustArena checks', () => {
    const digest = arenaDigest(ACTION_CRATE, '0x00000000000000000000000000000000000d0575', 31337, '0x1111111111111111111111111111111111111111', ['uint256', 'uint256'], [7, 3])
    expect(hexlify(digest)).toBe('0x47f2d4abb9b1946389c784288188715dd4326e3202c9740e28f1de0bb23edc77')
  })
})
