import { useEffect, useState } from 'react'
import { useHud, type HitKind } from './hudStore'

const HIT_MARKER_MS = 150

export function Crosshair({ spread }: { spread: number }) {
  const gap = 4 + Math.min(spread * 500, 40)
  const arm = 'absolute bg-[#f4ead8] shadow-[0_0_2px_#000]'
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
      <div className={`${arm} h-[2px] w-[8px]`} style={{ left: gap, top: -1 }} />
      <div className={`${arm} h-[2px] w-[8px]`} style={{ left: -gap - 8, top: -1 }} />
      <div className={`${arm} h-[8px] w-[2px]`} style={{ top: gap, left: -1 }} />
      <div className={`${arm} h-[8px] w-[2px]`} style={{ top: -gap - 8, left: -1 }} />
    </div>
  )
}

export function AimDot() {
  return <div className="pointer-events-none absolute left-1/2 top-1/2 h-[4px] w-[4px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff4a3a] shadow-[0_0_3px_#000]" />
}

export function ScopeOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at center, transparent 0 33vmin, #000 33.3vmin)' }}>
      <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-black/80" />
      <div className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-black/80" />
    </div>
  )
}

const SLOTS = ['Rifle', 'Pistol', 'Sniper']

export function WeaponBar({ active, name }: { active: number; name: string }) {
  return (
    <div className="pointer-events-none absolute bottom-6 left-8 select-none font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]">
      <div className="mb-1 text-2xl font-bold uppercase tracking-wider">{name}</div>
      <div className="flex gap-2 text-xs">
        {SLOTS.map((label, i) => (
          <span key={label} className={i === active ? 'rounded bg-[#c98a3e]/80 px-2 py-0.5 text-black' : 'rounded px-2 py-0.5 opacity-60'}>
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
    <div className="pointer-events-none absolute bottom-6 right-8 select-none text-right font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]">
      <span className="text-5xl font-bold">{isReloading ? '--' : ammo}</span>
      <span className="ml-2 text-xl opacity-70">/ {mag}</span>
      {isReloading && <div className="text-sm uppercase tracking-widest opacity-80">reloading</div>}
    </div>
  )
}

function HealthBar({ hp }: { hp: number }) {
  const color = hp > 50 ? '#7fd17a' : hp > 25 ? '#ffd34d' : '#ff5a4a'
  return (
    <div className="pointer-events-none absolute bottom-24 left-8 w-48 select-none font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]">
      <div className="mb-1 text-3xl font-bold">{hp}</div>
      <div className="h-2 w-full rounded bg-black/50">
        <div className="h-2 rounded" style={{ width: hp + '%', background: color }} />
      </div>
    </div>
  )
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

function DeathScreen({ respawnIn }: { respawnIn: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#3a0a05]/45 text-[#f4ead8] [text-shadow:0_2px_6px_#000]">
      <div className="text-5xl font-bold uppercase tracking-widest">You died</div>
      <div className="mt-3 font-mono text-lg">Respawn in {respawnIn}</div>
    </div>
  )
}

function Score({ kills, deaths }: { kills: number; deaths: number }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 select-none rounded bg-black/40 px-3 py-1 font-mono text-sm text-[#f4ead8]">
      K {kills} · D {deaths}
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
  const dead = useHud((s) => s.dead)
  const respawnIn = useHud((s) => s.respawnIn)
  const hurtAt = useHud((s) => s.hurtAt)
  const kills = useHud((s) => s.kills)
  const deaths = useHud((s) => s.deaths)
  const scoped = useHud((s) => s.scoped)
  const gunName = useHud((s) => s.gunName)
  const slot = useHud((s) => s.slot)
  return (
    <>
      {scoped ? <ScopeOverlay /> : aiming ? <AimDot /> : <Crosshair spread={spread} />}
      <WeaponBar active={slot} name={gunName} />
      <HealthBar hp={hp} />
      <Score kills={kills} deaths={deaths} />
      <HurtFlash at={hurtAt} />
      {dead && <DeathScreen respawnIn={respawnIn} />}
      <HitMarker kind={hit?.kind ?? null} at={hit?.at ?? 0} />
      <AmmoCounter ammo={ammo} mag={mag} isReloading={reloading} />
    </>
  )
}

export function FpsMeter() {
  const [fps, setFps] = useState(0)
  useEffect(() => {
    let frames = 0
    let last = performance.now()
    let id = 0
    const loop = (now: number) => {
      frames += 1
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)))
        frames = 0
        last = now
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [])
  const color = fps >= 55 ? '#7CFC8A' : fps >= 35 ? '#FFD34D' : '#FF5A4A'
  return (
    <div className="pointer-events-none absolute right-3 top-3 z-50 rounded bg-black/60 px-2 py-1 font-mono text-sm" style={{ color }}>
      {fps} FPS
    </div>
  )
}

export function ClickToPlay() {
  const [locked, setLocked] = useState(false)
  useEffect(() => {
    const onChange = () => setLocked(document.pointerLockElement !== null)
    document.addEventListener('pointerlockchange', onChange)
    return () => document.removeEventListener('pointerlockchange', onChange)
  }, [])
  if (locked) return null
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
      <div className="text-center text-[#f4ead8] [text-shadow:0_2px_6px_#000]">
        <div className="text-4xl font-bold tracking-wide">Click to play</div>
        <div className="mt-3 text-sm opacity-80">WASD move · Mouse aim · Click shoot · R reload · Space jump · Right-click zoom · 1/2/3 or wheel switch gun · Shift sprint · Ctrl crouch · C walk · Esc pause</div>
      </div>
    </div>
  )
}
