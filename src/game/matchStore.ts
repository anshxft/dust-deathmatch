import { useSyncExternalStore } from 'react'
import { createMatch, finishMatch, recordKill, tickMatch, withPlayer, withoutIdlePlayer, type MatchPlayer, type MatchState } from './match'

let state: MatchState = createMatch([])
let started = false
/** True during the 3-2-1 at the start: the match clock waits. */
let clockHeld = false
export function holdClock(on: boolean): void {
  clockHeld = on
}
/** True behind the deploy screen at the start: bots wait until the player can see them. */
let deploying = true
export function endDeploy(): void {
  deploying = false
  emit()
}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function startMatch(players: MatchPlayer[], durationSec?: number, killLimit?: number): void {
  state = createMatch(players, durationSec, killLimit)
  started = false
  deploying = true
  emit()
}

/** The clock only runs once the player has clicked into the game. */
export function markStarted(): void {
  if (started) return // called every frame while playing
  started = true
  emit()
}

/** True once the player has clicked into this match (the lobby then becomes a pause menu). */
export function hasStarted(): boolean {
  return started
}

export function matchKill(killer: string, victim: string, headshot: boolean): void {
  const next = recordKill(state, killer, victim, headshot, performance.now())
  if (next === state) return
  state = next
  emit()
}

export function endMatchNow(winner: string | null): void {
  const next = finishMatch(state, winner)
  if (next === state) return
  state = next
  emit()
}

export function addPlayer(player: MatchPlayer): void {
  const next = withPlayer(state, player)
  if (next === state) return
  state = next
  emit()
}

export function dropIdlePlayer(id: string): void {
  const next = withoutIdlePlayer(state, id)
  if (next === state) return
  state = next
  emit()
}

/** Seconds left as the friends room counts them, so late starters end together with the rest. */
export function setTimeLeft(seconds: number): void {
  state = { ...state, timeLeft: Math.max(1, Math.min(state.durationSec, seconds)) }
  emit()
}

let lastWhole = -1
export function matchTick(dt: number): void {
  if (!started || deploying || state.over || clockHeld) return
  state = tickMatch(state, dt)
  // only notify React when the visible second changes or the match ends
  const whole = Math.ceil(state.timeLeft)
  if (whole !== lastWhole || state.over) {
    lastWhole = whole
    emit()
  }
}

export function isMatchLive(): boolean {
  return started && !deploying && !state.over
}

export function isMatchOver(): boolean {
  return state.over
}

export function getMatch(): MatchState {
  return state
}

export function useMatch<T>(select: (m: MatchState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state),
  )
}
