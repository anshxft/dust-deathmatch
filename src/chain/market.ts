import { hexlify, id } from 'ethers'
import { api, call, post } from './api'
import { arenaDigest, ACTION_CLAIM, arenaInfo, arenaPlayer } from './arena'
import { decryptMine, encryptAmount } from './fheDecrypt'
import { guestPlayer } from './identity'

/**
 * Browser side of BlackMarket. The offer is encrypted here before it leaves the page, the player's key signs it,
 * and the server only relays it. Afterwards only the player can read the dealer's price and what was paid.
 */

export const ACTION_OFFER = id('BlackMarket.offer')

/** Mirrors BlackMarket.floorPrice; the dealer's hidden price is floor + 0..63. */
export const BADGES = [
  { item: 0, name: 'Outlaw', floor: 30 },
  { item: 1, name: 'Marshal', floor: 80 },
  { item: 2, name: 'Legend', floor: 200 },
] as const
export const PRICE_SPREAD = 64

export type MarketPlayer = { badges: number; pending: boolean }
export type OfferResult = { sold: boolean; price: number; paid: number; tx?: string; sealed: string }
type OfferJob = {
  status: 'pending' | 'done' | 'error' | 'unknown'
  error?: string
  item?: number
  sold?: boolean
  tx?: string
  settleTx?: string
  reserveHandle?: string
  paidHandle?: string
}

const CLAIM_VALID_SEC = 600
const POLL_MS = 3000
const POLL_LIMIT = 80

export const marketPlayer = (address: string) => call<MarketPlayer>(`/market/player/${address}`)

async function marketInfo(): Promise<{ market: string; operator: string }> {
  const health = await api.health()
  if (!health.market) throw new Error('the black market is not open on this server')
  return { market: health.market, operator: health.operator }
}

/** Seal `amount`, send it and wait for the dealer. `onSealed` gets the ciphertext the chain will see. */
export async function makeOffer(item: number, amount: number, onSealed: (handle: string) => void, onOpening?: () => void): Promise<OfferResult> {
  const me = guestPlayer()
  const { market, operator } = await marketInfo()
  const { arena, chainId } = await arenaInfo()
  const { claimNonce } = await arenaPlayer(me.address)
  const sealed = await encryptAmount(market, operator, amount)
  const offer = hexlify(sealed.handle)
  onSealed(offer)

  const deadline = Math.floor(Date.now() / 1000) + CLAIM_VALID_SEC
  const offerDigest = arenaDigest(ACTION_OFFER, market, chainId, me.address, ['uint8', 'bytes32', 'uint256'], [item, offer, claimNonce])
  const claimDigest = arenaDigest(ACTION_CLAIM, arena, chainId, me.address, ['address', 'uint256', 'uint256'], [market, claimNonce, deadline])
  let job = await post<OfferJob>('/market/offer', {
    player: me.address,
    item,
    offer,
    inputProof: hexlify(sealed.proof),
    offerSignature: await me.signer.signMessage(offerDigest),
    deadline,
    claimSignature: await me.signer.signMessage(claimDigest),
  })
  for (let i = 0; job.status !== 'done'; i += 1) {
    if (job.status === 'error') throw new Error(job.error ?? 'chain error')
    if (i >= POLL_LIMIT) throw new Error('timed out waiting for the chain')
    await new Promise((r) => setTimeout(r, POLL_MS))
    job = await call<OfferJob>(`/market/offer/${me.address}`)
  }
  if (!job.reserveHandle || !job.paidHandle) throw new Error('offer result is incomplete')
  onOpening?.()
  const [price, paid] = await decryptMine(me, market, [job.reserveHandle, job.paidHandle])
  return { sold: Boolean(job.sold), price: Number(price), paid: Number(paid), tx: job.tx, sealed: offer }
}
