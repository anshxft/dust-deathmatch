import { useSyncExternalStore } from 'react'
import { spillCrate } from '../game/crateLoot'
import { CRATE_SPOTS } from '../game/crateSpots'
import { api } from './api'
import { openSealedCrate, SealedPending, settleMatch } from './arena'
import { waitForServer } from './connect'
import { preloadFhe } from './fheDecrypt'
import { BOUNTY_ROUNDS, ROLL_RANGE, tierOf, type Tier } from './rules'

export type CrateState = {
  status: 'closed' | 'opening' | 'open'
  tier?: Tier
  roll?: number
  openTx?: string
  revealTx?: string
  verified: boolean
  /** drawn by DustArena and decrypted by this browser alone */
  sealed?: boolean
  /** confidential coins found in a sealed crate */
  coins?: number
  /** performance.now() when each reveal step began: 0 sealed, 1 opening on-chain, 2 decrypting, 3 verified/done */
  stepAt?: number[]
}

export type EndState = {
  status: 'idle' | 'pending' | 'done' | 'error'
  players?: number[]
  endTx?: string
  revealTx?: string
  /** DustArena paid the player's bounty bonus */
  bountyTx?: string
  verified: boolean
  error?: string
}

export type ChainState = {
  mode: 'checking' | 'online' | 'offline'
  /** why the chain is offline, shown on the badge */
  offlineReason?: string
  /** the first health check failed and the server is being woken */
  waking?: boolean
  contract?: string
  matchId?: string
  startTx?: string
  crates: CrateState[]
  end: EndState
  /** the server has DustArena: sealed crates and confidential match rewards */
  arena: boolean
  reward: { status: 'idle' | 'pending' | 'done' | 'error'; tx?: string; error?: string }
  toast: { text: string; color: string; at: number } | null
  nearCrate: number | null
  /** metres to a closed crate the player is walking up to, not yet in reach */
  crateDistance: number | null
}

const POLL_MS = 2000
const POLL_MAX_MS = 120000
const OFFLINE_OPEN_MS = 1200

let state: ChainState = { mode: 'checking', crates: [], end: { status: 'idle', verified: false }, arena: false, reward: { status: 'idle' }, toast: null, nearCrate: null, crateDistance: null }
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

export function setNearCrate(index: number | null, distance: number | null = null): void {
  if (state.nearCrate !== index || state.crateDistance !== distance) set({ nearCrate: index, crateDistance: distance })
}

let matchIdPromise: Promise<string | null> = Promise.resolve(null)
let playerCount = 2
/** Below this the operator cannot pay for a match's transactions. */
const MIN_SPONSOR_ETH = 0.005

/** The lobby's bot count changed before the match: the bounty is drawn over this many players. */
export function setChainPlayers(players: number): void {
  playerCount = players
}

/** Check whether the chain server is reachable; the game works offline either way. */
export async function initChain(crateCount: number, players: number): Promise<void> {
  playerCount = players
  set({ crates: Array.from({ length: crateCount }, () => ({ status: 'closed', verified: false })) })
  await connectChain()
}

let connecting: Promise<void> | null = null

/** Ask the server until it answers. The lobby's Retry button calls this again. */
export function connectChain(): Promise<void> {
  connecting ??= connect().finally(() => {
    connecting = null
  })
  return connecting
}

async function connect(): Promise<void> {
  set({ mode: 'checking', waking: false, offlineReason: undefined })
  const h = await waitForServer(api.health, () => set({ waking: true }), () => state.mode === 'checking')
  // a match that started in the meantime stays practice to its end
  if (state.mode !== 'checking') return
  if (!h) return set({ mode: 'offline', waking: false, offlineReason: 'chain server is not answering' })
  // the sponsor pays every transaction: with almost no test ETH left, matches cannot be recorded
  const broke = typeof h.balanceEth === 'number' && h.balanceEth < MIN_SPONSOR_ETH
  set({ mode: broke ? 'offline' : 'online', waking: false, contract: h.contract, arena: !!h.arena, offlineReason: broke ? 'sponsor wallet is out of Sepolia ETH' : undefined })
}

/** Draw every crate and bounty roll on-chain (encrypted) as the match starts. */
/** For matches the server cannot check (friends rooms): no on-chain match, and the badge says why. */
export function practiceOnly(reason: string): void {
  matchIdPromise = Promise.resolve(null)
  set({ mode: 'offline', waking: false, offlineReason: reason })
}

