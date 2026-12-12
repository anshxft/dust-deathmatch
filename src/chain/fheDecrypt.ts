import type { FhevmInstance } from '@zama-fhe/relayer-sdk/web'
import type { DecryptStep } from '../ui/zamaSteps'
import { signTyped, type Player } from './identity'

/**
 * Zama user decryption in the player's own browser: the KMS re-encrypts the player's ciphertexts to a throw-away key
 * made here, after the player signs a permit. Nobody else (not the game server) ever sees the clear coins.
 * The SDK and its WebAssembly (~5 MB) load only the first time the vault needs it.
 */

export const SEPOLIA_RPC = 'https://ethereum-sepolia-rpc.publicnode.com'
/** How long one signed permit stays valid; reused from storage so a wallet is not asked to sign on every refresh. */
const PERMIT_DAYS = 1
const PERMIT_KEY = 'dust-decrypt-permit-v1'

type Permit = { address: string; contract: string; publicKey: string; privateKey: string; signature: string; start: number; days: number }

let instance: Promise<FhevmInstance> | null = null

function sdk(): Promise<FhevmInstance> {
  instance ??= (async () => {
    const { initSDK, createInstance, SepoliaConfig } = await import('@zama-fhe/relayer-sdk/web')
    await initSDK()
    return createInstance({ ...SepoliaConfig, network: SEPOLIA_RPC })
  })().catch((e: unknown) => {
    instance = null // let the next attempt retry the download
    throw e
  })
  return instance
}

const permitSlot = (address: string, contract: string) => `${PERMIT_KEY}:${contract}:${address}`

function loadPermit(address: string, contract: string): Permit | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(permitSlot(address, contract)) ?? 'null') as Permit | null
    const fresh = p && p.address === address && p.contract === contract && Date.now() / 1000 < p.start + p.days * 86400 - 600
    return fresh ? p : null
  } catch {
    return null
  }
}

function savePermit(p: Permit) {
  try {
    window.localStorage.setItem(permitSlot(p.address, p.contract), JSON.stringify(p))
  } catch {
    // storage blocked: the permit still works for this page
  }
}

async function permitFor(fhe: FhevmInstance, player: Player, contract: string, remember: boolean): Promise<Permit> {
  const cached = loadPermit(player.address, contract)
  if (cached) return cached
  const { publicKey, privateKey } = fhe.generateKeypair()
  const start = Math.floor(Date.now() / 1000)
  const eip712 = fhe.createEIP712(publicKey, [contract], start, PERMIT_DAYS)
  // the SDK types the fields as a readonly tuple; ethers wants a plain mutable array of the same shape
  const types = { UserDecryptRequestVerification: [...eip712.types.UserDecryptRequestVerification] }
  const signature = await signTyped(player, eip712.domain, types, eip712.message as unknown as Record<string, unknown>)
  const permit: Permit = { address: player.address, contract, publicKey, privateKey, signature, start, days: PERMIT_DAYS }
  if (remember) savePermit(permit)
  return permit
}

/** Encrypt a number for `contract`, to be submitted by `sender` (the account that will send the transaction). */
export async function encryptAmount(contract: string, sender: string, amount: number): Promise<{ handle: Uint8Array; proof: Uint8Array }> {
  const input = (await sdk()).createEncryptedInput(contract, sender)
  const out = await input.add64(BigInt(amount)).encrypt()
  return { handle: out.handles[0], proof: out.inputProof }
}

/** Start downloading the Zama SDK early, so the first crate does not wait for it. */
export function preloadFhe(): void {
  void sdk().catch(() => undefined)
}

const ZERO = /^0x0+$/

/** Decrypt the player's own euint handles (zero handles read as 0 without a network call). `remember` keeps the permit. */
export async function decryptMine(player: Player, contract: string, handles: string[], remember = true, onStep?: (step: DecryptStep) => void): Promise<bigint[]> {
  const live = handles.filter((h) => !ZERO.test(h))
  if (!live.length) return handles.map(() => 0n)
  onStep?.('load')
  const fhe = await sdk()
  onStep?.('permit')
  const p = await permitFor(fhe, player, contract, remember)
  onStep?.('open')
  const out = await fhe.userDecrypt(
    live.map((handle) => ({ handle, contractAddress: contract })),
    p.privateKey,
    p.publicKey,
    p.signature.replace(/^0x/, ''),
    [contract],
    player.address,
    p.start,
    p.days,
  )
  const clear = out as Record<string, bigint | boolean | string>
  return handles.map((h) => (ZERO.test(h) ? 0n : BigInt(clear[h] as bigint)))
}
