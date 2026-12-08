import { useSyncExternalStore } from 'react'
import { GUNS, type GunId } from '../weapons/loadout'
import type { ScopeKind } from './scopes'

/** Guns lying on the ground: dropped by the player, left by dead bots, or placed around town at the start. */
export type Drop = { key: number; gun: GunId; ammo: number; pos: [number, number, number]; scope?: ScopeKind }

/** ponytail: one flat cap, oldest goes first (a long match would otherwise pile up bot rifles) */
export const DROP_CAP = 20
export const PICK_REACH = 1.8
/** A gun on a balcony cannot be picked up from the street under it. */
const PICK_HEIGHT = 1.6

/** Beside the spawn points or on clear floor indoors (crateClear.test.ts checks). */
export const STARTING_DROPS: ReadonlyArray<[GunId, number, number]> = [
  ['shotgun', 1.6, 16],
  ['smg', 1.2, -32],
  ['heavy', -19.8, -5],
  ['double', 22.2, 0],
  ['sniper', -43.8, 12],
  // the new guns lie inside houses: sheriff, general store, saloon, hotel, barber
  ['m4', 12.5, -30.5],
  ['lever', -15, -14.5],
  ['tommy', -14.5, -33.5],
  ['lmg', 11, -14],
  ['mauser', 11.5, 6],
]

let nextKey = 0
const make = (gun: GunId, ammo: number, pos: Drop['pos'], scope?: ScopeKind): Drop => ({ key: (nextKey += 1), gun, ammo, pos, scope })
const starting = () => STARTING_DROPS.map(([gun, x, z]) => make(gun, GUNS[gun].spec.magSize, [x, 0, z]))

let drops: readonly Drop[] = starting()
const listeners = new Set<() => void>()
const set = (next: readonly Drop[]) => {
  drops = next
  listeners.forEach((l) => l())
}

export function getDrops(): readonly Drop[] {
  return drops
}

export function addDrop(gun: GunId, ammo: number, pos: Drop['pos'], scope?: ScopeKind): void {
  set([...drops, make(gun, ammo, pos, scope)].slice(-DROP_CAP))
}

export function removeDrop(key: number): void {
  set(drops.filter((d) => d.key !== key))
}

export function resetDrops(): void {
  set(starting())
}

/** The closest thing lying within reach of the player's feet. */
export function nearestOf<T extends { pos: Drop['pos'] }>(items: readonly T[], feet: { x: number; y: number; z: number }): T | null {
  let best: T | null = null
  let bestDist = PICK_REACH
  for (const d of items) {
    if (Math.abs(feet.y - d.pos[1]) > PICK_HEIGHT) continue
    const dist = Math.hypot(feet.x - d.pos[0], feet.z - d.pos[2])
    if (dist <= bestDist) {
      best = d
      bestDist = dist
    }
  }
  return best
}

export const nearestDrop = (feet: { x: number; y: number; z: number }): Drop | null => nearestOf(drops, feet)

export function useDrops(): readonly Drop[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => drops,
  )
}
