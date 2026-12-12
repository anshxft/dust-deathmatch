import { useHud } from './hudStore'
import { useLobby } from '../game/boot'
import { useEffect, useState } from 'react'
import { addressUrl, txUrl } from '../chain/api'
import { decryptLastReward, MAX_KILLS } from '../chain/arena'
import { endChainMatch, retryReward, settleRewards, useChain } from '../chain/chainStore'
import { guestPlayer } from '../chain/identity'
import { verifyCrates, type CrateProof } from '../chain/proofs'
import { BOUNTY_ROUNDS, bountyKillMap, bountyRound, bountySummary, LOOT, tierOf, type Tier } from '../chain/rules'
import { buffSecondsLeft } from '../game/effects'
import { useMatch } from '../game/matchStore'
import { CipherNumber } from './CipherNumber'
import { CheckIcon, LockIcon, ShieldIcon } from './icons'
import { vaultError } from './vaultError'
import { isTouchDevice } from '../input/touch'

const TOAST_MS = 3500
const BOUNTY_INTRO_SEC = 6
const PLAYER_ID = 'player'
const link = 'pointer-events-auto underline decoration-dotted underline-offset-2 hover:text-warn'

export function ChainBadge() {
  const mode = useChain((s) => s.mode)
  const matchId = useChain((s) => s.matchId)
  const reason = useChain((s) => s.offlineReason)
  const label =
    mode === 'online'
      ? `Zama FHE · Sepolia live${matchId ? ` · match #${matchId}` : ''}`
      : mode === 'checking'
        ? 'Connecting to chain…'
        : `Offline practice · not recorded${reason ? ` · ${reason}` : ''}`
  const color = mode === 'online' ? 'var(--color-success)' : 'var(--color-warn)'
  return (
    <div data-hud="badge" className="pointer-events-none absolute left-3 top-[13.5rem] max-w-[15rem] bg-black/50 px-2 py-0.5 font-ui text-[13px] font-semibold" style={{ color }}>
      <span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-current align-middle" />
      {label}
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
      className="pointer-events-none absolute left-1/2 top-[12.6rem] -translate-x-1/2 touch:top-36 whitespace-nowrap bg-gradient-to-r from-transparent via-black/80 to-transparent px-12 py-1 font-ui text-lg font-bold uppercase tracking-widest [text-shadow:0_1px_3px_#000]"
      style={{ color: t.color }}
    >
      {t.text}
    </div>
  )
}

export function CratePrompt() {
  const near = useChain((s) => s.nearCrate)
  const ahead = useChain((s) => s.crateDistance)
  // only a crate the chain will seal may say so
  const sealed = useChain((s) => s.arena && s.mode === 'online')
  const use = useHud((s) => s.useText)
  const hint = useHud((s) => s.useHint)
  if (near === null) {
    if (!use && !hint) {
      if (ahead === null) return null
      return (
        <div data-hud="prompt" className={`pointer-events-none absolute left-1/2 top-[58%] flex w-max -translate-x-1/2 items-center gap-1.5 font-ui text-sm font-semibold uppercase tracking-widest [text-shadow:0_1px_3px_#000] ${sealed ? 'text-fhe' : 'text-ink'}`}>
          {sealed && <LockIcon size={13} />} Crate {ahead} m
        </div>
      )
    }
    return (
      <div data-hud="prompt" className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 w-max max-w-[64vw] text-center plate-sm px-3 py-1 font-ui text-base font-semibold text-ink">
        {!use ? hint : isTouchDevice() ? `Tap the glowing hand to ${use}` : (
          <>
            Press <span className="rounded-sm bg-accent px-1.5 font-bold text-on-accent">F</span> to {use}
          </>
        )}
      </div>
    )
  }
  return (
    <div data-hud="prompt" className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 w-max max-w-[92vw] plate-sm px-3 py-1 text-center font-ui text-base font-semibold text-ink">
      {isTouchDevice() ? `Tap the glowing hand to open the ${sealed ? 'sealed' : 'mystery'} crate` : (
        <>
          Press <span className="rounded-sm bg-accent px-1.5 font-bold text-on-accent">F</span> to open {sealed ? 'sealed' : 'mystery'} crate
        </>
      )}
      {sealed && <div className="text-sm font-medium text-ink/70">Sealed: only you will see what is inside</div>}
    </div>
  )
}

