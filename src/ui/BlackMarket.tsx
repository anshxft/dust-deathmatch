import { useCallback, useEffect, useState } from 'react'
import { txUrl } from '../chain/api'
import { guestPlayer } from '../chain/identity'
import { BADGES, makeOffer, marketPlayer, PRICE_SPREAD, type MarketPlayer, type OfferResult } from '../chain/market'
import { vaultError } from './vaultError'

const button = 'rounded px-3 py-1.5 text-sm font-bold uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const primary = `${button} bg-accent text-[#0b0d10] hover:bg-[#ff8a63]`

/** Sealed offers for cosmetic badges: the dealer's price is hidden on-chain and so is your offer. */
export function BlackMarket() {
  const [guest] = useState(guestPlayer)
  const [info, setInfo] = useState<MarketPlayer | null>(null)
  const [item, setItem] = useState<number>(0)
  const [amount, setAmount] = useState('60')
  const [busy, setBusy] = useState(false)
  const [sealed, setSealed] = useState<string | null>(null)
  const [result, setResult] = useState<(OfferResult & { offered: number }) | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  /** Badges bought on this visit: a lagging RPC node may not list them yet. */
  const [bought, setBought] = useState(0)

  const load = useCallback(async () => {
    try {
      setInfo(await marketPlayer(guest.address))
    } catch {
      setInfo(null) // the server has no market: the card stays hidden
    }
  }, [guest])

  useEffect(() => {
    void load()
  }, [load])

  if (!info) return null

  const owned = (i: number) => ((info.badges | bought) & (1 << i)) !== 0
  const value = Number(amount)

  const send = async () => {
    setBusy(true)
    setProblem(null)
    setResult(null)
    setSealed(null)
    try {
      const outcome = await makeOffer(item, value, setSealed)
      setResult({ ...outcome, offered: value })
      if (outcome.sold) setBought((bits) => bits | (1 << item))
    } catch (e) {
      const message = String((e as Error)?.message ?? e)
      setProblem(/NothingToMove|no coins/i.test(message) ? 'You have no coins yet. Finish a match first.' : vaultError(e))
    } finally {
      setBusy(false)
      await load()
    }
  }

  return (
    <div className="mb-2 rounded-lg border border-accent/40 bg-[#140e09]/90 p-3">
      <div className="text-sm font-bold uppercase tracking-[0.25em] text-[#c9b48f]">Black market</div>
      <p className="mt-1 text-sm text-white/60">The dealer has a secret price. Your offer is encrypted, so nobody can see either number.</p>

      <div className="mt-2 grid grid-cols-3 gap-2">
        {BADGES.map((b) => (
          <button
            key={b.item}
            type="button"
            aria-pressed={item === b.item}
            disabled={busy}
            onClick={() => setItem(b.item)}
            className={`rounded border px-1 py-1.5 text-center ${item === b.item ? 'border-accent bg-accent/15' : 'border-white/15 bg-white/5'}`}
          >
            <span className="block text-sm font-bold uppercase">{b.name}</span>
            <span className="block text-xs text-white/55">{owned(b.item) ? 'owned ✓' : `${b.floor}–${b.floor + PRICE_SPREAD - 1}`}</span>
          </button>
        ))}
      </div>

      {!owned(item) && (
        <div className="mt-2 flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-white/60">
            Offer
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={amount}
              disabled={busy}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-w-0 rounded border border-white/20 bg-black/40 px-2 py-1 text-base font-bold text-ink tabular-nums"
            />
          </label>
          <button type="button" className={primary} disabled={busy || !Number.isInteger(value) || value < 1} onClick={() => void send()}>
            {busy ? 'Dealing…' : 'Send sealed'}
          </button>
        </div>
      )}

      <div aria-live="polite" className="text-sm">
        {busy && <p className="mt-2 text-white/70">{sealed ? 'Sealed. The dealer is deciding on-chain, about a minute…' : 'Sealing your offer in this browser…'}</p>}
        {sealed && <p className="mt-1 break-all font-mono text-xs text-white/45">Chain sees only: {sealed}</p>}
        {result && (
          <p className={`mt-2 font-bold ${result.sold ? 'text-[#9be08a]' : 'text-[#ffb35a]'}`}>
            {result.sold
              ? `Sold! You paid ${result.paid}. The dealer would have taken ${result.price}.`
              : result.offered >= result.price
                ? `No deal. ${result.offered} covers the price of ${result.price}, but you do not have that many coins.`
                : `No deal. The dealer wanted ${result.price}. Your coins are still yours.`}{' '}
            {result.tx && (
              <a href={txUrl(result.tx)} target="_blank" rel="noopener noreferrer" className="font-normal text-accent underline">
                View transaction
              </a>
            )}
          </p>
        )}
        {problem && <p className="mt-2 text-[#ff9a86]">{problem}</p>}
      </div>
      <p className="mt-2 text-xs text-white/45">Badges are cosmetic. They change nothing in a match.</p>
    </div>
  )
}
