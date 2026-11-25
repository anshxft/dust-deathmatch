import type { Difficulty } from './brain'

/**
 * How a bot fights like a person rather than a metronome: bursts sized to the range, strafes of varying length
 * (with the odd planted stop to take a careful shot), smooth speed changes, and a moving-accuracy penalty that
 * makes "stop, then shoot" worth it at range. Pure functions so the rhythm can be tested.
 */

export type Rand = () => number

/** Each bot plays a little differently for its whole life. */
export type Personality = {
  /** 0 holds ground and picks shots, 1 pushes in and sprays */
  aggression: number
  /** chance a strafe segment is a planted stop instead of a side-step */
  patience: number
}

export function makePersonality(rand: Rand): Personality {
  return { aggression: 0.2 + rand() * 0.7, patience: 0.1 + rand() * 0.35 }
}

const CLOSE_M = 10
const FAR_M = 25

/** Shots in the next burst and the breath taken after it: long sprays up close, taps at range. */
export function nextBurst(dist: number, d: Difficulty, rand: Rand): { shots: number; pause: number } {
  const base = dist < CLOSE_M ? d.burstShots + 3 : dist < FAR_M ? d.burstShots : Math.max(1, Math.round(d.burstShots / 2))
  const shots = Math.max(1, Math.min(12, base + Math.round(rand() * 2 - 1)))
  const rangeK = dist < CLOSE_M ? 0.45 : dist < FAR_M ? 1 : 1.4
  return { shots, pause: d.burstPause * rangeK * (0.6 + rand() * 0.8) }
}

export type Strafe = { dir: -1 | 0 | 1; until: number }

/** Next side-step: short quick jiggles up close, longer moves or planted holds further out. */
export function nextStrafe(now: number, dist: number, p: Personality, prevDir: -1 | 0 | 1, rand: Rand): Strafe {
  const close = dist < CLOSE_M
  const hold = rand() < (close ? p.patience * 0.3 : p.patience)
  // usually reverse (the classic A-D jiggle), sometimes keep going the same way
  const keep = rand() < 0.3 && prevDir !== 0
  const dir: -1 | 0 | 1 = hold ? 0 : keep ? prevDir : prevDir === 0 ? (rand() < 0.5 ? -1 : 1) : (-prevDir as -1 | 1)
  const len = close ? 0.25 + rand() * 0.45 : 0.5 + rand() * 1.1
  return { dir, until: now + (hold ? len * 0.8 : len) }
}

/** Move `v` toward `target` no faster than `accel` per second (feet take time to start and stop). */
export function approach(v: number, target: number, accel: number, dt: number): number {
  const step = accel * dt
  return Math.abs(target - v) <= step ? target : v + Math.sign(target - v) * step
}

/** Extra aim error (rad) for shooting on the move, like any rifle: nothing standing still, ~0.05 at a run. */
export function movingSpread(speed: number): number {
  return Math.min(0.06, Math.max(0, speed - 0.3) * 0.022)
}

/** At range a careful bot plants its feet for the burst; up close it keeps moving and sprays. */
export function plantsForBurst(dist: number, p: Personality): boolean {
  return dist > CLOSE_M + 2 && p.aggression < 0.75
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** Legs can lead the torso by this much before the bot walks backwards instead. */
const MAX_LEG_TWIST = (70 * Math.PI) / 180

/**
 * Split a facing (torso/gun) and a direction of travel into what the body animation needs: how far the legs
 * turn from the torso, and whether to play the walk backwards (retreating while still aiming forward).
 */
export function legPose(facingYaw: number, moveYaw: number): { legTurn: number; reverse: boolean } {
  const d = wrap(moveYaw - facingYaw)
  if (Math.abs(d) <= Math.PI - MAX_LEG_TWIST + 0.35) return { legTurn: Math.max(-MAX_LEG_TWIST, Math.min(MAX_LEG_TWIST, d)), reverse: false }
  // moving mostly backwards: face the legs opposite to travel and run the cycle in reverse
  const back = wrap(d + Math.PI)
  return { legTurn: Math.max(-MAX_LEG_TWIST, Math.min(MAX_LEG_TWIST, back)), reverse: true }
}
