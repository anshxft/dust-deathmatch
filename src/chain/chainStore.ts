import { useSyncExternalStore } from 'react'
import { grantGunToPlayer, heal, refillAmmo, setDamageBuff } from '../game/effects'
import { api } from './api'
import { BOUNTY_ROUNDS, LOOT, ROLL_RANGE, tierOf, type Tier } from './rules'

export type CrateState = {
  status: 'closed' | 'opening' | 'open'
  tier?: Tier
  roll?: number
  openTx?: string
  revealTx?: string
  verified: boolean
  /** performance.now() when each reveal step began: 0 sealed, 1 opening on-chain, 2 decrypting, 3 verified/done */
  stepAt?: number[]
}

export type EndState = {
  status: 'idle' | 'pending' | 'done' | 'error'
  players?: number[]
  endTx?: string
  revealTx?: string
  verified: boolean
  error?: string
}

export type ChainState = {
  mode: 'checking' | 'online' | 'offline'
  /** why the chain is offline, shown on the badge */
  offlineReason?: string
  contract?: string
  matchId?: string
  startTx?: string
  crates: CrateState[]
  end: EndState
  toast: { text: string; color: string; at: number } | null
  nearCrate: number | null
}

const POLL_MS = 2000
const POLL_MAX_MS = 120000
const OFFLINE_OPEN_MS = 1200

let state: ChainState = { mode: 'checking', crates: [], end: { status: 'idle', verified: false }, toast: null, nearCrate: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<ChainState>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const setCrate = (i: number, patch: Partial<CrateState>) => {
  const crates = state.crates.map((c, j) => (j === i ? { ...c, ...patch } : c))
  set({ crates })
}

export function toast(text: string, color = '#f4ead8'): void {
  set({ toast: { text, color, at: performance.now() } })
}

export function setNearCrate(index: number | null): void {
  if (state.nearCrate !== index) set({ nearCrate: index })
}

let matchIdPromise: Promise<string | null> = Promise.resolve(null)
let playerCount = 2
/** Below this the operator cannot pay for a match's transactions. */
const MIN_SPONSOR_ETH = 0.005

/** Check whether the chain server is reachable; the game works offline either way. */
export async function initChain(crateCount: number, players: number): Promise<void> {
  playerCount = players
  set({ crates: Array.from({ length: crateCount }, () => ({ status: 'closed', verified: false })) })
  try {
    const h = await api.health()
    // the sponsor pays every transaction: with almost no test ETH left, matches cannot be recorded
    const broke = typeof h.balanceEth === 'number' && h.balanceEth < MIN_SPONSOR_ETH
    set({ mode: h.ok && !broke ? 'online' : 'offline', contract: h.contract, offlineReason: broke ? 'sponsor wallet needs Sepolia ETH' : undefined })
  } catch {
    set({ mode: 'offline', offlineReason: 'chain server not running' })
  }
}

/** Draw every crate and bounty roll on-chain (encrypted) as the match starts. */
export function beginChainMatch(): void {
  if (state.mode !== 'online') return
  matchIdPromise = api
    .startMatch(state.crates.length, playerCount, BOUNTY_ROUNDS)
    .then((r) => {
      set({ matchId: r.matchId, startTx: r.tx })
      return r.matchId
    })
    .catch((e: unknown) => {
      const msg = String((e as Error)?.message ?? e)
      const reason = /insufficient funds/i.test(msg) ? 'sponsor wallet needs Sepolia ETH' : 'chain server busy or unreachable'
      set({ mode: 'offline', offlineReason: reason })
      toast(`Practice mode: ${reason}`, '#ffb35a')
      return null
    })
}

/** Records when reveal step `n` started (first time only). */
const markStep = (i: number, n: number, patch: Partial<CrateState> = {}) => {
  const at = [...(state.crates[i]?.stepAt ?? [])]
  if (at[n] === undefined) at[n] = performance.now()
  setCrate(i, { ...patch, stepAt: at })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function openOnChain(index: number): Promise<CrateState | null> {
  const matchId = await matchIdPromise
  if (!matchId) return null
  markStep(index, 1)
  let job = await api.openCrate(matchId, index)
  const deadline = Date.now() + POLL_MAX_MS
  while (job.status === 'pending' && Date.now() < deadline) {
    if (job.openTx) markStep(index, 2, { openTx: job.openTx })
    await sleep(POLL_MS)
    job = await api.crate(matchId, index)
  }
  if (job.openTx) markStep(index, 2, { openTx: job.openTx })
  if (job.status !== 'done' || !job.tier) return null
  return { status: 'open', tier: job.tier as Tier, roll: Number(job.roll), openTx: job.openTx, revealTx: job.revealTx, verified: true, stepAt: state.crates[index]?.stepAt }
}

async function openOffline(): Promise<CrateState> {
  await sleep(OFFLINE_OPEN_MS)
  const roll = Math.floor(Math.random() * ROLL_RANGE)
  return { status: 'open', roll, tier: tierOf(roll), verified: false }
}

function applyLoot(tier: Tier): void {
  const l = LOOT[tier]
  if (l.heal > 0) heal(l.heal, l.hpCap)
  if (l.guns) grantGunToPlayer(l.guns[Math.floor(Math.random() * l.guns.length)])
  if (l.refill) refillAmmo()
  if (l.buffSec > 0) setDamageBuff(l.damageMult, l.buffSec)
}

/** Opens a crate: on-chain reveal when online (falls back to offline if the chain fails). */
export async function openCrate(index: number): Promise<void> {
  const c = state.crates[index]
  if (!c || c.status !== 'closed') return
  setCrate(index, { status: 'opening', stepAt: [performance.now()] })
  toast(state.mode === 'online' ? 'Opening crate — sealed by Zama FHE…' : 'Opening crate…')
  let result: CrateState | null = null
  if (state.mode === 'online') {
    try {
      result = await openOnChain(index)
    } catch {
      result = null
    }
    if (!result) toast('Chain slow — opened offline (not verified)', '#ffb35a')
  }
  const final = result ?? { ...(await openOffline()), stepAt: state.crates[index]?.stepAt }
  setCrate(index, final)
  markStep(index, 3)
  if (final.tier) {
    const l = LOOT[final.tier]
    toast(`${l.label.toUpperCase()}! ${l.detail}${final.verified ? ' — verified on-chain ✓' : ''}`, l.color)
    applyLoot(final.tier)
  }
}

/** Reveal the secret bounties after the match (on-chain when possible). */
export async function endChainMatch(): Promise<void> {
  if (state.end.status !== 'idle') return
  set({ end: { status: 'pending', verified: false } })
  const matchId = state.mode === 'online' ? await matchIdPromise : null
  if (matchId) {
    try {
      let job = await api.endMatch(matchId)
      const deadline = Date.now() + POLL_MAX_MS
      while (job.status === 'pending' && Date.now() < deadline) {
        await sleep(POLL_MS)
        job = await api.result(matchId)
      }
      if (job.status === 'done') {
        set({ end: { status: 'done', players: job.players, endTx: job.endTx, revealTx: job.revealTx, verified: true } })
        return
      }
      set({ end: { status: 'error', verified: false, error: job.error ?? 'timed out' } })
      return
    } catch (e) {
      set({ end: { status: 'error', verified: false, error: String((e as Error).message ?? e) } })
      return
    }
  }
  const players = Array.from({ length: BOUNTY_ROUNDS }, () => Math.floor(Math.random() * playerCount))
  set({ end: { status: 'done', players, verified: false } })
}

export function getChain(): ChainState {
  return state
}

export function useChain<T>(select: (s: ChainState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state),
  )
}