/** The first seconds of a match: the target is drawn and nobody knows it. Phones have no bounty line, so this shows there too. */
export function BountyIntro() {
  const elapsed = useMatch((m) => Math.floor(m.durationSec - m.timeLeft))
  const sealed = useChain((s) => s.mode === 'online')
  const drawn = useChain((s) => !!s.matchId)
  // friends would each have their own secret target, so there is no bounty among them
  const friends = useLobby().mode === 'friends'
  // from the first ticking second: before that the deploy screen covers it
  if (friends || elapsed < 1 || elapsed > BOUNTY_INTRO_SEC) return null
  return (
    <div data-hud="bountyintro" className="pointer-events-none absolute left-1/2 top-[24%] w-max max-w-[92vw] -translate-x-1/2 text-center font-ui text-ink [text-shadow:0_1px_3px_#000]">
      <div className="animate-[banner-in_6s_ease-out_forwards] bg-gradient-to-r from-transparent via-black/80 to-transparent px-14 py-2">
        <div className="flex items-center justify-center gap-2 text-xl font-extrabold uppercase tracking-[0.25em] text-fhe">
          <LockIcon size={18} /> Secret bounty active
        </div>
        <div className="text-sm font-semibold uppercase tracking-widest text-white/75">{!sealed ? 'Offline practice, target picked here' : drawn ? 'Target hidden on-chain' : 'Drawing the target on-chain'}</div>
      </div>
    </div>
  )
}

