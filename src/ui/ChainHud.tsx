import { useHud } from './hudStore'
import { useEffect, useState } from 'react'
import { addressUrl, txUrl } from '../chain/api'
import { decryptLastReward } from '../chain/arena'
import { endChainMatch, retryReward, settleRewards, useChain } from '../chain/chainStore'
import { guestPlayer } from '../chain/identity'
import { verifyCrates, type CrateProof } from '../chain/proofs'
import { BOUNTY_ROUNDS, bountyRound, bountySummary, LOOT, tierOf, type Tier } from '../chain/rules'
import { buffSecondsLeft } from '../game/effects'
import { useMatch } from '../game/matchStore'
import { revealRows } from './crateReveal'
import { vaultError } from './vaultError'
import { isTouchDevice } from '../input/touch'

const TOAST_MS = 3500
const REVEAL_HOLD_MS = 6000
const PLAYER_ID = 'player'
const link = 'underline decoration-dotted underline-offset-2 hover:text-[#ffcf7a]'

export function ChainBadge() {
  const mode = useChain((s) => s.mode)
  const matchId = useChain((s) => s.matchId)
  const reason = useChain((s) => s.offlineReason)
  const label =
    mode === 'online'
      ? `Zama FHE · Sepolia${matchId ? ` · match #${matchId}` : ''}`
      : mode === 'checking'
        ? 'Connecting to chain…'
        : `Offline practice${reason ? ` · ${reason}` : ' (not verified)'}`
  const color = mode === 'online' ? '#7fd17a' : mode === 'checking' ? '#ffd34d' : '#ffb35a'
  return (
    <div data-hud="badge" className="pointer-events-none absolute left-3 top-[13.5rem] max-w-[15rem] bg-black/50 px-2 py-0.5 font-ui text-[13px] font-semibold" style={{ color }}>
      ● {label}
    </div>
  )
}

export function Toast() {
  const t = useChain((s) => s.toast)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!t) return
    setVisible(true)
    const id = setTimeout(() => setVisible(false), TOAST_MS)
    return () => clearTimeout(id)
  }, [t])
  if (!t || !visible) return null
  return (
    <div
      data-hud="chaintoast"
      className="pointer-events-none absolute left-1/2 top-36 -translate-x-1/2 whitespace-nowrap bg-gradient-to-r from-transparent via-black/80 to-transparent px-12 py-1 font-ui text-lg font-bold uppercase tracking-widest [text-shadow:0_1px_3px_#000]"
      style={{ color: t.color }}
    >
      {t.text}
    </div>
  )
}

export function CratePrompt() {
  const near = useChain((s) => s.nearCrate)
  const sealed = useChain((s) => s.arena && s.mode === 'online')
  const use = useHud((s) => s.useText)
  const hint = useHud((s) => s.useHint)
  if (near === null) {
    if (!use && !hint) return null
    return (
      <div data-hud="prompt" className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 w-max max-w-[64vw] text-center plate-sm px-3 py-1 font-ui text-base font-semibold text-ink">
        {!use ? hint : isTouchDevice() ? `Tap the glowing hand to ${use}` : (
          <>
            Press <span className="rounded-sm bg-accent px-1.5 font-bold text-[#0b0d10]">F</span> to {use}
          </>
        )}
      </div>
    )
  }
  return (
    <div data-hud="prompt" className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 w-max max-w-[92vw] plate-sm px-3 py-1 text-center font-ui text-base font-semibold text-ink">
      {isTouchDevice() ? 'Tap the glowing hand to open the mystery crate' : (
        <>
          Press <span className="rounded-sm bg-accent px-1.5 font-bold text-[#0b0d10]">F</span> to open mystery crate
        </>
      )}
      {sealed && <div className="text-sm font-medium text-ink/70">Sealed: only you will see what is inside</div>}
    </div>
  )
}

/** Shows the current bounty round and any active damage buff. */
export function BountyBanner() {
  const elapsed = useMatch((m) => Math.floor(m.durationSec - m.timeLeft))
  const duration = useMatch((m) => m.durationSec)
  const round = bountyRound(elapsed, duration)
  const buff = buffSecondsLeft()
  return (
    <div data-hud="bounty" className="pointer-events-none absolute left-1/2 top-[4.4rem] -translate-x-1/2 whitespace-nowrap text-center font-ui text-sm font-semibold uppercase tracking-widest text-ink [text-shadow:0_1px_3px_#000]">
      <div className="opacity-80">
        <span className="text-[#ffd34d]">
          Bounty {round + 1}/{BOUNTY_ROUNDS}
        </span>{' '}
        one player is secretly marked
      </div>
      {buff > 0 && <div className="mt-1 font-bold text-[#ffc94a]">Damage boost {buff}s</div>}
    </div>
  )
}

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className={link} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

