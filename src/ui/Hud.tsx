import { useEffect, useState } from 'react'
import { useHud, type HitKind } from './hudStore'
import { MAX_HP } from '../game/health'
import { useSettings } from './settings'
import type { Killcam } from './killcam'
import { perfStats } from './perfStats'
import { useMatch } from '../game/matchStore'
import { useBackpack, type Consumable } from '../game/backpack'
import { livingActors } from '../bots/actors'
import { listenerPose } from '../audio/spatial'
import { ScopeOverlay } from './ScopeOverlay'

const HIT_MARKER_MS = 150
/** `?stats` adds what the renderer drew to the frame meter. */
const SHOW_STATS = new URLSearchParams(window.location.search).has('stats')

export function Crosshair({ spread }: { spread: number }) {
  const color = useSettings((s) => s.crosshairColor)
  const len = useSettings((s) => s.crosshairSize)
  const gap = 4 + Math.min(spread * 500, 40)
  const arm = 'absolute shadow-[0_0_2px_#000]'
  const h = { background: color, width: len, height: 2 }
  const v = { background: color, width: 2, height: len }
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      <div className={arm} style={{ ...h, left: gap, top: -1 }} />
      <div className={arm} style={{ ...h, left: -gap - len, top: -1 }} />
      <div className={arm} style={{ ...v, top: gap, left: -1 }} />
      <div className={arm} style={{ ...v, top: -gap - len, left: -1 }} />
    </div>
  )
}

export function AimDot() {
  return <div className="pointer-events-none absolute left-1/2 top-1/2 h-[4px] w-[4px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-danger shadow-[0_0_3px_#000]" />
}

/** Weapon slots, stacked in the bottom-right corner; the one in your hands is lit. */
export function WeaponBar({ active, name, slots }: { active: number; name: string; slots: string[] }) {
  return (
    <div data-hud="weaponbar" className="pointer-events-none absolute bottom-4 right-4 flex w-52 select-none flex-col gap-1 font-ui text-ink">
      {slots.map((label, i) => {
        const on = i === active
        return (
          <div key={i} className={`plate-sm flex items-center gap-2.5 border-r-[3px] px-2.5 uppercase tracking-wider ${on ? 'border-accent py-1.5' : 'border-white/15 py-0.5 text-ink/60 opacity-80'}`}>
            <span className={`grid h-4 w-4 place-items-center rounded-[2px] text-[11px] font-bold ${on ? 'bg-accent text-on-accent' : 'bg-white/15'}`}>{i + 1}</span>
            <span className={`flex-1 truncate text-right font-semibold ${on ? 'text-xl leading-tight text-white' : 'text-sm'}`}>{on ? name || label : label}</span>
          </div>
        )
      })}
    </div>
  )
}

const markerColor: Record<HitKind, string> = { body: '#ffffff', head: '#ff4a3a', kill: '#ff4a3a' }

export function HitMarker({ kind, at }: { kind: HitKind | null; at: number }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!kind) return
    setVisible(true)
    const id = setTimeout(() => setVisible(false), HIT_MARKER_MS)
    return () => clearTimeout(id)
  }, [kind, at])
  if (!visible || !kind) return null
  const size = kind === 'kill' ? 14 : 10
  const color = markerColor[kind]
  const line = { position: 'absolute' as const, width: size, height: 2, background: color, boxShadow: '0 0 2px #000' }
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      {[45, -45, 135, -135].map((deg) => (
        <div
          key={deg}
          style={{ ...line, left: -size / 2, top: -1, transform: `rotate(${deg}deg) translateX(${size}px)` }}
        />
      ))}
    </div>
  )
}