export function beginChainMatch(): void {
  if (state.mode === 'checking') set({ mode: 'offline', waking: false, offlineReason: 'match started before the chain server woke' })
  if (state.mode !== 'online') return
  if (state.arena) preloadFhe()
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

/** Contents are drawn on-chain with FHE randomness and decrypted here: nobody else sees them during the match. */
async function openSealed(index: number): Promise<CrateState | null> {
  const matchId = await matchIdPromise
  if (!matchId) return null
  markStep(index, 1)
  const found = await openSealedCrate(matchId, index, (tx) => markStep(index, 2, { openTx: tx, sealed: true }))
  return { status: 'open', sealed: true, verified: true, roll: found.roll, tier: tierOf(found.roll), coins: found.coins, openTx: found.tx, stepAt: state.crates[index]?.stepAt }
}

async function openOffline(): Promise<CrateState> {
  await sleep(OFFLINE_OPEN_MS)
  const roll = Math.floor(Math.random() * ROLL_RANGE)
  return { status: 'open', roll, tier: tierOf(roll), verified: false }
}

/** Opens a crate: on-chain reveal when online (falls back to offline if the chain fails). */
export async function openCrate(index: number): Promise<void> {
  const c = state.crates[index]
  if (!c || c.status !== 'closed') return
  setCrate(index, { status: 'opening', sealed: state.mode === 'online' && state.arena, stepAt: [performance.now()] })
  let result: CrateState | null = null
  if (state.mode === 'online' && state.arena) {
    try {
      result = await openSealed(index)
    } catch (e) {
      if (e instanceof SealedPending) {
        // the crate is already drawn on-chain for this player: close it again so F fetches the same one
        setCrate(index, { status: 'closed', stepAt: undefined })
        toast('Crate is sealed to you but could not be decrypted yet. Open it again.', '#ffb35a')
        return
      }
      setCrate(index, { sealed: false }) // nothing was drawn: fall back to the public reveal below
    }
  }
  if (!result && state.mode === 'online') {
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
    spillCrate(final.tier, CRATE_SPOTS[index])
  }
}

let result: { kills: number; headshots: number; bountyKills: bigint } = { kills: 0, headshots: 0, bountyKills: 0n }
/** The reward being recorded. The bounty reveal waits for it: DustArena takes the kill map only before the targets open. */
let settling: Promise<void> = Promise.resolve()

/** Pay the confidential match reward and put the kills on the public leaderboard. */
export async function settleRewards(kills: number, headshots: number, bountyKills: bigint): Promise<void> {
  if (!state.arena || state.mode !== 'online' || state.reward.status !== 'idle') return
  result = { kills, headshots, bountyKills }
  settling = sendResult()
  await settling
}

/** The player asks again after a failed reward. */
export async function retryReward(): Promise<void> {
  if (state.reward.status === 'error') await sendResult()
}

async function sendResult(): Promise<void> {
  set({ reward: { status: 'pending' } })
  try {
    const matchId = await matchIdPromise
    if (!matchId) throw new Error('match was not recorded on-chain')
    set({ reward: { status: 'done', tx: await settleMatch(matchId, result.kills, result.headshots, result.bountyKills) } })
  } catch (e) {
    set({ reward: { status: 'error', error: String((e as Error)?.message ?? e) } })
  }
}

/** Reveal the secret bounties after the match (on-chain when possible). */
export async function endChainMatch(): Promise<void> {
  if (state.end.status !== 'idle') return
  set({ end: { status: 'pending', verified: false } })
  const matchId = state.mode === 'online' ? await matchIdPromise : null
  await settling // a failed reward still resolves: the reveal then goes ahead without the bounty bonus
  if (matchId) {
    try {
      let job = await api.endMatch(matchId)
      const deadline = Date.now() + POLL_MAX_MS
      while (job.status === 'pending' && Date.now() < deadline) {
        await sleep(POLL_MS)
        job = await api.result(matchId)
      }
      if (job.status === 'done') {
        set({ end: { status: 'done', players: job.players, endTx: job.endTx, revealTx: job.revealTx, bountyTx: job.bountyTx, verified: true } })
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
