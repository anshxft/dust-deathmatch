import { useState, type ReactNode } from 'react'
import { CipherNumber } from './CipherNumber'
import { ChevronIcon, LockIcon, UnlockIcon } from './icons'
import { DECRYPT_STEPS, stepStates, type DecryptStep } from './zamaSteps'

/** Plays an entry animation once. Without this it would replay every time a hidden tab is shown again. */
export function Once({ anim, className = '', children }: { anim: string; className?: string; children: ReactNode }) {
  const [done, setDone] = useState(false)
  return (
    <div className={`${done ? '' : anim} ${className}`} onAnimationEnd={(e) => e.target === e.currentTarget && setDone(true)}>
      {children}
    </div>
  )
}

/** Three dots and lines: what is happening right now, with one plain sentence under it. */
export function StepTrail({ steps, current }: { steps: ReadonlyArray<{ id: string; label: string; hint: string }>; current: string }) {
  const states = stepStates(steps, current)
  return (
    <div className="mt-2 animate-[rise_0.25s_var(--ease-out)_backwards]" aria-live="polite">
      <ol className="flex items-center gap-1.5">
        {steps.map((s, i) => (
          <li key={s.id} className={`flex items-center gap-1.5 ${i ? 'flex-1' : ''}`}>
            {i > 0 && (
              <span className="relative h-0.5 flex-1 overflow-hidden rounded bg-white/15">
                <span className={`absolute inset-0 origin-left bg-fhe transition-transform duration-500 ${states[i] === 'todo' ? 'scale-x-0' : 'scale-x-100'}`} />
              </span>
            )}
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${states[i] === 'todo' ? 'bg-white/20' : 'bg-fhe'} ${states[i] === 'active' ? 'animate-pulse' : ''}`} />
            <span className={`text-xs font-bold uppercase tracking-wider ${states[i] === 'todo' ? 'text-white/40' : 'text-ink'}`}>{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-1 text-sm text-white/65">{steps.find((s) => s.id === current)?.hint}</p>
    </div>
  )
}

/**
 * One encrypted number: a lock that turns while Zama works and opens when the number is yours.
 * The same row on every tab, so "locked" and "open" always look the same.
 */
export function SecretValue({
  label,
  value,
  unit,
  step,
  disabled,
  openLabel,
  onOpen,
  onLock,
}: {
  label: string
  value: number | null
  unit: string
  /** the decryption stage running now, null when idle */
  step: DecryptStep | null
  disabled: boolean
  openLabel: string
  onOpen: () => void
  onLock?: () => void
}) {
  const open = value !== null
  return (
    <div className={`rounded-lg border bg-black/45 p-2.5 transition-colors ${open ? 'border-fhe' : 'border-fhe/35'}`}>
      <div className="flex items-center gap-3">
        <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-fhe/40 text-fhe">
          {step && <span aria-hidden className="absolute -inset-px animate-spin rounded-full border-2 border-fhe border-r-transparent border-b-transparent" />}
          {open ? (
            <Once anim="animate-[unlock_0.5s_var(--ease-out)_backwards]">
              <UnlockIcon size={22} />
            </Once>
          ) : (
            <LockIcon size={22} />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-widest text-white/55">{label}</div>
          <div className="flex items-baseline gap-1.5 text-2xl font-extrabold tabular-nums" aria-live="polite">
            {open ? <CipherNumber value={value} /> : <span className="tracking-[0.2em] text-white/45">{'••••'}</span>}
            <span className="text-sm font-semibold text-white/60">{unit}</span>
          </div>
        </div>
        {!open ? (
          <button type="button" disabled={disabled} onClick={onOpen} className="shrink-0 rounded bg-fhe px-3 py-2 text-sm font-bold uppercase tracking-wider text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">
            {step ? 'Opening...' : openLabel}
          </button>
        ) : (
          onLock && (
            <button type="button" onClick={onLock} className="shrink-0 rounded border border-white/25 px-3 py-2 text-sm font-bold uppercase tracking-wider text-ink transition-colors hover:bg-white/10">
              Lock
            </button>
          )
        )}
      </div>
      {step && <StepTrail steps={DECRYPT_STEPS} current={step} />}
    </div>
  )
}

/** "How does this stay secret?" one tap away: plain words first, the Zama call that does it in small print. */
export function HowZama({ points }: { points: ReadonlyArray<{ text: string; tech: string }> }) {
  return (
    <details className="group mt-2 rounded-lg border border-white/10 bg-black/25 px-2.5">
      <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-sm font-bold uppercase tracking-wider text-fhe [&::-webkit-details-marker]:hidden">
        How Zama keeps this secret
        <ChevronIcon open={false} size={16} className="group-open:rotate-180" />
      </summary>
      <ol className="stagger space-y-1.5 pb-2.5">
        {points.map((p, i) => (
          <li key={p.tech} className="flex gap-2">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-fhe/15 text-xs font-bold text-fhe">{i + 1}</span>
            <span className="text-sm leading-snug text-ink/85">
              {p.text}
              <span className="block font-mono text-[11px] text-white/45">{p.tech}</span>
            </span>
          </li>
        ))}
      </ol>
    </details>
  )
}
