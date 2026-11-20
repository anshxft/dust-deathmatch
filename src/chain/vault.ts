import { CHAIN_API } from './api'

/** Lobby rewards backed by the DustVault contract (daily login, encrypted coins, vault crates). */

export type VaultState = { exists: boolean; streak: number; lastDay: number; today: number; canClaim: boolean; coins: number | null }
export type DailyJob = { status: 'pending' | 'done' | 'error' | 'unknown'; amount?: number; streak?: number; coins?: number | null; tx?: string; error?: string }
export type VaultCrateJob = {
  status: 'pending' | 'done' | 'error' | 'unknown'
  key?: string
  result?: number
  tier?: number
  coins?: number | null
  openTx?: string
  revealTx?: string
  error?: string
}

export const CRATE_PRICE = 50
export const STREAK_CAP = 7

/** What a revealed vault crate gives you at the start of your next match. */
export const VAULT_PERKS: Record<number, { name: string; detail: string; color: string }> = {
  1: { name: 'Common', detail: '+25 armor next match', color: '#e8e2d4' },
  2: { name: 'Rare', detail: 'Helmet next match', color: '#6fb3ff' },
  3: { name: 'Epic', detail: 'Helmet + 50 armor next match', color: '#c07bff' },
  4: { name: 'Legendary', detail: 'Helmet + 75 armor + 1.25x damage for 60 s', color: '#ffc94a' },
  5: { name: 'Not enough coins', detail: 'Nothing was spent', color: '#9a8f80' },
}

const SECRET_KEY = 'dust-player-secret-v1'
const PERK_KEY = 'dust-next-perk-v1'

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Opaque on-chain id: SHA-256 of a random secret that never leaves this browser. */
export async function playerId(): Promise<string> {
  const store = storage()
  let secret = store?.getItem(SECRET_KEY) ?? null
  if (!secret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    secret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    store?.setItem(SECRET_KEY, secret)
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return '0x' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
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

export const vault = {
  state: (id: string) => call<VaultState>(`/vault/${id}`),
  claimDaily: async (id: string) => {
    await call<DailyJob>('/vault/daily', { method: 'POST', body: JSON.stringify({ player: id }) })
    return poll(() => call<DailyJob>(`/vault/daily/${id}`))
  },
  openCrate: async (id: string) => {
    const started = await call<VaultCrateJob>('/vault/crate', { method: 'POST', body: JSON.stringify({ player: id }) })
    if (!started.key) throw new Error('no crate job key')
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
