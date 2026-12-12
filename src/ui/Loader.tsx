import { useEffect, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { getLobby } from '../game/boot'
import { MODES } from '../game/lobbyConfig'
import { useWorldReady } from '../game/worldReady'
import { LoadScreen } from './LoadScreen'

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
  return (
    <div
      className="absolute inset-0 z-50 font-ui text-ink transition-opacity duration-700"
      style={{ opacity: done ? 0 : 1 }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Loading"
    >
      <LoadScreen mode={MODES[getLobby().mode].label} stage={stageOf(item, progress >= 100 && !active && !worldReady)} pct={pct} tip={TIPS[tip]} />
    </div>
  )
}