/** Rounds in the gun, just above the health bar where the eye already is. */
export function AmmoCounter({ ammo, mag, isReloading }: { ammo: number; mag: number; isReloading: boolean }) {
  const low = !isReloading && ammo <= mag * 0.25
  return (
    <div data-hud="ammo" className="pointer-events-none absolute bottom-12 left-1/2 flex -translate-x-1/2 select-none items-baseline gap-1.5 font-ui text-ink [text-shadow:0_1px_4px_rgba(0,0,0,0.8)]">
      {isReloading ? (
        <span className="animate-pulse text-2xl font-bold uppercase tracking-[0.3em] text-accent">Reloading</span>
      ) : (
        <>
          <span className={`text-5xl font-extrabold tabular-nums leading-none ${low ? 'text-danger' : 'text-white'}`}>{ammo}</span>
          <span className="text-xl font-semibold tabular-nums text-ink/60">/ {mag}</span>
        </>
      )}
    </div>
  )
}

const ITEM_KEYS: Array<[Consumable, string, string]> = [
  ['medkit', '6', 'Medkit'],
  ['bandage', '7', 'Bandage'],
  ['inhaler', '8', 'Inhaler'],
]

/** Backpack counts with their keys (phones use the bag button instead). */
function BackpackBar() {
  const pack = useBackpack()
  return (
    <div data-hud="backpack" className="pointer-events-none absolute bottom-4 left-4 flex gap-1 font-ui text-ink">
      {ITEM_KEYS.map(([item, key, name]) => (
        <div key={item} className={`plate-sm w-[4.5rem] border-b-2 px-1.5 pb-1 pt-0.5 text-center ${pack[item] ? 'border-white/45' : 'border-white/10 opacity-45'}`}>
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-bold text-accent">{key}</span>
            <span className="text-xl font-bold tabular-nums leading-tight">{pack[item]}</span>
          </div>
          <div className="text-[11px] uppercase tracking-wider text-ink/70">{name}</div>
        </div>
      ))}
    </div>
  )
}

function PickupToast({ pickup }: { pickup: { label: string; at: number } | null }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!pickup) return
    setOn(true)
    const id = setTimeout(() => setOn(false), 1800)
    return () => clearTimeout(id)
  }, [pickup])
  if (!on || !pickup) return null
  return (
    <div data-hud="toast" className="plate-sm pointer-events-none absolute bottom-20 left-4 flex items-center gap-2 border-l-[3px] border-success px-3 py-1 font-ui text-lg font-bold uppercase tracking-wider text-ink">
      <span className="text-success">+</span> {pickup.label}
    </div>
  )
}

/** A long bar at the bottom centre: white while healthy, so colour only appears when it matters. */
function HealthBar({ hp, helmet }: { hp: number; helmet: boolean }) {
  const color = hpColor(hp)
  return (
    <div data-hud="health" className="pointer-events-none absolute bottom-4 left-1/2 w-[min(22rem,40vw)] -translate-x-1/2 select-none font-ui text-ink">
      <div className="plate-sm relative h-5 overflow-hidden">
        <div className="h-full transition-[width] duration-200" style={{ width: Math.min(100, (hp / MAX_HP) * 100) + '%', background: color }} />
        <span className="absolute inset-y-0 left-2 flex items-center text-sm font-extrabold tabular-nums text-white mix-blend-difference">{hp}</span>
        <span className="absolute inset-y-0 right-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest [text-shadow:0_1px_3px_#000]">
          {hp > MAX_HP && <span className="text-[#cfe6ff]">Armor</span>}
          {helmet && <span className="text-[#e8e8c8]">Helmet</span>}
        </span>
      </div>
    </div>
  )
}

const hpColor = (hp: number) => (hp > MAX_HP ? '#6fb3ff' : hp > MAX_HP / 2 ? '#eef0f2' : hp > MAX_HP / 4 ? '#ffb02e' : '#ff4a3a')

const CROSS = (
  <svg viewBox="0 0 12 12" className="h-3 w-3 shrink-0" fill="currentColor" aria-hidden>
    <path d="M4.5 0h3v4.5H12v3H7.5V12h-3V7.5H0v-3h4.5z" />
  </svg>
)
const HELMET = (
  <svg viewBox="0 0 16 12" className="h-3 w-4 shrink-0" fill="currentColor" aria-hidden>
    <path d="M8 0C3.6 0 1 3.4 1 7.5V9h14V7.5C15 3.4 12.4 0 8 0zM0 10h16v2H0z" />
  </svg>
)