/** The match reward is minted encrypted; the player decrypts it here with one tap. */
function MatchReward() {
  const reward = useChain((s) => s.reward)
  const [coins, setCoins] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const decrypt = async () => {
    setBusy(true)
    setProblem(null)
    try {
      setCoins(await decryptLastReward())
    } catch (e) {
      setProblem(vaultError(e))
    } finally {
      setBusy(false)
    }
  }
  if (reward.status === 'idle') return null
  return (
    <div className="mt-4 rounded border border-accent/40 bg-black/40 p-3 text-sm" aria-live="polite">
      <div className="font-bold uppercase tracking-widest text-accent">Your match reward</div>
      {reward.status === 'pending' && <div className="mt-1 text-ink/70">Sealing it on-chain… about 30 s. You can leave, it will still be paid.</div>}
      {reward.status === 'error' && (
        <>
          <div className="mt-1 text-ink/70">The reward is not recorded yet. The chain server did not answer.</div>
          <button type="button" className="btn-primary mt-2 px-4 py-1.5 text-sm" onClick={() => void retryReward()}>
            Try again
          </button>
        </>
      )}
      {reward.status === 'done' &&
        (coins === null ? (
          <>
            <div className="mt-1 text-ink/70">Paid, and encrypted. The leaderboard shows only your kills.</div>
            <button type="button" className="btn-primary mt-2 px-4 py-1.5 text-sm" disabled={busy} onClick={() => void decrypt()}>
              {busy ? 'Decrypting…' : 'Decrypt my reward'}
            </button>
          </>
        ) : (
          <div className="mt-1 text-2xl font-extrabold">+{coins} GULCH</div>
        ))}
      {problem && <div className="mt-1 text-[#ff9a86]">{problem}</div>}
      {reward.status === 'done' && <VerifyCrates />}
      {reward.tx && (
        <div className="mt-1">
          <ExtLink href={txUrl(reward.tx)}>View transaction</ExtLink>
        </div>
      )}
    </div>
  )
}

