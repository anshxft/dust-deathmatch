import { useSyncExternalStore } from 'react'

/**
 * The player's real career, saved in this browser after every finished match. Level, XP and rank are derived from
 * these counters; nothing here is invented.
 */
export type Profile = {
  name: string
  kills: number
  deaths: number
  matches: number
  wins: number
  /** local date (YYYY-MM-DD) the daily counter belongs to, and the kills landed on it */
  dailyDay: string
  dailyKills: number
  /** XP earned from match missions */
  missionXp: number
}

export const DEFAULT_PROFILE: Profile = { name: 'Player', kills: 0, deaths: 0, matches: 0, wins: 0, dailyDay: '', dailyKills: 0, missionXp: 0 }
export const PROFILE_KEY = 'dust-profile-v1'
export const DAILY_KILL_GOAL = 10
export const MAX_NAME = 16

const XP_PER_KILL = 10
const XP_PER_MATCH = 25
const XP_PER_WIN = 100
/** XP needed to reach level n is XP_STEP * (n - 1)^2. */
const XP_STEP = 50
const RANKS: ReadonlyArray<[minLevel: number, name: string]> = [
  [1, 'Greenhorn'],
  [3, 'Deputy'],
  [6, 'Gunslinger'],
  [10, 'Outlaw'],
  [15, 'Legend'],
]

export const xpOf = (p: Profile) => p.kills * XP_PER_KILL + p.matches * XP_PER_MATCH + p.wins * XP_PER_WIN + p.missionXp

/** Level plus how far into it the player is. */
export function levelOf(xp: number): { level: number; into: number; span: number } {
  const level = Math.floor(Math.sqrt(xp / XP_STEP)) + 1
  const floor = XP_STEP * (level - 1) ** 2
  const next = XP_STEP * level ** 2
  return { level, into: xp - floor, span: next - floor }
}

export const rankOf = (level: number) => [...RANKS].reverse().find(([min]) => level >= min)?.[1] ?? RANKS[0][1]

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)

export function sanitizeProfile(raw: unknown): Profile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, MAX_NAME) : ''
  return {
    name: name || DEFAULT_PROFILE.name,
    kills: count(r.kills),
    deaths: count(r.deaths),
    matches: count(r.matches),
    wins: count(r.wins),
    dailyDay: typeof r.dailyDay === 'string' ? r.dailyDay : '',
    dailyKills: count(r.dailyKills),
    missionXp: count(r.missionXp),
  }
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Kills landed today (the counter restarts on a new local day). */
export const dailyKillsOn = (p: Profile, day: string) => (p.dailyDay === day ? p.dailyKills : 0)

/** Pure update after a finished match. */
export function withMatch(p: Profile, m: { kills: number; deaths: number; won: boolean }, day: string): Profile {
  return {
    ...p,
    kills: p.kills + m.kills,
    deaths: p.deaths + m.deaths,
    matches: p.matches + 1,
    wins: p.wins + (m.won ? 1 : 0),
    dailyDay: day,
    dailyKills: dailyKillsOn(p, day) + m.kills,
  }
}

const storage = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function load(): Profile {
  try {
    const text = storage()?.getItem(PROFILE_KEY)
    return sanitizeProfile(text ? JSON.parse(text) : null)
  } catch {
    return DEFAULT_PROFILE
  }
}

let state = load()
const listeners = new Set<() => void>()

function commit(next: Profile): void {
  state = next
  try {
    storage()?.setItem(PROFILE_KEY, JSON.stringify(state))
  } catch {
    // private mode / quota: the profile still applies for this session
  }
  listeners.forEach((l) => l())
}

export const getProfile = () => state
export const recordMatch = (m: { kills: number; deaths: number; won: boolean }) => commit(withMatch(state, m, dayKey(new Date())))
export const addMissionXp = (xp: number) => commit({ ...state, missionXp: state.missionXp + count(xp) })
export const renameProfile = (name: string) => commit(sanitizeProfile({ ...state, name }))

export function useProfile(): Profile {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}