/**
 * Phones: health and ammo on one plate just above the weapon slots, where both thumbs' eyes meet.
 * Health on the left (segmented, colour only when it matters), rounds on the right.
 */
export function VitalsStrip() {
  const hp = useHud((s) => s.hp)
  const helmet = useHud((s) => s.helmet)
  const ammo = useHud((s) => s.ammo)
  const mag = useHud((s) => s.mag)
  const reloading = useHud((s) => s.reloading)
  const color = hpColor(hp)
  const low = !reloading && mag > 0 && ammo <= mag * 0.25
  return (
    <div data-hud="vitals" className="plate pointer-events-none flex h-[30px] select-none items-center gap-2 px-2.5 font-ui text-ink">
      <span className="flex items-center gap-1" style={{ color }}>
        {CROSS}
        <span className="w-7 text-lg font-extrabold tabular-nums leading-none">{hp}</span>
      </span>
      <div className="relative h-2 flex-1 overflow-hidden bg-white/12">
        <div className="h-full transition-[width] duration-200" style={{ width: Math.min(100, (hp / MAX_HP) * 100) + '%', background: color }} />
        {/* quarter ticks, so "three quarters" reads at a glance */}
        <div className="absolute inset-0 grid grid-cols-4 divide-x divide-black/60" />
      </div>
      {helmet && <span className="text-[#e8e8c8]" title="Helmet">{HELMET}</span>}
      {mag > 0 && (
        <span className="flex min-w-[58px] items-baseline justify-end gap-0.5 border-l border-white/15 pl-2">
          {reloading ? (
            <span className="animate-pulse text-sm font-bold uppercase tracking-widest text-accent-hi">Reload</span>
          ) : (
            <>
              <span className={`text-xl font-extrabold tabular-nums leading-none ${low ? 'text-danger' : 'text-white'}`}>{ammo}</span>
              <span className="text-xs font-semibold tabular-nums text-ink/55">/{mag}</span>
            </>
          )}
        </span>
      )}
    </div>
  )
}

function DamageArrow({ at, dir }: { at: number; dir: number | null }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!at || dir === null) return
    setOn(true)
    const id = setTimeout(() => setOn(false), 1200)
    return () => clearTimeout(id)
  }, [at, dir])
  if (!on || dir === null) return null
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${dir}rad)` }}>
      <div
        data-hud="damage-arrow"
        className="absolute -left-4 -top-36 h-0 w-0"
        style={{ borderLeft: '16px solid transparent', borderRight: '16px solid transparent', borderBottom: '26px solid rgba(230,40,25,0.85)' }}
      />
    </div>
  )
}

const ALERT_RANGE = 15

/** Warns when an enemy is within ALERT_RANGE metres: distance plus an arrow pointing at them. */
function NearbyAlert() {
  const [near, setNear] = useState<{ dist: number; dir: number } | null>(null)
  useEffect(() => {
    const id = setInterval(() => {
      const L = listenerPose
      let best: { dist: number; dir: number } | null = null
      for (const a of livingActors()) {
        if (a.kind !== 'bot') continue
        const f = a.feet()
        const dx = f.x - L.x
        const dz = f.z - L.z
        const dist = Math.hypot(dx, dz)
        if (dist > ALERT_RANGE || (best && dist > best.dist)) continue
        // angle from the look direction, clockwise positive (matches CSS rotate)
        best = { dist, dir: Math.atan2(dx * -L.fz + dz * L.fx, dx * L.fx + dz * L.fz) }
      }
      setNear(best)
    }, 150)
    return () => clearInterval(id)
  }, [])
  if (!near) return null
  return (
    <>
      <div data-hud="nearby" className="pointer-events-none absolute left-1/2 top-[10.4rem] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap bg-gradient-to-r from-transparent via-[#7a0f08]/85 to-transparent px-10 py-0.5 font-ui text-base font-bold uppercase tracking-[0.2em] text-white">
        <span className="h-2 w-2 animate-pulse rounded-full bg-danger" />
        Enemy nearby
        <span className="tabular-nums text-[#ffb3a8]">{Math.round(near.dist)} m</span>
      </div>
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${near.dir}rad)` }}>
        <div
          data-hud="nearby-arrow"
          className="absolute -left-2.5 -top-28 h-0 w-0 opacity-80"
          style={{ borderLeft: '10px solid transparent', borderRight: '10px solid transparent', borderBottom: '16px solid rgba(255,170,60,0.9)' }}
        />
      </div>
    </>
  )
}

