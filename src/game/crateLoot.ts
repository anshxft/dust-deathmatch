import { useSyncExternalStore } from 'react'
import { LOOT, type Tier } from '../chain/rules'
import type { Vec3 } from '../map/building'
import { GUNS } from '../weapons/loadout'
import { addDrop, nearestOf } from './droppedGuns'
import { heal, refillAmmo, setDamageBuff } from './effects'
import { addScopeDrop } from './scopes'

/** What an opened crate spills on the ground. Nothing goes to the player until they pick it up (F). */
export type ItemKind = 'ammo' | 'armor' | 'tonic'
export type Item = { key: number; kind: ItemKind; tier: Tier; pos: Vec3 }

export const ITEM_NAMES: Record<ItemKind, string> = { ammo: 'ammo', armor: 'armor vest', tonic: 'damage tonic' }

/** [toward the main street, sideways] from the crate: spread so each can be walked up to on its own. */
const SLOTS: ReadonlyArray<[number, number]> = [[1.2, -1.1], [1.5, -0.35], [1.5, 0.4], [1.2, 1.1], [2.1, 0]]

export const spillSpots = ([x, y, z]: Vec3): Vec3[] => SLOTS.map(([out, side]) => [x + (x > 0 ? -out : out), y, z + side])

let nextKey = 0
let items: readonly Item[] = []
const listeners = new Set<() => void>()
const set = (next: readonly Item[]) => {
  items = next
  listeners.forEach((l) => l())
}

export function spillCrate(tier: Tier, crate: Vec3, random: () => number = Math.random): void {
  const l = LOOT[tier]
  const spots = spillSpots(crate)
  let i = 0
  if (l.guns) {
    const gun = l.guns[Math.floor(random() * l.guns.length)]
    addDrop(gun, GUNS[gun].spec.magSize, spots[i++])
  }
  addScopeDrop(l.scope, spots[i++])
  const kinds: ItemKind[] = [...(l.refill ? ['ammo' as const] : []), ...(l.heal > 0 ? ['armor' as const] : []), ...(l.buffSec > 0 ? ['tonic' as const] : [])]
  set([...items, ...kinds.map((kind) => ({ key: (nextKey += 1), kind, tier, pos: spots[i++] }))])
}

/** Armor stays on the floor while it would add nothing. */
export const canTake = (item: Item, hp: number): boolean => item.kind !== 'armor' || hp < LOOT[item.tier].hpCap

export function takeItem(item: Item): void {
  const l = LOOT[item.tier]
  if (item.kind === 'ammo') refillAmmo()
  else if (item.kind === 'armor') heal(l.heal, l.hpCap)
  else setDamageBuff(l.damageMult, l.buffSec)
  set(items.filter((x) => x.key !== item.key))
}

export const getItems = (): readonly Item[] => items
export const nearestItem = (feet: { x: number; y: number; z: number }): Item | null => nearestOf(items, feet)
export const resetItems = (): void => set([])

export function useItems(): readonly Item[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => items,
  )
}
