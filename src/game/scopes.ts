import { useSyncExternalStore } from 'react'
import { DOOR_W } from '../map/building'
import { TOWN_BUILDINGS } from '../map/town'
import type { GunId } from '../weapons/loadout'
import { nearestOf } from './droppedGuns'

/** Clamp-on scopes: which guns take them, how far they zoom, and the ones lying about inside the houses. */
export type ScopeKind = '2x' | '4x'
export const SCOPE_KINDS: readonly ScopeKind[] = ['2x', '4x']

/** Handguns and the coach gun have nowhere to clamp one; the sniper keeps its own scope. */
export const SCOPE_FITS: Record<GunId, readonly ScopeKind[]> = {
  rifle: ['2x', '4x'],
  smg: ['2x'],
  shotgun: ['2x'],
  sniper: [],
  pistol: [],
  heavy: [],
  double: [],
  m4: ['2x', '4x'],
  lever: ['2x', '4x'],
  tommy: [],
  lmg: ['2x', '4x'],
  mauser: [],
}

/** Where the scope sits on each gun, in the gun model's own space: [along the barrel, height of the rail]. */
export const SCOPE_MOUNT: Partial<Record<GunId, [number, number]>> = {
  rifle: [-0.04, 0.066],
  smg: [0.17, 0.073],
  shotgun: [0.01, 0.045],
  m4: [-0.03, 0.08],
  lever: [-0.02, 0.043],
  lmg: [0.02, 0.079],
}

/** World field of view that magnifies the 75 degree hip view that many times. */
export const zoomFov = (mag: number) => (2 * Math.atan(Math.tan((37.5 * Math.PI) / 180) / mag) * 180) / Math.PI
/** How many times each optic magnifies inside its lens (the view around it stays at the hip field of view). */
export const SCOPE_ZOOM: Record<'sniper' | ScopeKind, number> = { sniper: 3, '2x': 2, '4x': 4 }

type Gun = GunId | null
export type Attached = Partial<Record<GunId, ScopeKind>>

/** The gun a picked-up scope goes on: the one in hand if it takes it, else another carried one that does. */
export function scopeTarget(kind: ScopeKind, held: Gun, carried: readonly Gun[], attached: Attached): GunId | null {
  const takes = (g: Gun): g is GunId => !!g && SCOPE_FITS[g].includes(kind) && attached[g] !== kind
  return takes(held) ? held : (carried.find(takes) ?? null)
}

export type ScopeDrop = { key: number; kind: ScopeKind; pos: [number, number, number] }

/** How far inside the front door a scope lies: in the lane the furniture always leaves clear. */
const IN = 1.3
const LOOT: ReadonlyArray<[string, ScopeKind]> = [
  ['SALOON', '2x'],
  ['GENERAL STORE', '4x'],
  ['STABLE', '2x'],
  ['SHERIFF', '4x'],
  ['BARBER', '2x'],
  ['TELEGRAPH', '4x'],
]

export const SCOPE_SPOTS: ReadonlyArray<{ kind: ScopeKind; pos: ScopeDrop['pos'] }> = LOOT.flatMap(([name, kind]) => {
  const b = TOWN_BUILDINGS.find((t) => t.name === name)
  const door = b?.def.doors.find((d) => d.side === b.front)
  if (!b || !door) return []
  const { x, z, w } = b.def
  const inward = b.front === 'e' ? -1 : 1
  // just off the middle of the doorway, so it is seen from the street without being walked over unnoticed
  return [{ kind, pos: [x - inward * (w / 2) + inward * IN, 0, z + door.at + DOOR_W * 0.25] }]
})

let nextKey = 0
const make = (kind: ScopeKind, pos: ScopeDrop['pos']): ScopeDrop => ({ key: (nextKey += 1), kind, pos })

let drops: readonly ScopeDrop[] = SCOPE_SPOTS.map((s) => make(s.kind, s.pos))
const listeners = new Set<() => void>()
const set = (next: readonly ScopeDrop[]) => {
  drops = next
  listeners.forEach((l) => l())
}

export const getScopeDrops = (): readonly ScopeDrop[] => drops
export const addScopeDrop = (kind: ScopeKind, pos: ScopeDrop['pos']): void => set([...drops, make(kind, pos)])
export const removeScopeDrop = (key: number): void => set(drops.filter((d) => d.key !== key))
export const nearestScope = (feet: { x: number; y: number; z: number }): ScopeDrop | null => nearestOf(drops, feet)

export function useScopeDrops(): readonly ScopeDrop[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => drops,
  )
}