function ProtectionBadge({ until }: { until: number }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (until <= performance.now()) return
    const id = setInterval(() => setNow(performance.now()), 200)
    return () => clearInterval(id)
  }, [until])
  const left = Math.ceil((until - now) / 1000)
  if (left <= 0) return null
  return (
    <div data-hud="protect" className="pointer-events-none absolute left-1/2 top-[62%] -translate-x-1/2 whitespace-nowrap bg-gradient-to-r from-transparent via-[#1d5f9e]/85 to-transparent px-10 py-0.5 font-ui text-base font-bold uppercase tracking-[0.2em] text-white">
      Spawn protection {left}s
    </div>
  )
}

/** Flashbang white-out: full white, then fades over the last part of the blind time. */
function FlashOverlay({ until, ms }: { until: number; ms: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (until <= performance.now()) return
    let id = 0
    const loop = () => {
      tick((n) => n + 1)
      if (performance.now() < until) id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [until])
  const left = until - performance.now()
  if (left <= 0) return null
  const opacity = Math.min(1, (left / Math.max(ms, 1)) * 1.6)
  return <div className="pointer-events-none absolute inset-0 bg-white" style={{ opacity }} />
}

function HurtFlash({ at }: { at: number }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!at) return
    setOn(true)
    const id = setTimeout(() => setOn(false), 220)
    return () => clearTimeout(id)
  }, [at])
  if (!on) return null
  return <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 160px 40px rgba(200,20,10,0.55)' }} />
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="flex flex-col items-center px-3 touch:px-2">
      <span className="text-2xl font-extrabold tabular-nums leading-none touch:text-xl" style={{ color: tone }}>{value}</span>
      <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink/55">{label}</span>
    </div>
  )
}

/** Respawn countdown: a ring that empties over the whole wait (keyed to the death, so it starts full) with the seconds inside. */
function RespawnRing({ respawnIn }: { respawnIn: number }) {
  const [total] = useState(() => Math.max(1, respawnIn))
  const c = 2 * Math.PI * 21
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[52px] w-[52px] touch:h-[46px] touch:w-[46px]">
        <svg viewBox="0 0 52 52" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="26" cy="26" r="21" fill="rgba(11,13,16,0.75)" stroke="rgba(255,255,255,0.14)" strokeWidth="4" />
          <circle cx="26" cy="26" r="21" fill="none" stroke="var(--color-accent)" strokeWidth="4" strokeLinecap="butt" strokeDasharray={c}
            style={{ ['--ring' as string]: `${c}px`, animation: `respawn-ring ${total}s linear forwards` }} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xl font-extrabold tabular-nums text-white touch:text-lg">{respawnIn}</span>
      </div>
      <span className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-ink/70">Respawn</span>
    </div>
  )
}

/** How much health the killer walked away with, as a bar out of a full bot's health. */
function KillerHealth({ hp }: { hp: number }) {
  const pct = Math.max(0, Math.min(1, hp / MAX_HP))
  return (
    <div className="flex w-28 flex-col justify-center px-3 touch:w-24 touch:px-2.5">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink/55">Their HP</span>
        <span className="text-base font-extrabold tabular-nums leading-none" style={{ color: hpColor(hp) }}>{hp}</span>
      </div>
      <div className="mt-1.5 h-1.5 bg-white/12">
        <div className="h-full" style={{ width: `${pct * 100}%`, background: hpColor(hp) }} />
      </div>
    </div>
  )
}

