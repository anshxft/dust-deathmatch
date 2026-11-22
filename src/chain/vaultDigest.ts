import { AbiCoder, getBytes, id, keccak256 } from 'ethers'

/** Action tags, identical to DustVault.ACTION_DAILY / ACTION_CRATE. */
export const ACTION_DAILY = id('DustVault.claimDaily')
export const ACTION_CRATE = id('DustVault.openCrate')

/**
 * The 32 bytes a player signs (personal_sign) to authorise one vault action.
 * Must match DustVault.actionDigest(action, player, nonce, deadline) exactly; contracts/test/DustVault.ts checks it.
 */
export function actionDigest(action: string, vault: string, chainId: bigint | number, player: string, nonce: bigint | number, deadline: bigint | number): Uint8Array {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ['bytes32', 'address', 'uint256', 'address', 'uint256', 'uint256'],
    [action, vault, chainId, player, nonce, deadline],
  )
  return getBytes(keccak256(encoded))
}
