import type { DecryptStep } from '../ui/zamaSteps'
import { AbiCoder, getBytes, id, keccak256 } from 'ethers'
import { api, call, post } from './api'
import { decryptMine } from './fheDecrypt'
import { guestPlayer, type Player } from './identity'

/**
 * Browser side of the DustArena contract: sealed crates, confidential match rewards and claim to wallet.
 * The player's key signs, the game server relays and pays the gas, and only the player can decrypt the result.
 */

export const ACTION_CRATE = id('DustArena.openCrate')
export const ACTION_SETTLE = id('DustArena.settleMatch')
export const ACTION_CLAIM = id('DustArena.claim')
/** The contract accepts at most this many kills per match. */
export const MAX_KILLS = 50
const CLAIM_VALID_SEC = 600

const coder = AbiCoder.defaultAbiCoder()

/** Must match DustArena.actionDigest(action, player, keccak256(abi.encode(...params))). */
export function arenaDigest(action: string, arena: string, chainId: number, player: string, types: string[], values: unknown[]): Uint8Array {
  const params = keccak256(coder.encode(types, values))
  return getBytes(keccak256(coder.encode(['bytes32', 'address', 'uint256', 'address', 'bytes32'], [action, arena, chainId, player, params])))
}

export type ArenaInfo = { arena: string; coin: string; chainId: number }
export type ArenaPlayer = {
  kills: number
  matches: number
  best: number
  rank: number | null
  players: number
  claimNonce: string
  balanceHandle: string
  lastRewardHandle: string
}
type Job = { status: 'pending' | 'done' | 'error' | 'unknown'; tx?: string; error?: string }
type CrateJob = Job & { rollHandle?: string; coinsHandle?: string }

let info: Promise<ArenaInfo> | null = null
export function arenaInfo(): Promise<ArenaInfo> {
  info ??= api
    .health()
    .then((h) => {
      if (!h.arena || !h.coin) throw new Error('match rewards are not deployed on this server')
      return { arena: h.arena, coin: h.coin, chainId: h.chainId ?? 11155111 }
    })
    .catch((e: unknown) => {
      info = null // ask again next time
      throw e
    })
  return info
}

/** The server accepted the crate but its contents are not here yet: ask again, never draw a different one. */
export class SealedPending extends Error {}
class JobFailed extends Error {}

const DECRYPT_TRIES = 3
const POLL_MS = 2500
const POLL_LIMIT = 60
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function waitFor<T extends Job>(path: string, first: T): Promise<T> {
  let job = first
  for (let i = 0; job.status !== 'done'; i += 1) {
    if (job.status === 'error') throw new JobFailed(job.error ?? 'chain error')
    if (i >= POLL_LIMIT) throw new Error('timed out waiting for the chain')
    await sleep(POLL_MS)
    job = await call<T>(path)
  }
  return job
}

const sign = async (who: Player, action: string, types: string[], values: unknown[]) => {
  const { arena, chainId } = await arenaInfo()
  return who.signer.signMessage(arenaDigest(action, arena, chainId, who.address, types, values))
}

/**
 * Open a crate on-chain, then decrypt its contents here. `onDrawn` fires once the draw is mined.
 * Throws SealedPending when calling again would fetch the same crate (slow chain, relayer down).
 */
export async function openSealedCrate(matchId: string, index: number, onDrawn: (tx: string) => void): Promise<{ roll: number; coins: number; tx: string }> {
  const me = guestPlayer()
  const { arena } = await arenaInfo()
  const signature = await sign(me, ACTION_CRATE, ['uint256', 'uint256'], [matchId, index])
  const started = await post<CrateJob>('/arena/crate', { player: me.address, matchId: Number(matchId), index, signature })
  try {
    const job = await waitFor(`/arena/crate/${me.address}/${matchId}/${index}`, started)
    if (!job.rollHandle || !job.coinsHandle || !job.tx) throw new Error('crate result is incomplete')
    onDrawn(job.tx)
    const [roll, coins] = await retry(DECRYPT_TRIES, () => decryptMine(me, arena, [job.rollHandle!, job.coinsHandle!]))
    return { roll: Number(roll), coins: Number(coins), tx: job.tx }
  } catch (e) {
    if (e instanceof JobFailed) throw e // the draw never happened
    throw new SealedPending(String((e as Error)?.message ?? e))
  }
}

async function retry<T>(tries: number, work: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i += 1) {
    try {
      return await work()
    } catch (e) {
      if (i >= tries) throw e
      await sleep(POLL_MS)
    }
  }
}

/** Record the finished match: kills go on the public leaderboard, the coin reward is minted encrypted. */
export async function settleMatch(matchId: string, kills: number, headshots: number, bountyKills: bigint): Promise<string> {
  const me = guestPlayer()
  const k = Math.min(MAX_KILLS, kills)
  const h = Math.min(k, headshots)
  const signature = await sign(me, ACTION_SETTLE, ['uint256', 'uint8', 'uint8', 'uint256'], [matchId, k, h, bountyKills])
  const body = { player: me.address, matchId: Number(matchId), kills: k, headshots: h, bountyKills: bountyKills.toString(), signature }
  const started = await post<Job>('/arena/settle', body)
  return (await waitFor(`/arena/settle/${me.address}/${matchId}`, started)).tx ?? ''
}

export const arenaPlayer = (address: string) => call<ArenaPlayer>(`/arena/player/${address}`)

/** The player's coin balance, decrypted in this browser. */
export async function decryptCoins(who: Player, handle: string, onStep?: (step: DecryptStep) => void): Promise<number> {
  const { coin } = await arenaInfo()
  return Number((await decryptMine(who, coin, [handle], true, onStep))[0])
}

/** The reward of the player's last match, decrypted in this browser. */
export async function decryptLastReward(): Promise<number> {
  const me = guestPlayer()
  const { arena } = await arenaInfo()
  const { lastRewardHandle } = await arenaPlayer(me.address)
  return Number((await decryptMine(me, arena, [lastRewardHandle]))[0])
}

/** Move everything the guest key earned to `to`, still encrypted. */
export async function claimToWallet(to: string): Promise<string> {
  const me = guestPlayer()
  const { claimNonce } = await arenaPlayer(me.address)
  const deadline = Math.floor(Date.now() / 1000) + CLAIM_VALID_SEC
  const signature = await sign(me, ACTION_CLAIM, ['address', 'uint256', 'uint256'], [to, claimNonce, deadline])
  const started = await post<Job>('/arena/claim', { player: me.address, to, deadline, signature })
  return (await waitFor(`/arena/claim/${me.address}`, started)).tx ?? ''
}
