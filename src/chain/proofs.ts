import { Contract, JsonRpcProvider, Wallet } from 'ethers'
import { arenaInfo } from './arena'
import { decryptMine, SEPOLIA_RPC } from './fheDecrypt'
import type { Player } from './identity'

/**
 * Two things a player can check for themselves, without trusting the game server:
 *   - {verifyCrates} reads the chain directly and reports which crate rolls have a KMS proof accepted on-chain.
 *   - {peekAsStranger} tries to decrypt a value with a key that does not own it, and reports Zama's refusal.
 */

const ABI = [
  'function openedCrates(address player, uint256 matchId) view returns (uint16)',
  'function getCrate(address player, uint256 matchId, uint256 index) view returns (tuple(bytes32 roll, bytes32 coins, bool revealed, uint8 tier))',
]
const MAX_CRATES = 16

export type CrateProof = { index: number; revealed: boolean; tier: number }

export async function verifyCrates(player: string, matchId: string): Promise<CrateProof[]> {
  const { arena } = await arenaInfo()
  const contract = new Contract(arena, ABI, new JsonRpcProvider(SEPOLIA_RPC))
  const mask = Number(await contract.openedCrates(player, matchId))
  const opened = Array.from({ length: MAX_CRATES }, (_, i) => i).filter((i) => mask & (1 << i))
  return Promise.all(
    opened.map(async (index) => {
      const crate = await contract.getCrate(player, matchId, index)
      return { index, revealed: Boolean(crate.revealed), tier: Number(crate.tier) }
    }),
  )
}

/** The relayer refuses a key that is not on the value's access list; anything else is a real failure. */
export const isRefusal = (message: string) => /not (authorized|allowed)/i.test(message)

/** Returns the refusal text. Throws if the attempt failed for another reason, or (never expected) succeeded. */
export async function peekAsStranger(handle: string): Promise<{ stranger: string; refusal: string }> {
  const { coin } = await arenaInfo()
  const wallet = Wallet.createRandom()
  const stranger: Player = { kind: 'guest', address: wallet.address, signer: wallet }
  try {
    await decryptMine(stranger, coin, [handle], false)
  } catch (e) {
    const message = String((e as Error)?.message ?? e)
    if (isRefusal(message)) return { stranger: wallet.address, refusal: message }
    throw e
  }
  throw new Error('a stranger could read this value')
}
