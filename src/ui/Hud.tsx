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

const HIT_MARKER_MS = 150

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

/** Window radius (vmin), how dark the world around it is, and the barrel's thickness: the world stays visible. */
const OPTICS = {
  sniper: { r: 40, dim: 0.5, ring: 2.6 },
  '4x': { r: 34, dim: 0.38, ring: 2.4 },
  '2x': { r: 29, dim: 0.18, ring: 1.6 },
} as const

function Reticle({ kind }: { kind: keyof typeof OPTICS }) {
  if (kind === '2x') {
    return (
      <g fill="none" stroke="#ff4a3a" strokeWidth="0.5">
        <circle r="7" />
        <path d="M0 -10V-7M0 7V10M-10 0H-7M7 0H10" />
        <circle r="0.8" fill="#ff4a3a" stroke="none" />
      </g>
    )
  }
  if (kind === '4x') {
    return (
      <g fill="none">
        <path d="M-50 0H-14M14 0H50M0 50V22" stroke="#111" strokeWidth="1.2" />
        <path d="M0 4V22M-3 8H3M-2.2 13H2.2M-1.5 18H1.5M-14 0H-6M6 0H14" stroke="#111" strokeWidth="0.35" />
        <path d="M-3.2 3.8L0 0L3.2 3.8" stroke="#ff4a3a" strokeWidth="0.8" />
      </g>
    )
  }
  return (
    <g fill="none" stroke="#0a0a0a">
      <path d="M-50 0H-18M18 0H50M0 18V50M0 -50V-18" strokeWidth="1.1" />
      <path d="M-18 0H18M0 -18V18" strokeWidth="0.22" />
      {[-12, -8, -4, 4, 8, 12].map((t) => (
        <path key={t} d={`M${t} -1V1M-1 ${t}H1`} strokeWidth="0.25" />
      ))}
      <circle r="0.55" fill="#ff4a3a" stroke="none" />
    </g>
  )
}

