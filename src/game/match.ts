export type MatchPlayer = { id: string; name: string }
export type Score = { name: string; kills: number; deaths: number }
export type FeedEntry = { killer: string; victim: string; headshot: boolean; at: number }
/** Every kill, with seconds since the match started (used for bounty rounds). */
export type KillLog = { killer: string; victim: string; t: number; headshot?: boolean }

export type MatchState = {
  durationSec: number
  killLimit: number
  timeLeft: number
  scores: Record<string, Score>
  feed: FeedEntry[]
  log: KillLog[]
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
  return { durationSec, killLimit, timeLeft: durationSec, scores, feed: [], log: [], over: false, winner: null }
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
  const log = [...m.log, { killer, victim, t: m.durationSec - m.timeLeft, ...(headshot ? { headshot } : {}) }]
  const reached = !!scores[killer] && scores[killer].kills >= m.killLimit
  return { ...m, scores, feed, log, over: reached, winner: reached ? killer : null }
}

/** End the match now, for modes that are not won on kills. */
export function finishMatch(m: MatchState, winner: string | null): MatchState {
  return m.over ? m : { ...m, over: true, winner }
}

/** Someone who left before getting or giving a kill is dropped from the scoreboard; a real score stays. */
export function withoutIdlePlayer(m: MatchState, id: string): MatchState {
  const s = m.scores[id]
  if (!s || s.kills > 0 || s.deaths > 0) return m
  const { [id]: _gone, ...scores } = m.scores
  return { ...m, scores }
}

/** Someone who joins a running match gets an empty score line. */
export function withPlayer(m: MatchState, p: MatchPlayer): MatchState {
  return m.scores[p.id] ? m : { ...m, scores: { ...m.scores, [p.id]: { name: p.name, kills: 0, deaths: 0 } } }
}

export function tickMatch(m: MatchState, dt: number): MatchState {
  if (m.over) return m
  const timeLeft = Math.max(0, m.timeLeft - dt)
  if (timeLeft > 0) return { ...m, timeLeft }
  const next = { ...m, timeLeft }
  return { ...next, over: true, winner: ranking(next)[0]?.id ?? null }
}
