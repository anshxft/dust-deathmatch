import { useCallback, useEffect, useState } from 'react'
import { addressUrl, txUrl } from '../chain/api'
import { arenaPlayer, claimToWallet, decryptCoins, type ArenaPlayer } from '../chain/arena'
import { connectWallet, guestPlayer, hasWalletExtension, type Player } from '../chain/identity'
import { peekAsStranger } from '../chain/proofs'
import { vaultError } from './vaultError'
import { HowZama, Once, SecretValue } from './Zama'
import type { DecryptStep } from './zamaSteps'

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const isEmptyHandle = (handle: string) => /^0x0+$/.test(handle)
const secondary = 'rounded border border-white/25 px-3 py-1.5 text-sm font-bold uppercase tracking-wider text-ink transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40'

// DustArena.sol and DustCoin.sol, said plainly
const HOW = [
  { text: 'Each sealed crate is drawn on-chain and locked from the start. Not even the server can read it during the match.', tech: 'FHE.randEuint8' },
  { text: 'The contract works out your coins while the draw stays locked.', tech: 'FHE.lt, FHE.select, FHE.add' },
  { text: 'Coins are a confidential token, so your balance is never a readable number on-chain.', tech: 'ERC-7984' },
  { text: 'Only your key can open it, right here in your browser.', tech: 'FHE.allow, user decryption' },
]

type Busy = null | 'decrypt' | 'wallet' | 'claim' | 'peek'

/**
 * Match rewards from DustArena. Kills and rank are public; the coin balance (an ERC-7984 token) is shown locked
 * until the player decrypts it in this browser.
 */
export function RewardsVault() {
  const [guest] = useState(guestPlayer)
  const [wallet, setWallet] = useState<Player | null>(null)
  const [info, setInfo] = useState<ArenaPlayer | null>(null)
  const [coins, setCoins] = useState<number | null>(null)
  const [walletCoins, setWalletCoins] = useState<number | null>(null)
  const [offline, setOffline] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [step, setStep] = useState<DecryptStep>('load')
  const [note, setNote] = useState<{ text: string; tx?: string } | null>(null)
  const [peeked, setPeeked] = useState<{ handle: string; stranger: string; refusal: string } | null>(null)

  const load = useCallback(async () => {
    try {
      setInfo(await arenaPlayer(guest.address))
      setOffline(false)
    } catch {
      setOffline(true)
    }
  }, [guest])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (what: Busy, work: () => Promise<void>) => {
    setStep('load')
    setBusy(what)
    setNote(null)
    try {
      await work()
    } catch (e) {
      setNote({ text: vaultError(e) })
    } finally {
      setBusy(null)
    }
  }

  const decrypt = () =>
    run('decrypt', async () => {
      const fresh = await arenaPlayer(guest.address)
      setInfo(fresh)
      setCoins(await decryptCoins(guest, fresh.balanceHandle, setStep))
    })

  const decryptWallet = (w: Player) =>
    run('wallet', async () => setWalletCoins(await decryptCoins(w, (await arenaPlayer(w.address)).balanceHandle, setStep)))

  const peek = () =>
    run('peek', async () => {
      setPeeked(null)
      const handle = (await arenaPlayer(guest.address)).balanceHandle
      if (isEmptyHandle(handle)) {
        setNote({ text: 'You have no coins yet. Finish a match or open a crate first.' })
        return
      }
      setPeeked({ handle, ...(await peekAsStranger(handle)) })
    })

  const claim = () =>
    run('claim', async () => {
      const w = wallet ?? (await connectWallet())
      setWallet(w)
      const tx = await claimToWallet(w.address)
      setCoins(null)
      setWalletCoins(null)
      setNote({ text: `Coins moved to ${short(w.address)}, still encrypted.`, tx })
      await load()
    })

  if (offline)
    return (
      <div className="mb-2 rounded-lg border border-white/10 p-3 text-sm text-white/60">
        The chain server is not answering, so match rewards cannot be read. You can still play.
        <button type="button" className={`${secondary} mt-2 w-full`} onClick={() => void load()}>
          Try again
        </button>
      </div>
    )

  return (
    <div className="mb-2">
      <SecretValue
        label="Your match coins"
        value={coins}
        unit="GULCH"
        step={busy === 'decrypt' ? step : null}
        disabled={busy !== null || !info}
        openLabel="Decrypt Vault"
        onOpen={() => void decrypt()}
        onLock={() => setCoins(null)}
      />
      {info && (
        <p className="mt-1 px-1 text-xs text-white/55">
          {isEmptyHandle(info.balanceHandle) ? (
            'No GULCH yet. Finish a match to earn some.'
          ) : (
            <>
              The chain only stores <span className="break-all font-mono text-fhe/80">{info.balanceHandle.slice(0, 22)}...</span>
            </>
          )}
        </p>
      )}

      <div className="mt-2 text-xs font-semibold uppercase tracking-widest text-white/50">Everyone can see</div>
      <dl className="stagger mt-1 grid grid-cols-3 gap-2 text-center">
        {[
          ['Rank', info?.rank ? `#${info.rank}` : '-'],
          ['Kills', info?.kills ?? '-'],
          ['Matches', info?.matches ?? '-'],
        ].map(([label, value]) => (
          <div key={label} className="rounded bg-white/5 py-1">
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
            <dt className="text-xs uppercase tracking-wider text-white/55">{label}</dt>
          </div>
        ))}
      </dl>

      <button type="button" className={`${secondary} mt-2 w-full`} disabled={busy !== null || !info} onClick={() => void peek()}>
        {busy === 'peek' ? 'Trying...' : 'Try to peek as a stranger'}
      </button>
      {peeked && (
        <Once key={peeked.stranger} anim="animate-[rise_0.3s_var(--ease-out)_backwards]" className="mt-2 rounded border border-danger/40 bg-black/40 p-2 text-sm">
          <div aria-live="polite">
            <div className="text-white/55">What everyone else sees on-chain</div>
            <div className="break-all font-mono text-xs text-white/80">{peeked.handle}</div>
            <div className="mt-1 font-bold text-danger-hi">Zama refused: key {short(peeked.stranger)} may not decrypt this.</div>
          </div>
        </Once>
      )}

      {hasWalletExtension() ? (
        <button type="button" className={`${secondary} mt-2 w-full`} disabled={busy !== null || !info?.matches} onClick={() => void claim()}>
          {busy === 'claim' ? 'Claiming... about 30 s' : 'Claim to my wallet'}
        </button>
      ) : (
        <p className="mt-2 text-sm text-white/55">You are playing as a guest. Add a wallet such as MetaMask whenever you want to claim these coins.</p>
      )}
      {wallet && (
        <div className="mt-2">
          <a href={addressUrl(wallet.address)} target="_blank" rel="noopener noreferrer" className="text-sm text-accent underline">
            {short(wallet.address)}
          </a>
          <div className="mt-1">
            <SecretValue
              label="In your wallet"
              value={walletCoins}
              unit="GULCH"
              step={busy === 'wallet' ? step : null}
              disabled={busy !== null}
              openLabel="Decrypt wallet"
              onOpen={() => void decryptWallet(wallet)}
            />
          </div>
        </div>
      )}
      {note && (
        <p className="mt-2 text-sm text-white/75">
          {note.text}{' '}
          {note.tx && (
            <a href={txUrl(note.tx)} target="_blank" rel="noopener noreferrer" className="text-accent underline">
              View transaction
            </a>
          )}
        </p>
      )}
      <HowZama points={HOW} />
    </div>
  )
}
