import { useEffect, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { getLobby } from '../game/boot'
import { MODES } from '../game/lobbyConfig'
import { useWorldReady } from '../game/worldReady'
import { MAP, MAPS } from '../map/theme'

/** All true: each line is something the game really does. */
const TIPS = [
  'Medkits, bandages and inhalers go in your backpack. You start with 2 medkits and 2 inhalers.',
  'Armor and helmets apply the moment you pick them up.',
  'A gun you pick up in the match replaces your primary weapon.',
  'One player is marked as the secret bounty each round. The target is revealed after the match.',
  'A crate’s roll stays encrypted until you open it.',
]
const TIP_MS = 4500

/** What is being loaded right now, in words a player understands. */
function stageOf(item: string | undefined, building: boolean): string {
  if (building) return 'Building the town'
  if (!item) return 'Getting ready'
  if (/\.(glb|gltf)$/i.test(item)) return 'Loading models'
  if (/\.(png|jpe?g|webp|hdr|ktx2?)$/i.test(item)) return 'Loading textures'
  if (/\.(mp3|ogg|wav)$/i.test(item)) return 'Loading sounds'
  return 'Loading'
}

/** Roughly how many files a map loads: files are discovered as it goes, so the loader's own total keeps growing. */
const EXPECTED_FILES = 150
/** How long a load typically takes (s), for the part of the bar that creeps on time alone. */
const TYPICAL_SEC = 14
const TICK_MS = 200

/**
 * One climb from 0 to 100. The loader's own percentage restarts with every new batch of files, so this takes the
 * larger of files-so-far and time-so-far, never goes backwards, and reaches 100 only when the world is ready.
 */
function useSteadyPercent(done: boolean, files: number): number {
  const [ticks, setTicks] = useState(0)
  const best = useRef(0)
  useEffect(() => {
    const id = setInterval(() => setTicks((t) => t + 1), TICK_MS)
    return () => clearInterval(id)
  }, [])
  const byTime = 1 - Math.exp((-ticks * TICK_MS) / 1000 / TYPICAL_SEC)
  best.current = done ? 100 : Math.max(best.current, Math.floor(Math.min(0.99, Math.max(files * 0.8, byTime)) * 100))
  return best.current
}

/** Full-screen loading screen: the town, map and mode, real asset progress, a rotating tip. Fades out once everything is ready. */
export function Loader() {
  const { active, progress, item, loaded, total } = useProgress()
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
  const pct = useSteadyPercent(done, loaded / Math.max(total, EXPECTED_FILES))
  if (gone) return null
  const mode = MODES[getLobby().mode]
  return (
    <div
      className="absolute inset-0 z-50 overflow-hidden bg-[#0b0d10] font-ui text-ink transition-opacity duration-700"
      style={{ opacity: done ? 0 : 1 }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Loading"
    >
      <img src={MAPS[MAP].image} alt="" className="absolute inset-0 h-full w-full animate-[load-zoom_14s_ease-out_both] object-cover" />
      <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(6,7,9,0.95),rgba(6,7,9,0.25)_45%,rgba(6,7,9,0.55))]" />
      <div className="absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-black/70 to-transparent" />
      <div className="absolute left-6 top-6 font-display text-2xl font-extrabold uppercase tracking-[0.12em] text-white sm:left-12 sm:top-9 sm:text-3xl">
        <img src="/logo.svg" alt="" className="mr-3 inline-block h-[1.5em] w-[1.5em] align-middle" />Cipher<span className="ml-2 text-accent">Gulch</span>
      </div>
      <div className="absolute inset-x-0 bottom-0 px-6 pb-7 sm:px-12 sm:pb-10">
        <div className="flex items-center gap-3 text-base font-semibold uppercase tracking-[0.3em] text-accent">
          <span className="h-[3px] w-10 bg-accent" />
          {mode.label}
          <span className="ml-auto text-sm tracking-[0.2em] text-fhe">Built with Zama FHEVM</span>
        </div>
        <h1 className="mt-1 text-6xl font-extrabold uppercase leading-[0.9] tracking-wide text-white sm:text-8xl [@media(max-height:520px)]:text-5xl">{MAPS[MAP].name}</h1>
        <p className="mt-2 text-lg uppercase tracking-[0.12em] text-ink/70 [@media(max-height:520px)]:hidden">{MAPS[MAP].blurb}</p>
        <p className="mt-5 min-h-[3.5rem] max-w-2xl border-l-2 border-white/25 pl-3 text-lg leading-snug text-ink/85 sm:text-xl [@media(max-height:520px)]:mt-2 [@media(max-height:520px)]:min-h-0 [@media(max-height:520px)]:text-base">{TIPS[tip]}</p>
        <div className="mt-4 flex items-baseline justify-between text-base font-semibold uppercase tracking-[0.2em]">
          <span className="text-ink/70">{stageOf(item, progress >= 100 && !active && !worldReady)}</span>
          <span className="text-2xl tabular-nums text-white">{pct}%</span>
        </div>
        <div className="mt-1.5 h-[3px] bg-white/15">
          <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  )
}
