import { useEffect, useRef, useState } from 'react'
import { useChain } from '../chain/chainStore'
import { heal, setDamageBuff } from '../game/effects'
import { MAX_HP } from '../game/health'
import { useMatch } from '../game/matchStore'
import { MISSIONS, missionProgress } from '../game/missions'
import { addMissionXp } from '../game/profile'
import { CheckIcon, TargetIcon } from './icons'

const PLAYER_ID = 'player'
const BANNER_MS = 3500

/** The match's missions: ticks them off, hands out the reward once, and says so. */
export function MissionHud() {
  const log = useMatch((m) => m.log)
  const crates = useChain((s) => s.crates.filter((c) => c.status === 'open').length)
  const progress = missionProgress(log, PLAYER_ID, crates)
  const paid = useRef(new Set<string>())
  const [banner, setBanner] = useState<string | null>(null)
  const done = progress.filter((m) => m.done).map((m) => m.id).join()

  useEffect(() => {
    for (const m of MISSIONS) {
      if (!done.split(',').includes(m.id) || paid.current.has(m.id)) continue
      paid.current.add(m.id)
      if (m.reward.heal) heal(m.reward.heal, MAX_HP)
      if (m.reward.damage) setDamageBuff(m.reward.damage.mult, m.reward.damage.sec)
      addMissionXp(m.xp)
      setBanner(`Mission done: ${m.title} · ${m.rewardText}`)
    }
  }, [done])

  useEffect(() => {
    if (!banner) return
    const id = setTimeout(() => setBanner(null), BANNER_MS)
    return () => clearTimeout(id)
  }, [banner])

  return (
    <>
      <ul data-hud="missions" className="pointer-events-none absolute left-3 top-[15.5rem] w-56 space-y-0.5 bg-black/45 p-2 font-ui text-[13px] font-semibold text-ink touch:hidden short:hidden">
        {progress.map((m) => (
          <li key={m.id} className={`flex items-center gap-1.5 ${m.done ? 'text-success' : ''}`}>
            {m.done ? <CheckIcon size={12} /> : <TargetIcon size={12} className="text-accent" />}
            <span className="flex-1">{m.title}</span>
            <span className="tabular-nums">{m.value}/{m.goal}</span>
          </li>
        ))}
      </ul>
      {banner && (
        <div key={banner} className="pointer-events-none absolute left-1/2 top-[31%] w-max max-w-[92vw] -translate-x-1/2 animate-[loot-pop_0.55s_cubic-bezier(0.16,1,0.3,1)] rounded border border-accent bg-black/75 px-5 py-2 text-center font-ui text-base font-bold uppercase tracking-wider text-accent-hi">
          {banner}
        </div>
      )}
    </>
  )
}

/** The lobby's list of what a match can earn. */
export function MissionList() {
  return (
    <details className="rounded-[3px] bg-black/35 px-3 py-1.5">
      <summary className="cursor-pointer text-base font-bold uppercase tracking-wide text-accent">Match missions and rewards</summary>
      <ul className="mt-1 space-y-0.5 text-sm">
        {MISSIONS.map((m) => (
          <li key={m.id} className="flex justify-between gap-3">
            <span>{m.title}</span>
            <span className="shrink-0 text-right text-ink/70">{m.rewardText}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}
