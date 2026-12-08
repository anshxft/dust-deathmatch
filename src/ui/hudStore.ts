import type { Optic } from '../game/scopes'
import { useSyncExternalStore } from 'react'
import type { Killcam } from './killcam'

export type HitKind = 'body' | 'head' | 'kill'

export type HudState = {
  ammo: number
  mag: number
  reloading: boolean
  spread: number
  speed: number
  aiming: boolean
  /** looking through an optic: which one */
  scoped: Optic | null
  aimFov: number
  gunName: string
  slot: number
  slotNames: string[]
  /** name of the gun within reach on the ground, or null */
  /** what F would do here (shown after "Press F to"), and why it can do nothing */
  useText: string | null
  useHint: string | null
  /** performance.now() until which the screen is whited out, and the flash length in ms */
  flashUntil: number
  flashMs: number
  hp: number
  helmet: boolean
  /** last pickup shown as a toast: label + time */
  pickup: { label: string; at: number } | null
  dead: boolean
  respawnIn: number
  hurtAt: number
  /** direction the last hit came from, radians relative to where the player looks (0 = ahead, +right) */
  hurtDir: number | null
  protectedUntil: number
  killedBy: { id: string; headshot: boolean } | null
  hit: { kind: HitKind; at: number } | null
  killcam: Killcam | null
}

let state: HudState = { ammo: 45, mag: 45, reloading: false, spread: 0, speed: 0, aiming: false, scoped: null, aimFov: 50, gunName: 'Rifle', slot: 0, slotNames: ['Rifle', 'Pistol', 'Sniper', 'Smoke', 'Knife'], useText: null, useHint: null, flashUntil: 0, flashMs: 1, hp: 100, helmet: false, pickup: null, dead: false, respawnIn: 0, hurtAt: 0, hurtDir: null, protectedUntil: 0, killedBy: null, hit: null, killcam: null }
const listeners = new Set<() => void>()

export function setHud(patch: Partial<HudState>): void {
  const next = { ...state, ...patch }
  const changed = (Object.keys(patch) as Array<keyof HudState>).some((k) => next[k] !== state[k])
  if (!changed) return
  state = next
  listeners.forEach((l) => l())
}

export function getHud(): HudState {
  return state
}

export function useHud<T>(select: (s: HudState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state),
  )
}
