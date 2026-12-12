import { useCallback, useEffect, useState } from 'react'
import { txUrl } from '../chain/api'
import { guestPlayer } from '../chain/identity'
import { BADGES, makeOffer, marketPlayer, PRICE_SPREAD, type MarketPlayer, type OfferResult } from '../chain/market'
import { checkOffer, defaultOffer } from './offer'
import { vaultError } from './vaultError'
import { HowZama, Once, StepTrail } from './Zama'
import { OFFER_STEPS, type OfferStep } from './zamaSteps'

const button = 'rounded px-3 py-1.5 text-sm font-bold uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const primary = `${button} bg-accent text-on-accent hover:bg-accent-hi`

// BlackMarket.sol, said plainly
const HOW = [
  { text: 'Your offer is encrypted in this browser before it leaves, with a proof that it is well formed.', tech: 'encrypted input, FHE.fromExternal' },
  { text: 'The dealer price is drawn on-chain and locked while the contract decides.', tech: 'FHE.randEuint8' },
  { text: 'The two numbers are compared while both stay locked.', tech: 'FHE.ge, FHE.le, FHE.select' },
  { text: 'Only sold or not sold goes public, with proof from the Zama key network.', tech: 'FHE.checkSignatures' },
  { text: 'The price and what you paid open for you alone.', tech: 'FHE.allow, user decryption' },
]

/** Sealed offers for cosmetic badges: the dealer's price is hidden on-chain and so is your offer. */
export function BlackMarket({ onSettled }: { onSettled: () => void }) {
  const [guest] = useState(guestPlayer)
  const [info, setInfo] = useState<MarketPlayer | null>(null)
  const [item, setItem] = useState<number>(0)
  const [amount, setAmount] = useState(() => String(defaultOffer(BADGES[0].floor)))
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<OfferStep>('seal')
  const [sealed, setSealed] = useState<string | null>(null)
  const [result, setResult] = useState<(OfferResult & { offered: number }) | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  /** Badges bought on this visit: a lagging RPC node may not list them yet. */
  const [bought, setBought] = useState(0)
  const [closed, setClosed] = useState(false)

  const load = useCallback(async () => {
    try {
      setInfo(await marketPlayer(guest.address))
    } catch {
      setClosed(true) // the server has no market
    }
  }, [guest])

  useEffect(() => {
    void load()
  }, [load])

  if (!info) return <p className="p-2 text-sm text-white/60">{closed ? 'The black market is closed right now.' : 'Looking for the dealer…'}</p>

  const owned = (i: number) => ((info.badges | bought) & (1 << i)) !== 0
  const value = Number(amount)
  const offer = checkOffer(amount, BADGES[item].floor)

  const pick = (next: number) => {
    setItem(next)
    setAmount(String(defaultOffer(BADGES[next].floor)))
    setResult(null)
    setProblem(null)
    setSealed(null)
  }

  const send = async () => {
    setStep('seal')
    setBusy(true)
    setProblem(null)
    setResult(null)
    setSealed(null)
    try {
      const outcome = await makeOffer(
        item,
        value,
        (handle) => {
          setSealed(handle)
          setStep('chain')
        },
        () => setStep('open'),
      )
      setResult({ ...outcome, offered: value })
      if (outcome.sold) setBought((bits) => bits | (1 << item))
      onSettled() // the balance has a new ciphertext, whether or not the dealer sold
    } catch (e) {
      const message = String((e as Error)?.message ?? e)
      setProblem(/NothingToMove|no coins/i.test(message) ? 'You have no coins yet. Finish a match first.' : vaultError(e))
    } finally {
      setBusy(false)
      await load()
    }
  }

  return (
    <div className="mb-2">
      <p className="px-1 text-sm text-white/70">The dealer has a secret price. Beat it with a sealed offer.</p>

      <div className="stagger mt-2 grid grid-cols-3 gap-2">
        {BADGES.map((b) => (
          <button
            key={b.item}
            type="button"
            aria-pressed={item === b.item}
            disabled={busy}
            onClick={() => pick(b.item)}
            className={`rounded border px-1 py-1.5 text-center transition hover:-translate-y-0.5 ${item === b.item ? 'border-accent bg-accent/15' : 'border-white/15 bg-white/5'}`}
          >
            <span className="block text-sm font-bold uppercase">{b.name}</span>
            <span className="block text-xs text-white/55">{owned(b.item) ? 'owned' : `${b.floor}–${b.floor + PRICE_SPREAD - 1}`}</span>
          </button>
        ))}
      </div>

      {!owned(item) && (
        <div className="mt-2 flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-fhe">
            Sealed offer (encrypted)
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
          <button type="button" className={primary} disabled={busy || !offer.ok} onClick={() => void send()}>
            {busy ? 'Dealing…' : 'Send sealed'}
          </button>
        </div>
      )}
      {!owned(item) && !busy && <p className={`mt-1 text-sm ${offer.ok ? 'text-white/55' : 'text-warn'}`}>{offer.hint}</p>}

      <div aria-live="polite" className="text-sm">
        {busy && <StepTrail steps={OFFER_STEPS} current={step} />}
        {sealed && (
          <p className="mt-1 text-xs text-fhe">
            <span className="font-bold uppercase tracking-wider">Sealed offer sent (ciphertext)</span>
            <span className="block break-all font-mono text-fhe/80">{sealed}</span>
          </p>
        )}
        {result && (
          <Once key={result.sealed} anim="animate-[loot-pop_0.55s_var(--ease-out)_backwards]" className={`mt-2 rounded-lg border bg-black/45 p-2.5 ${result.sold ? 'border-success' : 'border-warn/60'}`}>
          <p className={`font-bold ${result.sold ? 'text-success' : 'text-warn'}`}>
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
          <p className="mt-1 text-xs text-white/60">The chain made only sold or not sold public. Your offer and the dealer's price stayed encrypted; the numbers here were decrypted for you alone.</p>
          </Once>
        )}
        {problem && <p className="mt-2 text-danger-hi">{problem}</p>}
      </div>
      <p className="mt-2 text-xs text-white/45">Paid with match GULCH, not daily coins. Badges are cosmetic and change nothing in a match.</p>
      <HowZama points={HOW} />
    </div>
  )
}
