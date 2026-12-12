import type { ReactNode } from 'react'
import { PRIMARIES } from '../game/loadoutPref'
import { DAILY_KILL_GOAL, dailyKillsOn, dayKey, levelOf, MAX_NAME, rankOf, renameProfile, useProfile, xpOf } from '../game/profile'
import { GUNS, type GunId } from '../weapons/loadout'
import { GunIcon, NewsIcon, TargetIcon } from './icons'

const MS_PER_DAY = 86_400_000

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="glass p-4">
      <h2 className="mb-2 flex items-center gap-2 text-base font-semibold uppercase tracking-[0.14em] text-ink/90">
        <span className="text-accent">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Progress({ value, max }: { value: number; max: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded bg-white/10" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className="h-full rounded bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  )
}

function DailyMission() {
  const profile = useProfile()
  const kills = Math.min(DAILY_KILL_GOAL, dailyKillsOn(profile, dayKey(new Date())))
  return (
    <Card icon={<TargetIcon size={16} />} title="Daily mission">
      <div className="flex items-baseline justify-between text-lg font-bold uppercase leading-tight">
        <span>Land {DAILY_KILL_GOAL} kills</span>
        <span className="tabular-nums text-accent">
          {kills}/{DAILY_KILL_GOAL}
        </span>
      </div>
      <div className="mt-2">
        <Progress value={kills} max={DAILY_KILL_GOAL} />
      </div>
      <p className="mt-1.5 text-base text-ink/85">{kills >= DAILY_KILL_GOAL ? 'Complete. A new mission starts tomorrow.' : 'Counts finished matches played today.'}</p>
    </Card>
  )
}

/** One primary in the spotlight per calendar day, with its real numbers. */
function FeaturedWeapon({ onOpen }: { onOpen: () => void }) {
  const id = PRIMARIES[Math.floor(Date.now() / MS_PER_DAY) % PRIMARIES.length] as GunId
  const { name, spec } = GUNS[id]
  const stats: Array<[string, string]> = [
    ['Damage', String(spec.baseDamage)],
    ['Rate', `${spec.rpm}/min`],
    ['Magazine', String(spec.magSize)],
  ]
  return (
    <Card icon={<GunIcon size={16} />} title="Featured weapon">
      <div className="text-2xl font-bold uppercase leading-none">{name}</div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded bg-black/35 py-1">
            <dd className="text-lg font-bold tabular-nums leading-tight">{v}</dd>
            <dt className="text-sm uppercase tracking-wider text-ink/80">{k}</dt>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onOpen} className="btn-quiet mt-2 w-full py-1.5 text-base">
        Open loadout
      </button>
    </Card>
  )
}

/** What changed in the game lately (taken from the project's own change log). */
const NEWS: Array<[title: string, body: string]> = [
  ['Masked bandits', 'Bots now wear bandanas, balaclavas, skull masks, shemaghs and gas masks.'],
  ['Better grip', 'Bots carry their guns with real hands and wrists that stay straight.'],
  ['Vault v2 on Sepolia', 'Daily streak coins and vault crates, sealed with Zama FHE.'],
]

function News() {
  return (
    <Card icon={<NewsIcon size={16} />} title="News">
      <ul className="grid gap-3">
        {NEWS.map(([title, body]) => (
          <li key={title}>
            <div className="text-base font-bold uppercase leading-tight">{title}</div>
            <p className="text-base leading-snug text-ink/90">{body}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The stacked cards down the left side; hidden on short screens where they would not fit. */
export function LeftCards({ onOpenLoadout }: { onOpenLoadout: () => void }) {
  return (
    <div className="stagger hidden min-h-0 flex-col gap-3 overflow-y-auto [@media(min-height:600px)]:flex">
      <DailyMission />
      <FeaturedWeapon onOpen={onOpenLoadout} />
      <News />
    </div>
  )
}

/** Player card under the soldier: name, level, XP towards the next one, rank and total kills, all from saved matches. */
export function NameCard() {
  const profile = useProfile()
  const { level, into, span } = levelOf(xpOf(profile))
  return (
    <div className="glass pointer-events-auto flex animate-[rise_0.35s_var(--ease-out)_backwards] w-[min(92vw,22rem)] items-center gap-3 px-3 py-1.5">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-xl font-bold leading-none text-on-accent" title="Level">
        {level}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <input
            aria-label="Player name"
            defaultValue={profile.name}
            maxLength={MAX_NAME}
            onBlur={(e) => renameProfile(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="w-full min-w-0 bg-transparent text-lg font-bold uppercase leading-tight tracking-wide outline-none focus-visible:underline"
          />
          <span className="shrink-0 text-sm font-semibold uppercase tracking-widest text-accent">{rankOf(level)}</span>
        </div>
        <div className="mt-1">
          <Progress value={into} max={span} />
        </div>
        <div className="mt-0.5 flex justify-between text-sm leading-tight uppercase tracking-wider text-ink/80">
          <span>
            {into} / {span} XP
          </span>
          <span>{profile.kills} kills</span>
        </div>
      </div>
    </div>
  )
}
