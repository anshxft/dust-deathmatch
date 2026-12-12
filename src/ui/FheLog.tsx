import { useLobby } from '../game/boot'
import { useEffect, useState } from 'react'
import { txUrl } from '../chain/api'
import { useChain } from '../chain/chainStore'
import { fheLog, type LogTone } from '../chain/fheLog'
import { useMatch } from '../game/matchStore'
import { revealRows } from './crateReveal'
import { LockIcon } from './icons'

const SHOWN = 5
const STEPS_HOLD_MS = 6000
const TONE: Record<LogTone, string> = { active: 'var(--color-fhe)', done: 'var(--color-success)', warn: 'var(--color-warn)' }
const link = 'pointer-events-auto underline decoration-dotted underline-offset-2 hover:text-warn'

/** The running Zama log at the right edge: every FHE step of the match, with the timing of the crate in progress. */
export function FheLog() {
  const chain = useChain((s) => s)
  // the reward and bounty lines arrive on the end screen: stand above it there, where there is room beside it
  const over = useMatch((m) => m.over)
  const [now, setNow] = useState(() => performance.now())

  const current = [...chain.crates.entries()].filter(([, c]) => c.stepAt).sort(([, a], [, b]) => b.stepAt![0] - a.stepAt![0])[0]?.[1]
  const last = current?.stepAt ? Math.max(...current.stepAt.filter((t) => t !== undefined)) : 0
  const showSteps = !over && !!current && (current.status === 'opening' || now - last < STEPS_HOLD_MS)
  useEffect(() => {
    if (!current?.stepAt) return
    const id = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(id)
  }, [current?.stepAt])
  // nothing in a friends match touches the chain, so there is nothing to log
  const friends = useLobby().mode === 'friends'
  if (friends) return null

  const lines = fheLog(chain).slice(0, SHOWN)
  if (lines.length === 0) return null
  return (
    <div data-hud="fhelog" className={`${over ? 'z-10 max-lg:hidden' : ''} pointer-events-none absolute right-3 top-[42%] w-64 rounded-[3px] border border-fhe/40 bg-black/60 p-2 font-mono text-[11px] leading-snug text-ink [text-shadow:0_1px_2px_#000] touch:hidden`}>
      <div className="mb-1 flex items-center gap-1.5 font-bold uppercase tracking-widest text-fhe">
        <LockIcon size={12} /> Zama FHE log
      </div>
      {lines.map((l) => (
        <div key={`${l.id}-${l.text}`} className="flex animate-[log-in_0.3s_ease-out] gap-1.5 py-0.5">
          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: TONE[l.tone] }} />
          <span className="flex-1">
            {l.text}
            {l.tx && (
              <>
                {' '}
                <a className={link} href={txUrl(l.tx)} target="_blank" rel="noopener noreferrer">
                  tx
                </a>
              </>
            )}
          </span>
        </div>
      ))}
      {showSteps && current && chain.mode !== 'offline' && (
        <div className="mt-1 border-t border-white/15 pt-1">
          {revealRows(current, now).map((r) => (
            <div key={r.label} className="flex justify-between gap-2" style={{ color: r.state === 'done' ? TONE.done : r.state === 'active' ? TONE.active : '#8a8f96' }}>
              <span>{r.label}</span>
              {r.ms !== undefined && <span className="tabular-nums">{(r.ms / 1000).toFixed(1)}s</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
