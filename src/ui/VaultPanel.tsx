import { useCallback, useEffect, useState } from 'react'
import { addressUrl, txUrl } from '../chain/api'
import { vaultError } from './vaultError'
import { HowZama, Once, SecretValue, StepTrail } from './Zama'
import { CRATE_STEPS, VAULT_STEPS, type DecryptStep, type VaultStep } from './zamaSteps'
import { connectPlayerWallet, hasWalletExtension, switchToGuest, type Player } from '../chain/identity'
import { CRATE_PRICE, pendingPerk, savePerk, STREAK_CAP, vault, VAULT_PERKS, type VaultState } from '../chain/vault'

type Busy = null | 'daily' | 'crate' | 'decrypt' | 'connect'
type Reveal = { title: string; detail: string; color: string; tx?: string }
// DustVault.sol, said plainly
const HOW = [
  { text: 'Your daily bonus is drawn on-chain and stays locked.', tech: 'FHE.randEuint8' },
  { text: 'It is added to your balance without ever being readable.', tech: 'FHE.add' },
  { text: 'Buying a crate checks you can pay while the balance stays locked.', tech: 'FHE.ge, FHE.select, FHE.sub' },
  { text: 'Only the crate tier is made public, with proof from the Zama key network.', tech: 'FHE.checkSignatures' },
]
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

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
  const [step, setStep] = useState<DecryptStep>('load')
  const [stage, setStage] = useState<VaultStep>('sign')
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [perk, setPerk] = useState<number | null>(() => pendingPerk())

  /** Decrypt the balance in this browser, only when the player asks. A wallet asks for one permit signature a day. */
  const decrypt = useCallback(async (p: Player, s: VaultState) => {
    if (!s.exists) {
      setCoins(0)
      return null
    }
    setStep('load')
    setBusy((b) => b ?? 'decrypt')
    try {
      const mine = await vault.myCoins(p, s, setStep)
      setCoins(mine.coins)
      return mine
    } catch (e) {
      setReveal({ title: 'Could not decrypt your coins', detail: vaultError(e), color: '#ff8a6a' })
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
        setOffline(vaultError(e))
        return null
      }
    },
    [decrypt],
  )

  useEffect(() => {
    void vault.player().then((p) => {
      setPlayer(p)
      void refresh(p, false) // coins stay locked until the player decrypts them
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
      await refresh(p, false)
    } catch (e) {
      setReveal({ title: 'Wallet not connected', detail: vaultError(e), color: '#ff8a6a' })
      setBusy(null)
    }
  }

  const claim = async () => {
    if (!player) return
    setStage('sign')
    setBusy('daily')
    setReveal(null)
    try {
      const job = await vault.claimDaily(player, () => setStage('chain'))
      setStage('open')
      const mine = await refresh(player, true)
      setReveal({
        title: mine ? `+${mine.lastDaily} coins` : 'Daily reward claimed',
        detail: `Day ${job.streak ?? '?'} streak · bonus drawn with FHE randomness · amount decrypted only in your browser`,
        color: '#ffb199',
        tx: job.tx,
      })
    } catch (e) {
      setReveal({ title: 'Claim failed', detail: vaultError(e), color: '#ff8a6a' })
    } finally {
      setBusy(null)
    }
  }

  const openCrate = async () => {
    if (!player) return
    setStage('sign')
    setBusy('crate')
    setReveal(null)
    try {
      const job = await vault.openCrate(player, () => setStage('chain'))
      const tier = job.tier ?? 5
      const info = VAULT_PERKS[tier] ?? VAULT_PERKS[5]
      if (tier >= 1 && tier <= 4) {
        savePerk(tier)
        setPerk(pendingPerk())
      }
      setReveal({ title: info.name, detail: info.detail, color: info.color, tx: job.revealTx })
      if (coins !== null) setStage('open')
      await refresh(player, coins !== null)
    } catch (e) {
      setReveal({ title: 'Crate failed', detail: vaultError(e), color: '#ff8a6a' })
    } finally {
      setBusy(null)
    }
  }

  const streak = state?.streak ?? 0
  const working = busy !== null && busy !== 'decrypt'
  return (
    <div className="mb-2">
      <SecretValue
        label="Your daily coins"
        value={coins}
        unit="coins"
        step={busy === 'decrypt' ? step : null}
        disabled={busy !== null || !player || !state?.exists}
        openLabel="Decrypt"
        onOpen={() => player && state && void decrypt(player, state)}
        onLock={() => setCoins(null)}
      />

      {player && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink/60">
          <span>
            {player.kind === 'wallet' ? 'Wallet' : 'Guest key'}{' '}
            <a href={addressUrl(player.address)} target="_blank" rel="noopener noreferrer" className="text-accent underline">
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
        <div className="mt-3 text-sm text-ink/60">Vault offline. Rewards come back when the chain server is reachable.</div>
      ) : (
        <>
          {lowGas && (
            <div className="mt-3 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger-hi">
              The game's sponsor wallet is low on Sepolia test ETH, so new claims and crates are paused for now.
            </div>
          )}
          <div className="stagger mt-3 flex gap-1" aria-label={`Login streak ${streak} of ${STREAK_CAP}`}>
            {Array.from({ length: STREAK_CAP }, (_, i) => (
              <div key={i} className={`h-2 flex-1 rounded-sm ${i < streak ? 'bg-accent' : 'bg-white/10'}`} />
            ))}
          </div>
          <div className="mt-1 text-sm text-ink/55">
            Daily streak {streak}/{STREAK_CAP}. Coins are encrypted on-chain and only your key can decrypt them. They are separate from match GULCH.
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!state?.canClaim || working || lowGas}
              onClick={() => void claim()}
              className="rounded bg-accent py-2 text-base font-bold uppercase tracking-wider text-on-accent transition-colors hover:bg-accent-hi disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-ink/40"
            >
              {busy === 'daily' ? 'Claiming…' : state?.canClaim ? 'Claim daily' : 'Claimed today'}
            </button>
            <button
              type="button"
              disabled={!state?.exists || working || lowGas}
              onClick={() => void openCrate()}
              className="rounded border border-accent/60 py-2 text-base font-bold uppercase tracking-wider text-ink transition-colors hover:bg-accent/15 disabled:cursor-not-allowed disabled:border-white/10 disabled:text-ink/40"
            >
              {busy === 'crate' ? 'Opening…' : `Open crate · ${CRATE_PRICE}`}
            </button>
          </div>
          {working && <StepTrail steps={busy !== 'crate' ? VAULT_STEPS : coins === null ? CRATE_STEPS.slice(0, 2) : CRATE_STEPS} current={stage} />}
        </>
      )}
      {reveal && (
        <Once key={reveal.title + (reveal.tx ?? '')} anim="animate-[loot-pop_0.55s_var(--ease-out)_backwards]" className="mt-3 rounded-lg border border-white/15 bg-black/45 p-3">
          <div className="text-lg font-bold" style={{ color: reveal.color }}>
            {reveal.title}
          </div>
          <div className="text-sm text-ink/75">{reveal.detail}</div>
          {reveal.tx && (
            <a href={txUrl(reveal.tx)} target="_blank" rel="noopener noreferrer" className="text-sm text-accent underline">
              View transaction
            </a>
          )}
        </Once>
      )}
      {perk && (
        <div className="mt-3 text-sm">
          <span className="text-ink/60">Next match perk: </span>
          <span style={{ color: VAULT_PERKS[perk].color }}>{VAULT_PERKS[perk].name}</span>
          <span className="text-ink/60"> · {VAULT_PERKS[perk].detail}</span>
        </div>
      )}
      <HowZama points={HOW} />
    </div>
  )
}
