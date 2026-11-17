export type MatchPlayer = { id: string; name: string }
export type Score = { name: string; kills: number; deaths: number }
export type FeedEntry = { killer: string; victim: string; headshot: boolean; at: number }

export type MatchState = {
  durationSec: number
  killLimit: number
  timeLeft: number
  scores: Record<string, Score>
  feed: FeedEntry[]
  over: boolean
  winner: string | null
}

export const MATCH_SECONDS = 600
export const KILL_LIMIT = 30
const FEED_MAX = 6

export function createMatch(players: MatchPlayer[], durationSec = MATCH_SECONDS, killLimit = KILL_LIMIT): MatchState {
  const scores: Record<string, Score> = {}
  players.forEach((p) => {
    scores[p.id] = { name: p.name, kills: 0, deaths: 0 }
  })
  return { durationSec, killLimit, timeLeft: durationSec, scores, feed: [], over: false, winner: null }
}

export function ranking(m: MatchState): Array<Score & { id: string }> {
  return Object.entries(m.scores)
    .map(([id, s]) => ({ id, ...s }))
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
}

export function recordKill(m: MatchState, killer: string, victim: string, headshot: boolean, at: number): MatchState {
  if (m.over) return m
  const scores = { ...m.scores }
  if (scores[victim]) scores[victim] = { ...scores[victim], deaths: scores[victim].deaths + 1 }
  if (scores[killer] && killer !== victim) scores[killer] = { ...scores[killer], kills: scores[killer].kills + 1 }
  const feed = [{ killer, victim, headshot, at }, ...m.feed].slice(0, FEED_MAX)
  const reached = !!scores[killer] && scores[killer].kills >= m.killLimit
  return { ...m, scores, feed, over: reached, winner: reached ? killer : null }
}

export function tickMatch(m: MatchState, dt: number): MatchState {
  if (m.over) return m
  const timeLeft = Math.max(0, m.timeLeft - dt)
  if (timeLeft > 0) return { ...m, timeLeft }
  const next = { ...m, timeLeft }
  return { ...next, over: true, winner: ranking(next)[0]?.id ?? null }
}
