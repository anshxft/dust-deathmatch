import { useEffect, useState } from 'react'
import { useChain, type CrateState } from '../chain/chainStore'
import { LOOT } from '../chain/rules'
import { CipherNumber } from './CipherNumber'
import { LockIcon, UnlockIcon } from './icons'

const HOLD_MS = 4200

/** The three steps a sealed crate really goes through; `stepAt` says how far the chain has got. */
const SEALED_STEPS = ['Sealed', 'Drawing', 'Decrypting'] as const
const PLAIN_STEPS = ['Opening', 'Drawing', 'Revealing'] as const
// phones have no side log, so the card itself says what each sealed step is
const SEALED_WHY = ['Nobody knows what is inside', 'Drawn on-chain with FHE.randEuint8, still encrypted', 'Your browser alone is opening it'] as const

function Progress({ crate, index }: { crate: CrateState; index: number }) {
  const reached = crate.stepAt?.[2] !== undefined ? 2 : crate.stepAt?.[1] !== undefined ? 1 : 0
  const steps = crate.sealed ? SEALED_STEPS : PLAIN_STEPS
  return (
    <div className="animate-[loot-in_0.25s_ease-out] rounded border border-fhe/50 bg-black/70 px-4 py-2">
      <div className="text-xs font-semibold uppercase tracking-[0.3em] text-white/60">Crate #{index + 1}</div>
      <div className="mt-1 flex items-center gap-2 text-base font-extrabold uppercase tracking-widest">
        {steps.map((label, n) => (
          <span key={label} className="flex items-center gap-2">
            {n > 0 && <span className={`h-0.5 w-5 ${n <= reached ? 'bg-fhe' : 'bg-white/20'}`} />}
            <span className={n < reached ? 'text-white/70' : n === reached ? 'animate-pulse text-fhe' : 'text-white/30'}>{label}</span>
          </span>
        ))}
      </div>
      {crate.sealed && <div className="mt-1 text-sm font-medium text-white/70">{SEALED_WHY[reached]}</div>}
    </div>
  )
}

function Reveal({ crate }: { crate: CrateState }) {
  const loot = LOOT[crate.tier!]
  return (
    <div className="relative animate-[loot-pop_0.55s_cubic-bezier(0.16,1,0.3,1)] overflow-hidden rounded border-2 bg-black/75 px-8 py-3 [@media(max-height:520px)]:px-5 [@media(max-height:520px)]:py-1" style={{ borderColor: loot.color, boxShadow: `0 0 48px ${loot.color}66` }}>
      <span aria-hidden className="absolute inset-y-0 -left-1/3 w-1/4 -skew-x-12 animate-[loot-shine_1.1s_0.2s_ease-out_both] bg-white/20" />
      <span aria-hidden className="mx-auto mb-1 grid h-12 w-12 animate-[loot-pop_0.7s_0.15s_cubic-bezier(0.16,1,0.3,1)_backwards] place-items-center rounded-full border-2 short:hidden" style={{ borderColor: loot.color, color: loot.color, boxShadow: `0 0 28px ${loot.color}99` }}>
        <UnlockIcon size={26} />
      </span>
      <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.3em] text-white/65">
        {crate.sealed && <LockIcon size={12} className="text-fhe" />}
        {crate.sealed ? 'Sealed, drawn, decrypted for you only' : crate.verified ? 'Revealed on-chain' : 'Offline, not verified'}
      </div>
      <div className="text-4xl font-extrabold uppercase leading-tight tracking-wide [@media(max-height:520px)]:text-2xl" style={{ color: loot.color }}>
        {loot.label}
      </div>
      {crate.coins !== undefined && (
        <div className="text-2xl font-extrabold tabular-nums [@media(max-height:520px)]:text-lg">
          <CipherNumber value={crate.coins} prefix="+" /> <span className="text-base text-white/70">GULCH</span>
        </div>
      )}
      <div className="mt-1 max-w-xs text-sm font-medium text-white/80 [@media(max-height:520px)]:hidden">{loot.detail}</div>
    </div>
  )
}

/** The crate moment in the middle of the screen: the chain's steps while it works, then what was inside. */
export function LootCard() {
  const crates = useChain((s) => s.crates)
  const [, redraw] = useState(0)

  const index = crates.reduce((best, c, i) => ((c.stepAt?.[0] ?? -1) > (crates[best]?.stepAt?.[0] ?? -1) ? i : best), -1)
  const crate = index >= 0 ? crates[index] : undefined
  const openedAt = crate?.status === 'open' ? crate.stepAt?.[3] : undefined

  useEffect(() => {
    if (openedAt === undefined) return
    const id = setTimeout(() => redraw((n) => n + 1), Math.max(0, openedAt + HOLD_MS - performance.now()) + 20)
    return () => clearTimeout(id)
  }, [openedAt])

  if (!crate?.stepAt) return null
  const revealed = crate.status === 'open' && !!crate.tier
  if (revealed && (openedAt === undefined || performance.now() - openedAt > HOLD_MS)) return null
  return (
    <div data-hud="lootcard" aria-live="polite" className="pointer-events-none absolute left-1/2 bottom-[calc(50%+1.75rem)] short:bottom-auto short:top-[18%] w-max max-w-[92vw] -translate-x-1/2 text-center font-ui text-ink">
      {revealed ? <Reveal crate={crate} /> : <Progress crate={crate} index={index} />}
    </div>
  )
}
