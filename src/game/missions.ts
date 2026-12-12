import type { KillLog } from './match'

export type MissionReward = { heal?: number; damage?: { mult: number; sec: number } }
export type Mission = { id: 'first' | 'head' | 'streak' | 'crates'; title: string; goal: number; xp: number; rewardText: string; reward: MissionReward }
export type MissionProgress = Mission & { value: number; done: boolean }

/** Four small jobs in every match. Each pays XP and an immediate boost. */
export const MISSIONS: readonly Mission[] = [
  { id: 'first', title: 'Get your first kill', goal: 1, xp: 40, rewardText: '+40 XP and 50 health', reward: { heal: 50 } },
  { id: 'head', title: 'Land 2 headshot kills', goal: 2, xp: 80, rewardText: '+80 XP and 30 s damage boost', reward: { damage: { mult: 1.3, sec: 30 } } },
  { id: 'streak', title: '3 kills without dying', goal: 3, xp: 120, rewardText: '+120 XP and full health', reward: { heal: 200 } },
  { id: 'crates', title: 'Open 2 crates', goal: 2, xp: 80, rewardText: '+80 XP and 75 health', reward: { heal: 75 } },
]

function bestStreak(log: readonly KillLog[], me: string): number {
  let now = 0
  let best = 0
  for (const k of log) {
    if (k.victim === me) now = 0
    else if (k.killer === me) best = Math.max(best, (now += 1))
  }
  return best
}

/** Read straight from the match log, so there is no second count to fall out of step. */
export function missionProgress(log: readonly KillLog[], me: string, cratesOpened: number): MissionProgress[] {
  const mine = log.filter((k) => k.killer === me && k.victim !== me)
  const values = { first: mine.length, head: mine.filter((k) => k.headshot).length, streak: bestStreak(log, me), crates: cratesOpened }
  return MISSIONS.map((m) => ({ ...m, value: Math.min(m.goal, values[m.id]), done: values[m.id] >= m.goal }))
}
