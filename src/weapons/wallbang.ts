import type { Solid } from '../map/building'

/** Wood colours used by the town (walls, floors, roofs, wagons). Adobe and rock are never here. */
const WOOD_COLORS = new Set(['#a88a64', '#7a6248', '#8a6a44', '#6f5a44', '#6e4b33'])
export const MAX_PIERCE_M = 0.35
/** Damage kept after passing through one thin wooden solid. */
export const WALLBANG_MULT = 0.55
/** Bullets pierce at most this many solids. */
export const MAX_PIERCES = 1

export function isPenetrable(s: Solid): boolean {
  return WOOD_COLORS.has(s.color) && Math.min(...s.size) <= MAX_PIERCE_M
}

/** Seconds a hit target moves slowly, and how slowly. */
export const TAG_SEC = 0.45
export const TAG_SPEED_MULT = 0.5

export function tagSpeedMult(now: number, taggedUntil: number): number {
  return now < taggedUntil ? TAG_SPEED_MULT : 1
}