/**
 * Death screen, laid out like a killcam: thin cinematic bars close in, the camera turns to the killer and a red marker
 * names them in the middle of the screen, and one card along the bottom says who it was, with what, from how far,
 * how hurt they are and how the fight went, beside the respawn ring. The middle stays clear so you can see them.
 * On phones the controls step aside while it shows, so it never sits on a button.
 */
function DeathScreen({ respawnIn, killer, headshot, killcam }: { respawnIn: number; killer: string | null; headshot: boolean; killcam: Killcam | null }) {
  const dist = killcam?.distance == null ? null : `${Math.round(killcam.distance)} m`
  return (
    <div data-hud="death" className="pointer-events-none absolute inset-0 overflow-hidden font-ui text-ink [backdrop-filter:grayscale(0.75)_contrast(1.05)_brightness(0.82)] touch:bg-black/25 touch:[backdrop-filter:none]">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(70,6,2,0.62)_100%)]" />
      {/* cinematic bars */}
      <div className="absolute inset-x-0 top-0 h-[9%] bg-black/85" style={{ animation: 'bar-top 0.4s ease-out both' }} />
      <div className="absolute inset-x-0 bottom-0 h-[9%] bg-black/85" style={{ animation: 'bar-bottom 0.4s ease-out both' }} />

      {/* killer marker in the middle, once the camera has turned to them */}
      {killer && (
        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ animation: 'death-in 0.3s ease-out 0.7s both' }}>
          <span className="mb-1 bg-danger-deep px-2 py-0.5 text-xs font-extrabold uppercase tracking-[0.18em] text-white [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">{killer}</span>
          <svg width="18" height="12" viewBox="0 0 18 12" className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"><path d="M0 0h18L9 12z" fill="var(--color-danger)" /></svg>
          <span className="mt-1 h-10 w-10 rounded-full border-2 border-danger/80 touch:h-8 touch:w-8" style={{ animation: 'mark-pulse 1.2s ease-out 0.9s infinite' }} />
        </div>
      )}

      {/* killer card + respawn, above the bottom bar */}
      <div className="absolute inset-x-0 bottom-[calc(9%+14px)] flex flex-col items-center px-4 touch:bottom-[calc(9%+6px)]" style={{ animation: 'card-in 0.45s cubic-bezier(.2,.9,.25,1) 0.15s both' }}>
        <div className="mb-2 flex items-center gap-3 touch:mb-1.5">
          <span className="h-[2px] w-12 bg-gradient-to-r from-transparent to-danger-deep" />
          <span className="text-xl font-extrabold uppercase tracking-[0.45em] text-danger [text-shadow:0_1px_8px_rgba(0,0,0,0.7)] touch:text-base">{killer ? 'Eliminated' : 'You died'}</span>
          <span className="h-[2px] w-12 bg-gradient-to-l from-transparent to-danger-deep" />
        </div>
        <div className="flex items-end gap-3">
        <div className="plate flex items-stretch py-2.5 pr-1 touch:py-2">
          <div className="w-1 self-stretch bg-danger-deep" />
          <div className="flex min-w-0 flex-col justify-center pl-3 pr-4 touch:pl-2.5 touch:pr-3">
            <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-ink/60">{killer ? 'Killed by' : 'Fell'}</span>
            <div className="flex items-center gap-2">
              <span className="max-w-[12rem] truncate text-3xl font-extrabold uppercase leading-tight tracking-wide text-white touch:text-2xl">{killer ?? 'You died'}</span>
              {headshot && <span className="bg-danger-deep px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-white">Headshot</span>}
            </div>
            {killcam && <span className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-hi">{killcam.weapon}{dist ? <span className="text-ink/60"> · {dist}</span> : null}</span>}
          </div>
          {killcam?.killerHp != null && (
            <>
              <div className="w-px self-stretch bg-white/10" />
              <KillerHealth hp={killcam.killerHp} />
            </>
          )}
          {killcam && (
            <>
              <div className="w-px self-stretch bg-white/10" />
              <div className="flex items-center px-1">
                <Stat label="You dealt" value={killcam.dealt} tone="#7fd17a" />
                <Stat label="You took" value={killcam.taken} tone="#ff7a6a" />
              </div>
            </>
          )}
        </div>
        <RespawnRing respawnIn={respawnIn} />
        </div>
      </div>
    </div>
  )
}

