import { useEffect, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { getLobby } from '../game/boot'
import { MODES } from '../game/lobbyConfig'
import { useWorldReady } from '../game/worldReady'

/** All true: each line is something the game really does. */
const TIPS = [
  'Medkits, bandages and inhalers go in your backpack. You start with 2 medkits and 2 inhalers.',
  'Armor and helmets apply the moment you pick them up.',
  'A gun you pick up in the match replaces your primary weapon.',
  'One player is marked as the secret bounty each round. The target is revealed after the match.',
  'A crate’s roll stays encrypted until you open it.',
]
const TIP_MS = 4500
const MAP_NAME = 'Dust Town'

/** What is being loaded right now, in words a player understands. */
function stageOf(item: string | undefined, building: boolean): string {
  if (building) return 'Building the town'
  if (!item) return 'Getting ready'
  if (/\.(glb|gltf)$/i.test(item)) return 'Loading models'
  if (/\.(png|jpe?g|webp|hdr|ktx2?)$/i.test(item)) return 'Loading textures'
  if (/\.(mp3|ogg|wav)$/i.test(item)) return 'Loading sounds'
  return 'Loading'
}

/** Full-screen loading screen: the town, map and mode, real asset progress, a rotating tip. Fades out once everything is ready. */
export function Loader() {
  const { active, progress, item } = useProgress()
  const worldReady = useWorldReady()
  const [gone, setGone] = useState(false)
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length))
  // files can finish before the world is built: wait for both
  const done = worldReady && !active
  useEffect(() => {
    if (!done) return
    const id = setTimeout(() => setGone(true), 700)
    return () => clearTimeout(id)
  }, [done])
  useEffect(() => {
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), TIP_MS)
    return () => clearInterval(id)
  }, [])
  if (gone) return null
  const pct = done ? 100 : Math.min(99, Math.round(progress))
  const mode = MODES[getLobby().mode]
  return (
    <div
      className="absolute inset-0 z-50 overflow-hidden bg-[#1c140e] font-ui text-ink transition-opacity duration-700"
      style={{ opacity: done ? 0 : 1 }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Loading"
    >
      <img src="/loading-town.jpg" alt="" className="absolute inset-0 h-full w-full scale-105 object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/45" />
      <div className="absolute left-6 top-6 sm:left-10 sm:top-8">
        <div className="font-display text-xl text-[#f1d6a6] sm:text-2xl">Dust Deathmatch</div>
      </div>
      <div className="absolute inset-x-0 bottom-0 grid gap-5 px-6 pb-8 sm:px-10 sm:pb-10 lg:grid-cols-[1fr_minmax(320px,520px)] lg:items-end">
        <div>
          <div className="text-base font-semibold uppercase tracking-[0.25em] text-accent">{mode.label}</div>
          <h1 className="text-5xl font-bold uppercase leading-none tracking-wide sm:text-7xl">{MAP_NAME}</h1>
          <p className="mt-3 min-h-[3.5rem] max-w-xl text-lg leading-snug text-ink/80 sm:text-xl">{TIPS[tip]}</p>
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between text-base font-semibold uppercase tracking-wider">
            <span className="text-ink/80">{stageOf(item, progress >= 100 && !worldReady)}</span>
            <span className="tabular-nums text-accent">{pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded bg-white/15">
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
    </div>
  )
}