/** Looking through a scope: its black barrel as a ring, glass inside, the town still there (dimmed) around it. */
export function ScopeOverlay({ kind }: { kind: keyof typeof OPTICS }) {
  const { r, dim, ring } = OPTICS[kind]
  const v = (n: number) => `${n}vmin`
  const stops = [
    `transparent ${v(r * 0.82)}`, `rgba(0,0,0,0.45) ${v(r)}`, `#08080a ${v(r + 0.1)}`, `#2b2b30 ${v(r + ring * 0.4)}`,
    `#0b0b0d ${v(r + ring)}`, `rgba(0,0,0,${dim}) ${v(r + ring + 0.2)}`,
  ]
  return (
    <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle at center, ${stops.join(', ')})` }}>
      <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: v(r * 2), height: v(r * 2) }} viewBox="-50 -50 100 100">
        <Reticle kind={kind} />
      </svg>
    </div>
  )
}

export function WeaponBar({ active, name, slots }: { active: number; name: string; slots: string[] }) {
  return (
    <div data-hud="weaponbar" className="pointer-events-none absolute bottom-6 left-8 select-none font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]">
      <div className="mb-1 text-2xl font-bold uppercase tracking-wider">{name}</div>
      <div className="flex gap-2 text-xs">
        {slots.map((label, i) => (
          <span key={i} className={i === active ? 'rounded bg-[#c98a3e]/80 px-2 py-0.5 text-black' : 'rounded px-2 py-0.5 opacity-60'}>
            {i + 1} {label}
          </span>
        ))}
      </div>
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

export function AmmoCounter({ ammo, mag, isReloading }: { ammo: number; mag: number; isReloading: boolean }) {
  return (
    <div data-hud="ammo" className="pointer-events-none absolute bottom-6 right-8 select-none text-right font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]">
      <span className="text-5xl font-bold">{isReloading ? '--' : ammo}</span>
      <span className="ml-2 text-xl opacity-70">/ {mag}</span>
      {isReloading && <div className="text-sm uppercase tracking-widest opacity-80">reloading</div>}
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
    <div data-hud="backpack" className="pointer-events-none absolute bottom-40 left-8 flex gap-1.5 font-mono text-xs text-[#f4ead8]">
      {ITEM_KEYS.map(([item, key, name]) => (
        <div key={item} className={`rounded border px-2 py-1 ${pack[item] ? 'border-white/25 bg-black/45' : 'border-white/10 bg-black/25 opacity-50'}`}>
          <span className="mr-1 text-[#d4913f]">{key}</span>
          {name} ×{pack[item]}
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
    <div data-hud="toast" className="pointer-events-none absolute bottom-52 left-8 rounded-sm border-l-2 border-[#7fd17a] bg-black/55 px-3 py-1.5 font-mono text-sm text-[#f4ead8]">
      + {pickup.label}
    </div>
  )
}

function HealthBar({ hp, helmet }: { hp: number; helmet: boolean }) {
  const color = hp > MAX_HP / 2 ? '#7fd17a' : hp > MAX_HP / 4 ? '#ffd34d' : '#ff5a4a'
  return (
    <div data-hud="health" className="pointer-events-none absolute bottom-24 left-8 w-48 select-none font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]">
      <div className="mb-1 flex items-baseline gap-3 text-3xl font-bold">
        {hp}
        {hp > MAX_HP && <span className="text-xs font-normal tracking-widest text-[#6fb3ff]">ARMOR</span>}
        {helmet && <span className="text-xs font-normal tracking-widest text-[#c9c9a8]">HELMET</span>}
      </div>
      <div className="h-2 w-full rounded bg-black/50">
        <div className="h-2 rounded" style={{ width: Math.min(100, (hp / MAX_HP) * 100) + '%', background: hp > MAX_HP ? '#6fb3ff' : color }} />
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
      <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded-sm border border-red-500/60 bg-black/55 px-3 py-1 font-mono text-xs tracking-[0.2em] text-red-300 animate-pulse">
        ENEMY NEARBY · {Math.round(near.dist)} M
      </div>
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${near.dir}rad)` }}>
        <div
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
    <div className="pointer-events-none absolute left-1/2 top-[62%] -translate-x-1/2 rounded bg-[#2b6fb3]/70 px-3 py-1 font-mono text-sm font-bold text-white">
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
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#3a0a05]/45 text-[#f4ead8] [text-shadow:0_2px_6px_#000]">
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
      {scoped ? <ScopeOverlay kind={scoped} /> : aiming ? <AimDot /> : <Crosshair spread={spread} />}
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

/**
 * Always-on frame meter: frames per second, the slowest frame of the last second (that is what reads as lag even
 * when the average is fine), and what the renderer drew (draw calls, triangles) at which quality level.
 */
export function FpsMeter() {
  const [s, setS] = useState({ fps: 0, worst: 0, calls: 0, tris: 0, quality: '', gpu: '' })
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
        setS({ fps: Math.round((frames * 1000) / (now - last)), worst: Math.round(worst), calls: perfStats.calls, tris: perfStats.triangles, quality: perfStats.quality, gpu: perfStats.gpu })
        frames = 0
        worst = 0
        last = now
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [])
  const color = s.fps >= 55 ? '#7CFC8A' : s.fps >= 35 ? '#FFD34D' : '#FF5A4A'
  return (
    // left, under the radar: clear of the leaderboard (top right), health and items (bottom left), ammo (bottom right)
    <div className="pointer-events-none absolute left-3 top-44 z-50 rounded bg-black/60 px-2 py-1 font-mono text-xs leading-tight text-white/70">
      <div className="text-sm font-bold" style={{ color }}>
        {s.fps} FPS
      </div>
      <div>worst {s.worst} ms</div>
      <div>
        {s.calls} draws · {(s.tris / 1e6).toFixed(2)}M tris
      </div>
      <div>quality {s.quality}</div>
      {s.gpu && <div className="text-white/50">{s.gpu}</div>}
    </div>
  )
}
