import { useCallback, useEffect, useState } from 'react'
import { addressUrl, txUrl } from '../chain/api'
import { arenaPlayer, claimToWallet, decryptCoins, type ArenaPlayer } from '../chain/arena'
import { connectWallet, guestPlayer, hasWalletExtension, type Player } from '../chain/identity'
import { peekAsStranger } from '../chain/proofs'
import { CipherNumber } from './CipherNumber'
import { LockIcon } from './icons'
import { vaultError } from './vaultError'

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
const isEmptyHandle = (handle: string) => /^0x0+$/.test(handle)
const button = 'rounded px-3 py-1.5 text-sm font-bold uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-40'
const unlock = `${button} bg-fhe text-[#0b0d10] hover:brightness-110`
const secondary = `${button} border border-white/25 text-ink hover:bg-white/10`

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
      setCoins(await decryptCoins(guest, fresh.balanceHandle))
    })

  const decryptWallet = (w: Player) =>
    run('wallet', async () => setWalletCoins(await decryptCoins(w, (await arenaPlayer(w.address)).balanceHandle)))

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
    <div className="mb-2 rounded-lg border border-accent/40 bg-[#140e09]/90 p-3">
      <div className="text-sm font-bold uppercase tracking-[0.25em] text-[#c9b48f]">Match rewards</div>

      <div className="mt-2 text-xs font-semibold uppercase tracking-widest text-white/50">Everyone can see</div>
      <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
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

      <div className="mt-3 text-xs font-semibold uppercase tracking-widest text-fhe">Only you can see</div>
      <div className="mt-1 flex items-center justify-between gap-2 rounded border border-fhe/40 bg-black/40 px-3 py-2">
        <span className="flex items-center gap-2 text-2xl font-extrabold tabular-nums" aria-live="polite">
          {coins === null ? (
            <>
              <LockIcon size={20} className="text-fhe" /> <span className="tracking-[0.2em] text-white/50">••••</span>
            </>
          ) : (
            <CipherNumber value={coins} />
          )}
          <span className="text-sm font-semibold text-white/60">GULCH</span>
        </span>
        {coins === null ? (
          <button type="button" className={unlock} disabled={busy !== null || !info} onClick={() => void decrypt()}>
            {busy === 'decrypt' && <span aria-hidden className="mr-2 inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]" />}
            {busy === 'decrypt' ? 'Decrypting…' : 'Decrypt Vault'}
          </button>
        ) : (
          <button type="button" className={secondary} onClick={() => setCoins(null)}>
            Lock
          </button>
        )}
      </div>

      {info && (
        <div className="mt-1 text-xs text-white/55">
          {isEmptyHandle(info.balanceHandle) ? (
            'No GULCH yet. Finish a match to earn some.'
          ) : (
            <>
              What the chain stores: <span className="break-all font-mono text-fhe/80">{info.balanceHandle.slice(0, 26)}…</span>
            </>
          )}
        </div>
      )}

      <button type="button" className={`${secondary} mt-2 w-full`} disabled={busy !== null || !info} onClick={() => void peek()}>
        {busy === 'peek' ? 'Trying…' : 'Try to peek as a stranger'}
      </button>
      {peeked && (
        <div className="mt-2 rounded border border-white/15 bg-black/40 p-2 text-sm" aria-live="polite">
          <div className="text-white/55">What everyone else sees on-chain</div>
          <div className="break-all font-mono text-xs text-white/80">{peeked.handle}</div>
          <div className="mt-1 font-bold text-[#ff9a86]">
            Zama refused: key {short(peeked.stranger)} may not decrypt this.
          </div>
        </div>
      )}

      {hasWalletExtension() ? (
        <button type="button" className={`${secondary} mt-2 w-full`} disabled={busy !== null || !info?.matches} onClick={() => void claim()}>
          {busy === 'claim' ? 'Claiming… about 30 s' : 'Claim to my wallet'}
        </button>
      ) : (
        <p className="mt-2 text-sm text-white/55">You are playing as a guest. Add a wallet such as MetaMask whenever you want to claim these coins.</p>
      )}
      {wallet && (
        <div className="mt-2 flex items-center justify-between gap-2 text-sm">
          <a href={addressUrl(wallet.address)} target="_blank" rel="noopener noreferrer" className="text-accent underline">
            {short(wallet.address)}
          </a>
          {walletCoins === null ? (
            <button type="button" className={secondary} disabled={busy !== null} onClick={() => void decryptWallet(wallet)}>
              {busy === 'wallet' ? 'Decrypting…' : 'Decrypt wallet'}
            </button>
          ) : (
            <span className="font-bold tabular-nums">
              <CipherNumber value={walletCoins} /> GULCH
            </span>
          )}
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
      <p className="mt-2 text-sm text-white/55">Without encryption, anyone could read how many coins you have.</p>
    </div>
  )
}
