import { useSyncExternalStore } from 'react'

/** Consumables carried in the backpack and used on demand (armor and helmets still apply on pickup). */
export type Consumable = 'medkit' | 'bandage' | 'inhaler'
export type Backpack = Record<Consumable, number>

export const START_KIT: Backpack = { medkit: 2, bandage: 0, inhaler: 2 }
export const CARRY_CAP = 5
export const CONSUMABLES: Consumable[] = ['medkit', 'bandage', 'inhaler']

/** Pure rules (tested): add to a stack up to the cap, or spend one. Null when nothing changes. */
export function addItem(b: Backpack, item: Consumable): Backpack | null {
  return b[item] >= CARRY_CAP ? null : { ...b, [item]: b[item] + 1 }
}
export function takeItem(b: Backpack, item: Consumable): Backpack | null {
  return b[item] <= 0 ? null : { ...b, [item]: b[item] - 1 }
}

let pack: Backpack = START_KIT
const listeners = new Set<() => void>()
const set = (next: Backpack) => {
  pack = next
  listeners.forEach((l) => l())
}

export function getBackpack(): Backpack {
  return pack
}
export function resetBackpack(): void {
  set(START_KIT)
}
/** Puts a picked-up item in the pack; false when that stack is full. */
export function stowItem(item: Consumable): boolean {
  const next = addItem(pack, item)
  if (next) set(next)
  return !!next
}
/** Removes one item; false when there is none. */
export function spendItem(item: Consumable): boolean {
  const next = takeItem(pack, item)
  if (next) set(next)
  return !!next
}

export function useBackpack(): Backpack {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => pack,
  )
}
