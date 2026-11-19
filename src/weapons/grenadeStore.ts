import type * as THREE from 'three'
import type { GrenadeKind } from './loadout'

type V3 = [number, number, number]
type ThrowFn = (kind: GrenadeKind, from: V3, vel: V3, owner: string) => void

let thrower: ThrowFn | null = null

export function registerThrower(fn: ThrowFn): () => void {
  thrower = fn
  return () => {
    if (thrower === fn) thrower = null
  }
}

/** Launch a grenade into the physics world (no-op until the Grenades component is mounted). */
export function throwGrenade(kind: GrenadeKind, from: V3, vel: V3, owner: string): void {
  thrower?.(kind, from, vel, owner)
}

/** Live smoke clouds; bots read these for line of sight. */
export const smokes: Array<{ pos: V3; r: number; until: number; group: THREE.Group }> = []
