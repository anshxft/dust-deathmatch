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
}

export type DifficultyName = 'easy' | 'normal' | 'pro'

export const DIFFICULTY: Record<DifficultyName, Difficulty> = {
  easy: { reaction: 0.5, aimSettle: 1.1, baseError: 0.1, headChance: 0.08, range: 28, throwsNades: false },
  normal: { reaction: 0.38, aimSettle: 0.8, baseError: 0.07, headChance: 0.18, range: 38, throwsNades: true },
  pro: { reaction: 0.26, aimSettle: 0.6, baseError: 0.05, headChance: 0.3, range: 50, throwsNades: true },
}

export type BotMode = 'roam' | 'investigate' | 'engage' | 'cover' | 'flee'

export type Perception = {
  targetVisible: boolean
  targetDist: number
  hp: number
  underFire: boolean
  heardShotAt: [number, number] | null
}

export type BrainState = {
  mode: BotMode
  /** seconds the current target has been continuously visible */
  seenFor: number
  wantsFire: boolean
}

export function initialBrain(): BrainState {
  return { mode: 'roam', seenFor: 0, wantsFire: false }
}

const FLEE_HP = 25
const COVER_HP = 50

export function decide(prev: BrainState, p: Perception, d: Difficulty, dt: number): BrainState {
  const visible = p.targetVisible && p.targetDist <= d.range
  const seenFor = visible ? prev.seenFor + dt : 0

  if (p.hp <= FLEE_HP) return { mode: 'flee', seenFor, wantsFire: visible && seenFor >= d.reaction && p.targetDist < 12 }
  if (p.hp <= COVER_HP && p.underFire) return { mode: 'cover', seenFor, wantsFire: false }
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