export function Hud() {
  const spread = useHud((s) => s.spread)
  const ammo = useHud((s) => s.ammo)
  const mag = useHud((s) => s.mag)
  const reloading = useHud((s) => s.reloading)
  const hit = useHud((s) => s.hit)
  const aiming = useHud((s) => s.aiming)
  const hp = useHud((s) => s.hp)
  const helmet = useHud((s) => s.helmet)
  const pickup = useHud((s) => s.pickup)
  const dead = useHud((s) => s.dead)
  const respawnIn = useHud((s) => s.respawnIn)
  const hurtAt = useHud((s) => s.hurtAt)
  const hurtDir = useHud((s) => s.hurtDir)
  const protectedUntil = useHud((s) => s.protectedUntil)
  const killedBy = useHud((s) => s.killedBy)
  const killerName = useMatch((m) => (killedBy ? (m.scores[killedBy.id]?.name ?? killedBy.id) : null))
  const killcam = useHud((s) => s.killcam)
  const scoped = useHud((s) => s.scoped)
  const gunName = useHud((s) => s.gunName)
  const slot = useHud((s) => s.slot)
  const slotNames = useHud((s) => s.slotNames)
  const flashUntil = useHud((s) => s.flashUntil)
  const flashMs = useHud((s) => s.flashMs)
  return (
    <>
      {dead ? null : scoped ? <ScopeOverlay optic={scoped} /> : aiming ? <AimDot /> : <Crosshair spread={spread} />}
      {!dead && <WeaponBar active={slot} name={gunName} slots={slotNames} />}
      {!dead && <HealthBar hp={hp} helmet={helmet} />}
      <PickupToast pickup={pickup} />
      {!dead && <BackpackBar />}
      <HurtFlash at={hurtAt} />
      <FlashOverlay until={flashUntil} ms={flashMs} />
      <DamageArrow at={hurtAt} dir={hurtDir} />
      <ProtectionBadge until={protectedUntil} />
      {!dead && <NearbyAlert />}
      {dead && <DeathScreen respawnIn={respawnIn} killer={killerName} headshot={killedBy?.headshot ?? false} killcam={killcam} />}
      <HitMarker kind={hit?.kind ?? null} at={hit?.at ?? 0} />
      {!dead && mag > 0 && <AmmoCounter ammo={ammo} mag={mag} isReloading={reloading} />}
    </>
  )
}

/** Frame rate and the slowest frame of the last second, one quiet line in the corner as big games show it. */
export function FpsMeter() {
  const [s, setS] = useState({ fps: 0, worst: 0, calls: 0, tris: 0, quality: '' })
  useEffect(() => {
    let frames = 0
    let worst = 0
    let last = performance.now()
    let prev = last
    let id = 0
    const loop = (now: number) => {
      frames += 1
      worst = Math.max(worst, now - prev)
      prev = now
      if (now - last >= 1000) {
        setS({ fps: Math.round((frames * 1000) / (now - last)), worst: Math.round(worst), calls: perfStats.calls, tris: perfStats.triangles, quality: perfStats.quality })
        frames = 0
        worst = 0
        last = now
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [])
  const color = s.fps >= 55 ? '#7CFC8A' : s.fps >= 30 ? '#FFD34D' : '#FF5A4A'
  return (
    <div data-hud="fps" className="pointer-events-none absolute left-3 top-1 z-30 flex gap-2.5 font-ui text-[13px] font-semibold uppercase tabular-nums tracking-wider text-white/65 [text-shadow:0_1px_2px_#000]">
      <span style={{ color }}>{s.fps} fps</span>
      <span>{s.worst} ms</span>
      <span>{s.quality}</span>
      {SHOW_STATS && (
        <span>
          {s.calls} draws {(s.tris / 1e6).toFixed(2)}M tris
        </span>
      )}
    </div>
  )
}
