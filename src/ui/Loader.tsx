import { useEffect, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { useWorldReady } from '../game/worldReady'

/** Full-screen loading card with real asset progress; fades out once everything has loaded. */
export function Loader() {
  const { active, progress, item } = useProgress()
  const [gone, setGone] = useState(false)
  const worldReady = useWorldReady()
  // files can finish before the world is built: wait for both
  const done = worldReady && !active
  useEffect(() => {
    if (!done) return
    const id = setTimeout(() => setGone(true), 600)
    return () => clearTimeout(id)
  }, [done])
  if (gone) return null
  const pct = Math.round(progress)
  const file = item?.split('/').pop() ?? ''
  return (
    <div
      className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#1c140e] font-mono text-[#f4ead8] transition-opacity duration-500"
      style={{ opacity: done ? 0 : 1 }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Loading"
    >
      <div className="mb-6 px-4 text-center text-2xl font-bold uppercase tracking-[0.2em] sm:text-4xl sm:tracking-[0.3em] text-[#e0a75a]">Dust Deathmatch</div>
      <div className="h-2 w-72 overflow-hidden rounded bg-white/10">
        <div className="h-full bg-[#c98a3e] transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 text-sm opacity-70">
        {pct >= 100 && !worldReady ? 'Building the town…' : <>Loading {pct}% {file && <span className="opacity-60">· {file}</span>}</>}
      </div>
    </div>
  )
}
