import { CHAIN_API } from './api'
import type { DecryptStep } from '../ui/zamaSteps'
import { decryptMine } from './fheDecrypt'
import { getPlayer, type Player } from './identity'
import { ACTION_CRATE, ACTION_DAILY, actionDigest } from './vaultDigest'

/**
 * Lobby rewards backed by the DustVault contract (daily login, encrypted coins, vault crates).
 * The player signs every action with their own key; the game server only relays it and pays the gas.
 * Coins are encrypted to the player alone and decrypted here, in the browser, with Zama user decryption.
 */

export type VaultState = {
  exists: boolean
  streak: number
  lastDay: number
  today: number
  canClaim: boolean
  nonce: string
  balanceHandle: string
  lastDailyHandle: string
}
export type DailyJob = { status: 'pending' | 'done' | 'error' | 'unknown'; streak?: number; tx?: string; error?: string }
export type VaultCrateJob = {
  status: 'pending' | 'done' | 'error' | 'unknown'
  key?: string
  result?: number
  tier?: number
  openTx?: string
  revealTx?: string
  error?: string
}
type VaultInfo = { vault: string | null; vaultVersion?: number; chainId?: number; lowBalance?: boolean }

export const CRATE_PRICE = 50
export const STREAK_CAP = 7
/** How long a signed request stays valid: enough for a slow relay, short enough that a leaked one goes stale. */
const SIGNED_FOR_SEC = 600

/** What a revealed vault crate gives you at the start of your next match. */
export const VAULT_PERKS: Record<number, { name: string; detail: string; color: string }> = {
  1: { name: 'Common', detail: '+25 armor next match', color: '#e8e2d4' },
  2: { name: 'Rare', detail: 'Helmet next match', color: '#6fb3ff' },
  3: { name: 'Epic', detail: 'Helmet + 50 armor next match', color: '#c07bff' },
  4: { name: 'Legendary', detail: 'Helmet + 75 armor + 1.25x damage for 60 s', color: '#e8b04a' },
  5: { name: 'Not enough coins', detail: 'Nothing was spent', color: '#9a8f80' },
}

const PERK_KEY = 'dust-next-perk-v1'

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

async function call<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${CHAIN_API}${path}`, { ...init, signal: ctrl.signal, headers: { 'content-type': 'application/json' } })
    const body = (await res.json()) as T & { error?: string }
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    return body
  } finally {
    clearTimeout(timer)
  }
}

const POLL_MS = 2500
const POLL_LIMIT = 80
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function poll<T extends { status: string; error?: string }>(get: () => Promise<T>): Promise<T> {
  for (let i = 0; i < POLL_LIMIT; i += 1) {
    const job = await get()
    if (job.status === 'done') return job
    if (job.status === 'error') throw new Error(job.error ?? 'chain error')
    await sleep(POLL_MS)
  }
  throw new Error('timed out waiting for the chain')
}

let info: Promise<VaultInfo> | null = null
/** Vault address and chain from the server (cached; retried after a failure). */
function vaultInfo(): Promise<VaultInfo> {
  info ??= call<VaultInfo>('/health', undefined, 8000).catch((e: unknown) => {
    info = null
    throw e
  })
  return info
}

async function vaultAddress(): Promise<{ address: string; chainId: number }> {
  const v = await vaultInfo()
  if (!v.vault) throw new Error('vault contract not deployed')
  if (v.vaultVersion !== 2) throw new Error('the chain server runs an old vault; restart it after deploying DustVault v2')
  return { address: v.vault, chainId: v.chainId ?? 11155111 }
}

/** Sign one vault action for the player's current nonce. */
async function signed(player: Player, action: string) {
  const { address, chainId } = await vaultAddress()
  const state = await call<VaultState>(`/vault/${player.address}`)
  const deadline = Math.floor(Date.now() / 1000) + SIGNED_FOR_SEC
  const signature = await player.signer.signMessage(actionDigest(action, address, chainId, player.address, BigInt(state.nonce), deadline))
  return { player: player.address, deadline, signature }
}

export const vault = {
  player: getPlayer,
  /** Is the sponsor wallet low on test ETH? (shown as a warning instead of a cryptic failure) */
  sponsorLow: async () => (await vaultInfo()).lowBalance === true,
  state: async (player: Player) => {
    await vaultAddress() // fail early and clearly when the server runs an old vault
    return call<VaultState>(`/vault/${player.address}`)
  },
  /** The player's own coins and last daily amount, decrypted in this browser. */
  myCoins: async (player: Player, s: VaultState, onStep?: (step: DecryptStep) => void): Promise<{ coins: number; lastDaily: number }> => {
    const { address } = await vaultAddress()
    const [coins, lastDaily] = await decryptMine(player, address, [s.balanceHandle, s.lastDailyHandle], true, onStep)
    return { coins: Number(coins), lastDaily: Number(lastDaily) }
  },
  claimDaily: async (player: Player, onSent?: () => void) => {
    await call<DailyJob>('/vault/daily', { method: 'POST', body: JSON.stringify(await signed(player, ACTION_DAILY)) })
    onSent?.()
    return poll(() => call<DailyJob>(`/vault/daily/${player.address}`))
  },
  openCrate: async (player: Player, onSent?: () => void) => {
    const started = await call<VaultCrateJob>('/vault/crate', { method: 'POST', body: JSON.stringify(await signed(player, ACTION_CRATE)) })
    if (!started.key) throw new Error('no crate job key')
    onSent?.()
    return poll(() => call<VaultCrateJob>(`/vault/crate/${started.key}`))
  },
}

/** The perk waiting for the next match (tier 1-4), or null. */
export function pendingPerk(): number | null {
  const v = Number(storage()?.getItem(PERK_KEY))
  return v >= 1 && v <= 4 ? v : null
}

/** Keep the best perk won so far until a match uses it. */
export function savePerk(tier: number): void {
  if (tier < 1 || tier > 4) return
  const current = pendingPerk() ?? 0
  if (tier > current) storage()?.setItem(PERK_KEY, String(tier))
}

export function consumePerk(): number | null {
  const tier = pendingPerk()
  storage()?.removeItem(PERK_KEY)
  return tier
}
