import { useCallback, useEffect, useState } from 'react'
import { txUrl } from '../chain/api'
import { CRATE_PRICE, pendingPerk, playerId, savePerk, STREAK_CAP, vault, VAULT_PERKS, type VaultState } from '../chain/vault'

type Busy = null | 'daily' | 'crate'
type Reveal = { title: string; detail: string; color: string; tx?: string }

/** Lobby vault: daily login streak, encrypted coin balance and vault crates, all on the DustVault contract. */
export function VaultPanel() {
  const [id, setId] = useState<string | null>(null)
  const [state, setState] = useState<VaultState | null>(null)
  const [offline, setOffline] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [perk, setPerk] = useState<number | null>(() => pendingPerk())

  const refresh = useCallback(async (pid: string) => {
    try {
      setState(await vault.state(pid))
      setOffline(null)
    } catch (e) {
      setOffline(String((e as Error).message ?? e))
    }
  }, [])

  useEffect(() => {
    void playerId().then((pid) => {
      setId(pid)
      void refresh(pid)
    })
  }, [refresh])

  const claim = async () => {
    if (!id) return
    setBusy('daily')
    setReveal(null)
    try {
      const job = await vault.claimDaily(id)
      setReveal({ title: `+${job.amount ?? '?'} coins`, detail: `Day ${job.streak ?? '?'} streak · bonus drawn with FHE randomness`, color: '#ffd27a', tx: job.tx })
      await refresh(id)
    } catch (e) {
      setReveal({ title: 'Claim failed', detail: String((e as Error).message ?? e), color: '#ff8a6a' })
    } finally {
      setBusy(null)
    }
  }

  const openCrate = async () => {
    if (!id) return
    setBusy('crate')
    setReveal(null)
    try {
      const job = await vault.openCrate(id)
      const tier = job.tier ?? 5
      const info = VAULT_PERKS[tier] ?? VAULT_PERKS[5]
      if (tier >= 1 && tier <= 4) {
        savePerk(tier)
        setPerk(pendingPerk())
      }
      setReveal({ title: info.name, detail: info.detail, color: info.color, tx: job.revealTx })
      await refresh(id)
    } catch (e) {
      setReveal({ title: 'Crate failed', detail: String((e as Error).message ?? e), color: '#ff8a6a' })
    } finally {
      setBusy(null)
    }
  }

  const streak = state?.streak ?? 0
  return (
    <div className="mb-4 rounded-lg border border-[#d4913f]/40 bg-[linear-gradient(160deg,rgba(212,145,63,0.16),rgba(0,0,0,0.5))] p-5">
      <div className="flex items-baseline justify-between">
        <div className="text-xs uppercase tracking-[0.3em] text-[#c9b48f]">Vault · Zama FHE</div>
        <div className="font-display text-2xl text-[#ffd27a]">
          {state?.coins ?? '—'} <span className="font-ui text-sm text-[#f4ead8]/60">coins</span>
        </div>
      </div>
      {offline ? (
        <div className="mt-3 text-sm text-[#f4ead8]/60">Vault offline ({offline}). Start the chain server to claim rewards.</div>
      ) : (
        <>
          <div className="mt-3 flex gap-1" aria-label={`Login streak ${streak} of ${STREAK_CAP}`}>
            {Array.from({ length: STREAK_CAP }, (_, i) => (
              <div key={i} className={`h-2 flex-1 rounded-sm ${i < streak ? 'bg-[#d4913f]' : 'bg-white/10'}`} />
            ))}
          </div>
          <div className="mt-1 text-xs text-[#f4ead8]/55">Daily streak {streak}/{STREAK_CAP} · balance stays encrypted on-chain</div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!state?.canClaim || busy !== null}
              onClick={() => void claim()}
              className="rounded bg-[#d4913f] py-2 text-base font-bold uppercase tracking-wider text-[#1b120a] transition-colors hover:bg-[#e6a453] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#f4ead8]/40"
            >
              {busy === 'daily' ? 'Claiming…' : state?.canClaim ? 'Claim daily' : 'Claimed today'}
            </button>
            <button
              type="button"
              disabled={!state?.exists || busy !== null}
              onClick={() => void openCrate()}
              className="rounded border border-[#d4913f]/60 py-2 text-base font-bold uppercase tracking-wider text-[#f1d6a6] transition-colors hover:bg-[#d4913f]/15 disabled:cursor-not-allowed disabled:border-white/10 disabled:text-[#f4ead8]/40"
            >
              {busy === 'crate' ? 'Opening…' : `Open crate · ${CRATE_PRICE}`}
            </button>
          </div>
          {busy && <div className="mt-2 text-xs text-[#f4ead8]/55">Waiting for Sepolia and the Zama decryption (about 20–60 s)…</div>}
        </>
      )}
      {reveal && (
        <div className="mt-3 rounded border border-white/10 bg-black/40 p-3">
          <div className="text-lg font-bold" style={{ color: reveal.color }}>
            {reveal.title}
          </div>
          <div className="text-sm text-[#f4ead8]/75">{reveal.detail}</div>
          {reveal.tx && (
            <a href={txUrl(reveal.tx)} target="_blank" rel="noopener noreferrer" className="text-xs text-[#d4913f] underline">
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
