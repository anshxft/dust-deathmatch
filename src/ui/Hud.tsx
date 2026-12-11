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
  return <div className="pointer-events-none absolute left-1/2 top-1/2 h-[4px] w-[4px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff4a3a] shadow-[0_0_3px_#000]" />
}

/** Weapon slots, stacked in the bottom-right corner; the one in your hands is lit. */
export function WeaponBar({ active, name, slots }: { active: number; name: string; slots: string[] }) {
  return (
    <div data-hud="weaponbar" className="pointer-events-none absolute bottom-4 right-4 flex w-52 select-none flex-col gap-1 font-ui text-ink">
      {slots.map((label, i) => {
        const on = i === active
        return (
          <div key={i} className={`flex items-center gap-2.5 border-r-[3px] bg-gradient-to-l px-2.5 uppercase tracking-wider ${on ? 'border-accent from-black/80 to-black/35 py-1.5' : 'border-white/15 from-black/55 to-black/10 py-0.5 text-ink/60'}`}>
            <span className={`grid h-4 w-4 place-items-center rounded-[2px] text-[11px] font-bold ${on ? 'bg-accent text-[#0b0d10]' : 'bg-white/15'}`}>{i + 1}</span>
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
    <div data-hud="ammo" className="pointer-events-none absolute bottom-12 left-1/2 flex -translate-x-1/2 select-none items-baseline gap-1.5 font-ui text-ink [text-shadow:0_1px_4px_#000]">
      {isReloading ? (
        <span className="animate-pulse text-2xl font-bold uppercase tracking-[0.3em] text-accent">Reloading</span>
      ) : (
        <>
          <span className={`text-5xl font-extrabold tabular-nums leading-none ${low ? 'text-[#ff5a4a]' : 'text-white'}`}>{ammo}</span>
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
        <div key={item} className={`w-[4.5rem] border-b-2 bg-black/55 px-1.5 pb-1 pt-0.5 text-center ${pack[item] ? 'border-white/45' : 'border-white/10 opacity-45'}`}>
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
    <div data-hud="toast" className="pointer-events-none absolute bottom-20 left-4 border-l-[3px] border-[#7fd17a] bg-black/65 px-3 py-1 font-ui text-lg font-semibold uppercase tracking-wider text-ink">
      + {pickup.label}
    </div>
  )
}

/** A long bar at the bottom centre: white while healthy, so colour only appears when it matters. */
function HealthBar({ hp, helmet }: { hp: number; helmet: boolean }) {
  const color = hp > MAX_HP ? '#6fb3ff' : hp > MAX_HP / 2 ? '#eef0f2' : hp > MAX_HP / 4 ? '#ffb02e' : '#ff4a3a'
  return (
    <div data-hud="health" className="pointer-events-none absolute bottom-4 left-1/2 w-[min(22rem,40vw)] -translate-x-1/2 select-none font-ui text-ink">
      <div className="relative h-5 overflow-hidden border border-white/25 bg-black/55">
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
      <div data-hud="nearby" className="pointer-events-none absolute left-1/2 top-[6.5rem] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap bg-gradient-to-r from-transparent via-[#7a0f08]/85 to-transparent px-10 py-0.5 font-ui text-base font-bold uppercase tracking-[0.2em] text-white">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff4a3a]" />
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

function KillcamCard({ k }: { k: Killcam }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-0.5 rounded bg-black/50 px-4 py-2 font-mono text-sm">
      <span className="opacity-70">Weapon</span>
      <span className="text-right">{k.weapon}</span>
      <span className="opacity-70">Distance</span>
      <span className="text-right">{k.distance === null ? '?' : `${Math.round(k.distance)} m`}</span>
      <span className="opacity-70">Damage dealt</span>
      <span className="text-right text-[#7fd17a]">{k.dealt}</span>
      <span className="opacity-70">Damage taken</span>
      <span className="text-right text-[#ff7a6a]">{k.taken}</span>
    </div>
  )
}

function DeathScreen({ respawnIn, killer, killcam }: { respawnIn: number; killer: string | null; killcam: Killcam | null }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#3a0a05]/45 text-[#eef0f2] [text-shadow:0_2px_6px_#000]">
      <div className="text-5xl font-bold uppercase tracking-widest">You died</div>
      {killer && <div className="mt-2 text-xl">{killer}</div>}
      {killcam && <KillcamCard k={killcam} />}
      <div className="mt-3 font-mono text-lg">Respawn in {respawnIn}</div>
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
  const killerText = killerName ? `Killed by ${killerName}${killedBy?.headshot ? ' (headshot)' : ''}` : null
  const killcam = useHud((s) => s.killcam)
  const scoped = useHud((s) => s.scoped)
  const gunName = useHud((s) => s.gunName)
  const slot = useHud((s) => s.slot)
  const slotNames = useHud((s) => s.slotNames)
  const flashUntil = useHud((s) => s.flashUntil)
  const flashMs = useHud((s) => s.flashMs)
  return (
    <>
      {scoped ? <ScopeOverlay optic={scoped} /> : aiming ? <AimDot /> : <Crosshair spread={spread} />}
      <WeaponBar active={slot} name={gunName} slots={slotNames} />
      <HealthBar hp={hp} helmet={helmet} />
      <PickupToast pickup={pickup} />
      {!dead && <BackpackBar />}
      <HurtFlash at={hurtAt} />
      <FlashOverlay until={flashUntil} ms={flashMs} />
      <DamageArrow at={hurtAt} dir={hurtDir} />
      <ProtectionBadge until={protectedUntil} />
      {!dead && <NearbyAlert />}
      {dead && <DeathScreen respawnIn={respawnIn} killer={killerText} killcam={killcam} />}
      <HitMarker kind={hit?.kind ?? null} at={hit?.at ?? 0} />
      {mag > 0 && <AmmoCounter ammo={ammo} mag={mag} isReloading={reloading} />}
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