/** Reads this match's crates straight from the chain and checks them against what the player saw. */
function VerifyCrates() {
  const matchId = useChain((s) => s.matchId)
  const seen = useChain((s) => s.crates)
  const [proofs, setProofs] = useState<CrateProof[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!matchId || !seen.some((c) => c.sealed)) return null
  const verify = async () => {
    setBusy(true)
    setFailed(false)
    try {
      setProofs(await verifyCrates(guestPlayer().address, matchId))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const waiting = proofs?.some((p) => !p.revealed)
  return (
    <div className="mt-2">
      {(!proofs || waiting) && (
        <button type="button" className="btn-primary px-4 py-1.5 text-sm" disabled={busy} onClick={() => void verify()}>
          {busy ? 'Reading the chain…' : proofs ? 'Check again' : 'Verify my crates'}
        </button>
      )}
      {failed && <div className="mt-1 text-[#ff9a86]">Could not reach the chain. Try again.</div>}
      {proofs?.map((p) => {
        const roll = seen[p.index]?.roll
        const matches = roll === undefined || tierOf(roll) === p.tier
        return (
          <div key={p.index} className="mt-1">
            Crate #{p.index + 1}:{' '}
            {!p.revealed
              ? 'proof still being published…'
              : matches
                ? `${LOOT[p.tier as Tier].label}, KMS proof accepted on-chain, same as you saw ✓`
                : `${LOOT[p.tier as Tier].label} on-chain, which does NOT match what you saw`}
          </div>
        )
      })}
    </div>
  )
}

/** End-of-match proof: crates opened, bounty reveal, explorer links. */
export function ChainResult() {
  const over = useMatch((m) => m.over)
  const log = useMatch((m) => m.log)
  const duration = useMatch((m) => m.durationSec)
  const scores = useMatch((m) => m.scores)
  const chain = useChain((s) => s)

  useEffect(() => {
    if (!over) return
    void endChainMatch()
    // the log is final once the match is over
    const headshots = log.filter((k) => k.killer === PLAYER_ID && k.victim !== PLAYER_ID && k.headshot).length
    void settleRewards(scores[PLAYER_ID]?.kills ?? 0, headshots)
  }, [over, log, scores])
  if (!over) return null

  const ids = Object.keys(scores)
  const name = (id: string) => scores[id]?.name ?? id
  const opened = chain.crates.map((c, i) => ({ ...c, i })).filter((c) => c.status === 'open')
  const rounds = chain.end.players ? bountySummary(log, chain.end.players, ids, duration) : []
  const myHunts = rounds.reduce((n, r) => n + (r.hunters[PLAYER_ID] ?? 0), 0)

  return (
    <>
    <MatchReward />
    <div className="mt-4 rounded bg-black/40 p-3 text-left text-xs">
      <div className="mb-1 font-bold uppercase tracking-widest opacity-80">Fairness proof</div>
      {chain.mode === 'online' && chain.contract ? (
        <div className="mb-2">
          Contract <ExtLink href={addressUrl(chain.contract)}>{chain.contract.slice(0, 10)}…</ExtLink>
          {chain.startTx && (
            <>
              {' '}· rolls drawn <ExtLink href={txUrl(chain.startTx)}>tx</ExtLink>
            </>
          )}
        </div>
      ) : (
        <div className="mb-2 text-[#ffb35a]">Offline practice match — results were not verified on-chain.</div>
      )}

      <div className="mb-1 opacity-80">Crates opened: {opened.length}</div>
      {opened.map((c) => (
        <div key={c.i}>
          #{c.i + 1}: <span style={{ color: c.tier ? LOOT[c.tier].color : undefined }}>{c.tier ? LOOT[c.tier].label : '?'}</span> (roll {c.roll})
          {c.sealed && ` + ${c.coins} coins, sealed to you`}
          {c.revealTx && (
            <>
              {' '}· <ExtLink href={txUrl(c.revealTx)}>verified ✓</ExtLink>
            </>
          )}
          {c.sealed && c.openTx && (
            <>
              {' '}· <ExtLink href={txUrl(c.openTx)}>on-chain</ExtLink>
            </>
          )}
        </div>
      ))}

      <div className="mb-1 mt-2 opacity-80">Secret bounties</div>
      {chain.end.status === 'pending' && <div>Revealing bounties on Zama…</div>}
      {chain.end.status === 'error' && <div className="text-[#ff7a6a]">Bounty reveal failed: {chain.end.error}</div>}
      {rounds.map((r) => {
        const hunters = Object.entries(r.hunters)
          .map(([id, n]) => `${name(id)} ×${n}`)
          .join(', ')
        return (
          <div key={r.round}>
            Round {r.round + 1}: <b>{name(r.bountyId)}</b> — {hunters || 'nobody caught them'}
          </div>
        )
      })}
      {chain.end.status === 'done' && (
        <div className="mt-1 text-[#ffcf7a]">
          You hunted the bounty {myHunts} time{myHunts === 1 ? '' : 's'}.
          {chain.end.revealTx && (
            <>
              {' '}
              <ExtLink href={txUrl(chain.end.revealTx)}>verified ✓</ExtLink>
            </>
          )}
        </div>
      )}
    </div>
    </>
  )
}

const icon = { done: '✓', active: '…', todo: '·', skipped: '–' } as const
const tone = { done: '#7fd17a', active: '#ffd34d', todo: '#8a7f70', skipped: '#8a7f70' } as const

/** Step-by-step crate reveal: sealed → opening on-chain → relayer decrypt → verified, with timings and tx links. */
export function CrateReveal() {
  const crates = useChain((s) => s.crates)
  const [now, setNow] = useState(() => performance.now())
  const idx = crates.reduce((best, c, i) => ((c.stepAt?.[0] ?? -1) > (crates[best]?.stepAt?.[0] ?? -1) ? i : best), -1)
  const c = idx >= 0 ? crates[idx] : undefined
  const last = c?.stepAt ? Math.max(...c.stepAt.filter((t) => t !== undefined)) : 0
  const visible = !!c?.stepAt && (c.status === 'opening' || now - last < REVEAL_HOLD_MS)
  useEffect(() => {
    if (!c?.stepAt) return
    const id = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(id)
  }, [c?.stepAt])
  if (!c || !visible) return null
  return (
    <div className="pointer-events-auto absolute right-3 top-1/3 w-64 rounded bg-black/60 p-2 font-mono text-xs text-[#eef0f2] [text-shadow:0_1px_2px_#000]">
      <div className="mb-1 font-bold uppercase tracking-widest opacity-80">Crate #{idx + 1} reveal</div>
      {revealRows(c, now).map((r) => (
        <div key={r.label} className="flex items-center gap-2 py-0.5" style={{ color: tone[r.state] }}>
          <span className="w-3 text-center">{icon[r.state]}</span>
          <span className="flex-1">{r.label}</span>
          {r.ms !== undefined && <span className="tabular-nums opacity-80">{(r.ms / 1000).toFixed(1)}s</span>}
          {r.tx && <ExtLink href={txUrl(r.tx)}>tx</ExtLink>}
        </div>
      ))}
    </div>
  )
}
