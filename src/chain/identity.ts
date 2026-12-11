import { BrowserProvider, Wallet, type Eip1193Provider, type Signer, type TypedDataDomain, type TypedDataField } from 'ethers'

/**
 * Who the player is on-chain. Either a real wallet (MetaMask etc.) or a guest key the game makes and keeps in this
 * browser. Both are ordinary Ethereum keys: they sign vault actions and the Zama decryption permit, so only the
 * player can spend or read their own coins. The guest key never leaves the browser.
 */
export type PlayerKind = 'guest' | 'wallet'
export type Player = {
  kind: PlayerKind
  address: string
  signer: Signer
}

const GUEST_KEY = 'dust-player-key-v2'
const KIND_KEY = 'dust-player-kind-v2'
export const SEPOLIA_CHAIN_ID = 11155111
const SEPOLIA_HEX = '0xaa36a7'

type Injected = Eip1193Provider & { on?: (event: string, fn: (...args: unknown[]) => void) => void }

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function injected(): Injected | null {
  return (window as unknown as { ethereum?: Injected }).ethereum ?? null
}

/** A browser wallet is available (MetaMask, Rabby, Coinbase extension, a wallet app's in-app browser...). */
export const hasWalletExtension = (): boolean => typeof window !== 'undefined' && injected() !== null

/** The browser's own key, made on first use. In-match rewards go here so nothing interrupts the game. */
export function guestPlayer(): Player {
  const store = storage()
  let key = store?.getItem(GUEST_KEY) ?? null
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    key = Wallet.createRandom().privateKey
    store?.setItem(GUEST_KEY, key)
  }
  const wallet = new Wallet(key)
  return { kind: 'guest', address: wallet.address, signer: wallet }
}

/** Ask the wallet for an account and switch it to Sepolia (it refuses to sign typed data for another chain). */
export async function connectWallet(): Promise<Player> {
  const eth = injected()
  if (!eth) throw new Error('No browser wallet found. Install MetaMask, or keep playing as a guest.')
  await eth.request({ method: 'eth_requestAccounts' })
  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: SEPOLIA_HEX }] })
  } catch {
    // the wallet may not know Sepolia yet or the user said no; signatures below say which chain they are for anyway
  }
  const signer = await new BrowserProvider(eth).getSigner()
  return { kind: 'wallet', address: await signer.getAddress(), signer }
}

let current: Player | null = null

/** The current player: the connected wallet if the player chose one before, else the guest key. */
export async function getPlayer(): Promise<Player> {
  if (current) return current
  if (storage()?.getItem(KIND_KEY) === 'wallet' && hasWalletExtension()) {
    try {
      const eth = injected()
      const accounts = (await eth?.request({ method: 'eth_accounts' })) as string[] | undefined
      if (accounts?.length) {
        current = await connectWallet()
        return current
      }
    } catch {
      // fall back to the guest key below
    }
  }
  current = guestPlayer()
  return current
}

export async function connectPlayerWallet(): Promise<Player> {
  current = await connectWallet()
  storage()?.setItem(KIND_KEY, 'wallet')
  return current
}

export function switchToGuest(): Player {
  current = guestPlayer()
  storage()?.setItem(KIND_KEY, 'guest')
  return current
}

/** Typed-data signing shared by both kinds (ethers Signer API). */
export const signTyped = (p: Player, domain: TypedDataDomain, types: Record<string, TypedDataField[]>, message: Record<string, unknown>) =>
  p.signer.signTypedData(domain, types, message)
