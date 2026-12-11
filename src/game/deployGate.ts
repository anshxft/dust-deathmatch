/**
 * When the deploy screen may lift. Auto graphics quality is measured while the screen is still up, so a step down (and
 * the jolt it causes) happens out of sight instead of a few seconds into the match.
 */
export const DEPLOY_MIN_MS = 4000
export const DEPLOY_MAX_MS = 16000
/** Lifts once this many frames in a row were quick enough to feel playable. */
export const SMOOTH_FRAMES = 30

/** `probing` is true while the frame-rate guard has not yet accepted the current quality level. */
export const deployGate = { probing: false }

export function shouldLift({ elapsedMs, smoothFrames, probing }: { elapsedMs: number; smoothFrames: number; probing: boolean }): boolean {
  if (elapsedMs >= DEPLOY_MAX_MS) return true
  return !probing && elapsedMs >= DEPLOY_MIN_MS && smoothFrames >= SMOOTH_FRAMES
}
