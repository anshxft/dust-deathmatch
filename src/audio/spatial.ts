/** Pure helpers for positional sound: footstep cadence per moving actor. */
export const BOT_STEP_DISTANCE = 2.4
/** teleports (respawn) must not count as walking */
const MAX_STEP_JUMP = 3

export type StepTracker = Map<string, { x: number; z: number; acc: number }>

/** Feeds an actor position; returns true when a footstep should play. */
export function trackStep(t: StepTracker, id: string, x: number, z: number): boolean {
  const prev = t.get(id)
  if (!prev) {
    t.set(id, { x, z, acc: 0 })
    return false
  }
  const d = Math.hypot(x - prev.x, z - prev.z)
  const acc = d > MAX_STEP_JUMP ? 0 : prev.acc + d
  const due = acc >= BOT_STEP_DISTANCE
  t.set(id, { x, z, acc: due ? 0 : acc })
  return due
}

/** Latest camera pose (x, z and flat look direction), written each frame by SpatialAudio; read by the radar. */
export const listenerPose = { x: 0, y: 0, z: 0, fx: 0, fz: -1 }
