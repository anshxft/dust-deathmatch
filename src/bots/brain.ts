export type Difficulty = {
  /** seconds of continuous sight before the first shot */
  reaction: number
  /** seconds for aim error to settle */
  aimSettle: number
  /** initial aim error in radians */
  baseError: number
  /** chance an aimed shot goes for the head */
  headChance: number
  /** max engage distance in metres */
  range: number
  /** throws grenades now and then */
  throwsNades: boolean
  /** how fast the aim can swing toward the target, rad/s (humans lag behind a strafing target) */
  trackRate: number
  /** hand sway amplitude, rad */
  sway: number
  /** shots per burst before a pause */
  burstShots: number
  /** seconds between bursts */
  burstPause: number
  /** extra error per shot inside a burst (spray drift), rad */
  sprayDrift: number
  /** share of normal rifle damage a bot's bullet does (bots fire fast bursts, so they hit softer than you) */
  damageMult: number
}

export type DifficultyName = 'easy' | 'normal' | 'pro'

export const DIFFICULTY: Record<DifficultyName, Difficulty> = {
  easy: { reaction: 0.6, aimSettle: 1.3, baseError: 0.12, headChance: 0.04, range: 26, throwsNades: false, trackRate: 1.5, sway: 0.07, burstShots: 3, burstPause: 1.1, sprayDrift: 0.025, damageMult: 0.5 },
  normal: { reaction: 0.42, aimSettle: 0.9, baseError: 0.08, headChance: 0.12, range: 36, throwsNades: true, trackRate: 2.5, sway: 0.04, burstShots: 4, burstPause: 0.7, sprayDrift: 0.016, damageMult: 0.6 },
  pro: { reaction: 0.28, aimSettle: 0.6, baseError: 0.05, headChance: 0.25, range: 48, throwsNades: true, trackRate: 4, sway: 0.02, burstShots: 6, burstPause: 0.4, sprayDrift: 0.01, damageMult: 0.75 },
}

export type BotMode = 'roam' | 'investigate' | 'engage' | 'cover' | 'flee'

export type Perception = {
  targetVisible: boolean
  targetDist: number
  hp: number
  underFire: boolean
  heardShotAt: [number, number] | null
  /** the bot's gun is mid-reload: a person ducks out of sight for that */
  reloading?: boolean
}

export type BrainState = {
  mode: BotMode
  /** seconds the current target has been continuously visible */
  seenFor: number
  wantsFire: boolean
}

/** Bot headshots multiply body damage by this instead of the rifle's 3x. */
export const BOT_HEAD_MULT = 2

/** Damage one bot bullet does: softened by difficulty, and a gentler headshot multiplier than the player's rifle. */
export function botBulletDamage(body: number, isHead: boolean, d: Difficulty): number {
  return Math.max(1, Math.round(body * d.damageMult * (isHead ? BOT_HEAD_MULT : 1)))
}

export function initialBrain(): BrainState {
  return { mode: 'roam', seenFor: 0, wantsFire: false }
}

const FLEE_HP = 25
const COVER_HP = 50
/** Reloading with an enemy closer than this sends the bot behind cover first. */
const RELOAD_COVER_M = 25

export function decide(prev: BrainState, p: Perception, d: Difficulty, dt: number): BrainState {
  const visible = p.targetVisible && p.targetDist <= d.range
  const seenFor = visible ? prev.seenFor + dt : 0

  if (p.hp <= FLEE_HP) return { mode: 'flee', seenFor, wantsFire: visible && seenFor >= d.reaction && p.targetDist < 12 }
  if (p.hp <= COVER_HP && p.underFire) return { mode: 'cover', seenFor, wantsFire: false }
  if (p.reloading && visible && p.targetDist < RELOAD_COVER_M) return { mode: 'cover', seenFor, wantsFire: false }
  if (visible) return { mode: 'engage', seenFor, wantsFire: seenFor >= d.reaction }
  if (p.heardShotAt) return { mode: 'investigate', seenFor, wantsFire: false }
  return { mode: prev.mode === 'investigate' ? 'investigate' : 'roam', seenFor, wantsFire: false }
}

/** Error per metre of distance: far shots spread like a real rifle in a hurry. */
const ERROR_PER_M = 0.0016

/**
 * Aim error starts at baseError and settles to 15 % of it over aimSettle seconds of tracking,
 * plus a distance term so long-range kills are rare.
 */
export function aimErrorRad(seenFor: number, d: Difficulty, distanceM = 0): number {
  const t = Math.min(1, seenFor / d.aimSettle)
  return d.baseError * (1 - 0.85 * t) + distanceM * ERROR_PER_M
}

/** Swing the current aim [yaw, pitch] toward the desired aim, no faster than `rate` rad/s. */
export function stepAim(current: [number, number], desired: [number, number], rate: number, dt: number): [number, number] {
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  const dy = wrap(desired[0] - current[0])
  const dp = desired[1] - current[1]
  const dist = Math.hypot(dy, dp)
  const max = rate * dt
  if (dist <= max || dist === 0) return [current[0] + dy, desired[1]]
  return [current[0] + (dy / dist) * max, current[1] + (dp / dist) * max]
}

export type BurstState = { shots: number; pauseLeft: number }

export function initialBurst(): BurstState {
  return { shots: 0, pauseLeft: 0 }
}

/** Short controlled bursts with pauses, like a person managing recoil. */
export function burstStep(prev: BurstState, d: Difficulty, dt: number, wantFire: boolean, shotsJustFired: number): { state: BurstState; mayFire: boolean } {
  let { shots, pauseLeft } = prev
  shots += shotsJustFired
  if (shots >= d.burstShots) {
    shots = 0
    pauseLeft = d.burstPause
  }
  if (!wantFire && pauseLeft <= 0) shots = 0
  pauseLeft = Math.max(0, pauseLeft - dt)
  return { state: { shots, pauseLeft }, mayFire: wantFire && pauseLeft <= 0 }
}
