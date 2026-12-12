import { useEffect, useState } from 'react'
import { DEPLOY_MIN_MS, deployGate, shouldLift } from '../game/deployGate'
import { endDeploy, hasStarted, isMatchLive, useMatch } from '../game/matchStore'
import { getLobby } from '../game/boot'
import { MODES } from '../game/lobbyConfig'
import { LoadScreen } from './LoadScreen'

/** A frame quicker than this counts as smooth. */
const SMOOTH_MS = 55

/**
 * Covers the first seconds of a match, when the GPU is still uploading what the player is about to see and the frame
 * rate stutters, and the auto graphics quality finds its level. The game renders behind it; bots and the clock wait
 * until it lifts.
 */
export function DeployScreen() {
  const waiting = useMatch((m) => hasStarted() && !isMatchLive() && !m.over)
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    if (!waiting) return
    const from = performance.now()
    let prev = from
    let smooth = 0
    let id = 0
    const loop = (now: number) => {
      smooth = now - prev < SMOOTH_MS ? smooth + 1 : 0
      prev = now
      const elapsed = now - from
      if (shouldLift({ elapsedMs: elapsed, smoothFrames: smooth, probing: deployGate.probing })) {
        endDeploy()
        window.dispatchEvent(new Event('deployed'))
        return
      }
      // eases towards full without reaching it: how long it takes depends on the PC
      setProgress(Math.min(0.95, 1 - Math.exp(-elapsed / DEPLOY_MIN_MS)))
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [waiting])
  if (!waiting) return null
  return (
    <div role="status" aria-label="Deploying" className="absolute inset-0 z-50 font-ui text-ink">
      <LoadScreen mode={MODES[getLobby().mode].label} stage="Deploying" pct={Math.round(progress * 100)} />
    </div>
  )
}
