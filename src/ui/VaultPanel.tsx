import { useCallback, useEffect, useState } from 'react'
import { addressUrl, txUrl } from '../chain/api'
import { LockIcon } from './icons'
import { connectPlayerWallet, hasWalletExtension, switchToGuest, type Player } from '../chain/identity'
import { CRATE_PRICE, pendingPerk, savePerk, STREAK_CAP, vault, VAULT_PERKS, type VaultState } from '../chain/vault'

type Busy = null | 'daily' | 'crate' | 'decrypt' | 'connect'
type Reveal = { title: string; detail: string; color: string; tx?: string }
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
/** What the player reads when a vault call fails: short plain sentences only, never a stack or a raw provider error. */
const errText = (e: unknown) => {
  const m = String((e as Error)?.message ?? e)
  if (/fetch|network|timeout|econn|failed to load/i.test(m)) return 'The chain server could not be reached. Try again in a moment.'
  if (/reject|denied|cancel/i.test(m)) return 'The request was cancelled.'
  const plain = m.length <= 90 && !/0x|error|exception|[{}\n]/i.test(m)
  return plain ? m : 'Something went wrong. Please try again.'
}

/**
 * Lobby vault on the DustVault contract: daily login streak, encrypted coins and vault crates.
 * The player signs each action with their own key (guest key in this browser, or their wallet) and decrypts
 * their own balance here with Zama user decryption - the game server never sees it.
 */