/** Shows the current bounty round and any active damage buff. */
export function BountyBanner() {
  const elapsed = useMatch((m) => Math.floor(m.durationSec - m.timeLeft))
  const duration = useMatch((m) => m.durationSec)
  const round = bountyRound(elapsed, duration)
  const buff = buffSecondsLeft()
  // Bomb Squad puts its own objective in this spot; friends matches have no bounty
  const mode = useLobby().mode
  const bomb = mode === 'bomb'
  return (
    <div data-hud="bounty" className={`${bomb ? 'top-[10rem]' : 'top-[7.4rem]'} pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-center font-ui text-sm font-semibold uppercase tracking-widest text-ink [text-shadow:0_1px_3px_#000]`}>
      <div className={bomb || mode === 'friends' ? 'hidden' : 'opacity-80'}>
        <span className="text-gold">
          Bounty {round + 1}/{BOUNTY_ROUNDS}
        </span>{' '}
        one player is secretly marked
      </div>
      {buff > 0 && <div className="mt-1 font-bold text-gold">Damage boost {buff}s</div>}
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
          <div className="mt-1 text-ink/70">The reward is not recorded yet{reward.error ? `: ${reward.error.slice(0, 140)}` : ''}.</div>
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
              {busy && <span aria-hidden className="mr-2 inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]" />}
              {busy ? 'Decrypting…' : 'Decrypt my reward'}
            </button>
          </>
        ) : (
          <div className="mt-1 text-2xl font-extrabold">
            <CipherNumber value={coins} prefix="+" /> GULCH
          </div>
        ))}
      {problem && <div className="mt-1 text-danger-hi">{problem}</div>}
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
      {failed && <div className="mt-1 text-danger-hi">Could not reach the chain. Try again.</div>}
      {proofs?.map((p) => {
        const roll = seen[p.index]?.roll
        const matches = roll === undefined || tierOf(roll) === p.tier
        return (
          <div key={p.index} className="mt-1">
            Crate #{p.index + 1}:{' '}
            {!p.revealed
              ? 'proof still being published…'
              : matches
                ? `${LOOT[p.tier as Tier].label}, KMS proof accepted on-chain, same as you saw`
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
    // the log is final once the match is over. Settle first: the reveal waits for it
    const headshots = log.filter((k) => k.killer === PLAYER_ID && k.victim !== PLAYER_ID && k.headshot).length
    const kills = scores[PLAYER_ID]?.kills ?? 0
    void settleRewards(kills, headshots, bountyKillMap(log, Object.keys(scores), duration, Math.min(MAX_KILLS, kills)))
    void endChainMatch()
  }, [over, log, scores, duration])
  if (!over) return null

  const ids = Object.keys(scores)
  const name = (id: string) => scores[id]?.name ?? id
  const opened = chain.crates.map((c, i) => ({ ...c, i })).filter((c) => c.status === 'open')
  const rounds = chain.end.players ? bountySummary(log, chain.end.players, ids, duration) : []
  const myHunts = rounds.reduce((n, r) => n + (r.bountyId === PLAYER_ID ? 0 : (r.hunters[PLAYER_ID] ?? 0)), 0)

  return (
    <>
    <MatchReward />
    <div className="mt-4 rounded bg-black/40 p-3 text-left text-xs">
      <div className="mb-1 font-bold uppercase tracking-widest opacity-80">Fairness proof</div>
      {chain.mode === 'online' && chain.end.status === 'done' && chain.end.verified && chain.end.revealTx && opened.every((c) => c.verified) && (
        <div className="mb-2 animate-[loot-pop_0.55s_cubic-bezier(0.16,1,0.3,1)] rounded border border-success bg-success/10 py-1.5 text-center text-success">
          <div className="flex items-center justify-center gap-2 text-sm font-extrabold uppercase tracking-widest">
            <ShieldIcon size={16} /> KMS proof verified
          </div>
          <div className="text-xs text-white/70">Fair match: the contract checked the reveal before accepting it</div>
        </div>
      )}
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
        <div className="mb-2 text-warn">Offline practice match — results were not verified on-chain.</div>
      )}

      <div className="mb-1 opacity-80">Crates opened: {opened.length}</div>
      {opened.map((c) => (
        <div key={c.i}>
          #{c.i + 1}: <span style={{ color: c.tier ? LOOT[c.tier].color : undefined }}>{c.tier ? LOOT[c.tier].label : '?'}</span> (roll {c.roll})
          {c.sealed && ` + ${c.coins} coins, sealed to you`}
          {c.revealTx && (
            <>
              {' '}· <ExtLink href={txUrl(c.revealTx)}>verified<CheckIcon size={12} className="ml-0.5 inline align-[-1px]" /></ExtLink>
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
      {chain.end.status === 'pending' && <div>{chain.reward.status === 'pending' ? 'Sealing your kills before the targets open…' : 'Revealing bounties on Zama…'}</div>}
      {chain.end.status === 'error' && <div className="text-danger-hi">Bounty reveal failed: {chain.end.error}</div>}
      {rounds.map((r) => {
        const hunters = Object.entries(r.hunters)
          .map(([id, n]) => `${name(id)} ×${n}`)
          .join(', ')
        return (
          <div key={r.round} className="animate-[log-in_0.4s_ease-out_both]" style={{ animationDelay: `${r.round * 0.25}s` }}>
            Round {r.round + 1}: target was <b className="text-fhe">{name(r.bountyId)}</b> — {hunters || 'nobody caught them'}
          </div>
        )
      })}
      {chain.end.status === 'done' && (
        <div className="mt-1 text-warn">
          {chain.end.verified ? 'Revealed with an FHE proof. ' : 'Not verified on-chain. '}
          You hunted the bounty {myHunts} time{myHunts === 1 ? '' : 's'}.
          {chain.end.bountyTx && myHunts > 0 && (
            <>
              {' '}Bonus paid to your vault: 10 to 25 sealed GULCH per hit.{' '}
              <ExtLink href={txUrl(chain.end.bountyTx)}>paid<CheckIcon size={12} className="ml-0.5 inline align-[-1px]" /></ExtLink>
            </>
          )}
          {chain.end.verified && !chain.end.bountyTx && myHunts > 0 && ' No bonus was paid for this match.'}
          {chain.end.revealTx && (
            <>
              {' '}
              <ExtLink href={txUrl(chain.end.revealTx)}>verified<CheckIcon size={12} className="ml-0.5 inline align-[-1px]" /></ExtLink>
            </>
          )}
        </div>
      )}
    </div>
    </>
  )
}