export function VaultPanel() {
  const [player, setPlayer] = useState<Player | null>(null)
  const [state, setState] = useState<VaultState | null>(null)
  const [coins, setCoins] = useState<number | null>(null)
  const [offline, setOffline] = useState<string | null>(null)
  const [lowGas, setLowGas] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [perk, setPerk] = useState<number | null>(() => pendingPerk())

  /** Decrypt the balance in this browser. Guests do it silently; a wallet asks for one permit signature a day. */
  const decrypt = useCallback(async (p: Player, s: VaultState) => {
    if (!s.exists) {
      setCoins(0)
      return null
    }
    setBusy((b) => b ?? 'decrypt')
    try {
      const mine = await vault.myCoins(p, s)
      setCoins(mine.coins)
      return mine
    } catch (e) {
      setReveal({ title: 'Could not decrypt your coins', detail: errText(e), color: '#ff8a6a' })
      return null
    } finally {
      setBusy((b) => (b === 'decrypt' ? null : b))
    }
  }, [])

  const refresh = useCallback(
    async (p: Player, decryptNow: boolean) => {
      try {
        const s = await vault.state(p)
        setState(s)
        setOffline(null)
        setLowGas(await vault.sponsorLow().catch(() => false))
        return decryptNow ? await decrypt(p, s) : null
      } catch (e) {
        setOffline(errText(e))
        return null
      }
    },
    [decrypt],
  )

  useEffect(() => {
    void vault.player().then((p) => {
      setPlayer(p)
      void refresh(p, p.kind === 'guest')
    })
  }, [refresh])

  const switchTo = async (to: 'wallet' | 'guest') => {
    setBusy('connect')
    setReveal(null)
    setCoins(null)
    try {
      const p = to === 'wallet' ? await connectPlayerWallet() : switchToGuest()
      setPlayer(p)
      setBusy(null)
      await refresh(p, p.kind === 'guest')
    } catch (e) {
      setReveal({ title: 'Wallet not connected', detail: errText(e), color: '#ff8a6a' })
      setBusy(null)
    }
  }

  const claim = async () => {
    if (!player) return
    setBusy('daily')
    setReveal(null)
    try {
      const job = await vault.claimDaily(player)
      const mine = await refresh(player, true)
      setReveal({
        title: mine ? `+${mine.lastDaily} coins` : 'Daily reward claimed',
        detail: `Day ${job.streak ?? '?'} streak · bonus drawn with FHE randomness · amount decrypted only in your browser`,
        color: '#ffd27a',
        tx: job.tx,
      })
    } catch (e) {
      setReveal({ title: 'Claim failed', detail: errText(e), color: '#ff8a6a' })
    } finally {
      setBusy(null)
    }
  }

  const openCrate = async () => {
    if (!player) return
    setBusy('crate')
    setReveal(null)
    try {
      const job = await vault.openCrate(player)
      const tier = job.tier ?? 5
      const info = VAULT_PERKS[tier] ?? VAULT_PERKS[5]
      if (tier >= 1 && tier <= 4) {
        savePerk(tier)
        setPerk(pendingPerk())
      }
      setReveal({ title: info.name, detail: info.detail, color: info.color, tx: job.revealTx })
      await refresh(player, coins !== null || player.kind === 'guest')
    } catch (e) {
      setReveal({ title: 'Crate failed', detail: errText(e), color: '#ff8a6a' })
    } finally {
      setBusy(null)
    }
  }

  const streak = state?.streak ?? 0
  const working = busy !== null && busy !== 'decrypt'
  return (
    <div className="mb-3 rounded-lg border border-[#d4913f]/40 bg-[#140e09]/90 bg-[linear-gradient(160deg,rgba(212,145,63,0.16),transparent)] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-sm uppercase tracking-[0.3em] text-[#c9b48f]">Vault · Zama FHE</div>
        <div className="font-display text-2xl text-[#ffd27a]">
          {coins ?? (busy === 'decrypt' ? '...' : <LockIcon size={20} className="inline" />)} <span className="font-ui text-sm text-[#f4ead8]/60">coins</span>
        </div>
      </div>

      {player && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#f4ead8]/60">
          <span>
            {player.kind === 'wallet' ? 'Wallet' : 'Guest key'}{' '}
            <a href={addressUrl(player.address)} target="_blank" rel="noopener noreferrer" className="text-[#d4913f] underline">
              {short(player.address)}
            </a>
          </span>
          {player.kind === 'guest' && hasWalletExtension() && (
            <button type="button" disabled={working} onClick={() => void switchTo('wallet')} className="rounded border border-white/20 px-2 py-0.5 hover:bg-white/10">
              Connect wallet
            </button>
          )}
          {player.kind === 'wallet' && (
            <button type="button" disabled={working} onClick={() => void switchTo('guest')} className="rounded border border-white/20 px-2 py-0.5 hover:bg-white/10">
              Use guest key
            </button>
          )}
        </div>
      )}

      {offline ? (
        <div className="mt-3 text-sm text-[#f4ead8]/60">Vault offline. Rewards come back when the chain server is reachable.</div>
      ) : (
        <>
          {lowGas && (
            <div className="mt-3 rounded border border-[#ff8a6a]/40 bg-[#ff8a6a]/10 px-3 py-2 text-sm text-[#ffb59f]">
              The game's sponsor wallet is low on Sepolia test ETH, so new claims and crates are paused for now.
            </div>
          )}
          <div className="mt-3 flex gap-1" aria-label={`Login streak ${streak} of ${STREAK_CAP}`}>
            {Array.from({ length: STREAK_CAP }, (_, i) => (
              <div key={i} className={`h-2 flex-1 rounded-sm ${i < streak ? 'bg-[#d4913f]' : 'bg-white/10'}`} />
            ))}
          </div>
          <div className="mt-1 text-sm text-[#f4ead8]/55">
            Daily streak {streak}/{STREAK_CAP} · coins are encrypted on-chain and only your key can decrypt them
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!state?.canClaim || working || lowGas}
              onClick={() => void claim()}
              className="rounded bg-[#d4913f] py-2 text-base font-bold uppercase tracking-wider text-[#1b120a] transition-colors hover:bg-[#e6a453] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#f4ead8]/40"
            >
              {busy === 'daily' ? 'Claiming…' : state?.canClaim ? 'Claim daily' : 'Claimed today'}
            </button>
            <button
              type="button"
              disabled={!state?.exists || working || lowGas}
              onClick={() => void openCrate()}
              className="rounded border border-[#d4913f]/60 py-2 text-base font-bold uppercase tracking-wider text-[#f1d6a6] transition-colors hover:bg-[#d4913f]/15 disabled:cursor-not-allowed disabled:border-white/10 disabled:text-[#f4ead8]/40"
            >
              {busy === 'crate' ? 'Opening…' : `Open crate · ${CRATE_PRICE}`}
            </button>
          </div>
          {state?.exists && coins === null && player?.kind === 'wallet' && busy === null && (
            <button
              type="button"
              onClick={() => void decrypt(player, state)}
              className="mt-2 w-full rounded border border-white/15 py-1.5 text-sm font-semibold uppercase tracking-wider text-[#f1d6a6] hover:bg-white/10"
            >
              Reveal my coins (sign once)
            </button>
          )}
          {working && <div className="mt-2 text-sm text-[#f4ead8]/55">Waiting for Sepolia and the Zama decryption (about 20–60 s)…</div>}
          {busy === 'decrypt' && <div className="mt-2 text-sm text-[#f4ead8]/55">Decrypting your coins in this browser…</div>}
        </>
      )}
      {reveal && (
        <div className="mt-3 rounded border border-white/10 bg-black/40 p-3">
          <div className="text-lg font-bold" style={{ color: reveal.color }}>
            {reveal.title}
          </div>
          <div className="text-sm text-[#f4ead8]/75">{reveal.detail}</div>
          {reveal.tx && (
            <a href={txUrl(reveal.tx)} target="_blank" rel="noopener noreferrer" className="text-sm text-[#d4913f] underline">
              View transaction
            </a>
          )}
        </div>
      )}
      {perk && (
        <div className="mt-3 text-sm">
          <span className="text-[#c9b48f]">Next match perk: </span>
          <span style={{ color: VAULT_PERKS[perk].color }}>{VAULT_PERKS[perk].name}</span>
          <span className="text-[#f4ead8]/60"> · {VAULT_PERKS[perk].detail}</span>
        </div>
      )}
    </div>
  )
}
