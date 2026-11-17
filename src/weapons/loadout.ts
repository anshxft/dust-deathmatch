import type { GunSpec } from './gun'
import { RIFLE } from './rifle'

export type GunId = 'rifle' | 'pistol' | 'sniper'
export type LoadoutEntry = { id: GunId; name: string; spec: GunSpec }

export const PISTOL: GunSpec = {
  rpm: 360,
  magSize: 12,
  reloadSec: 1.8,
  baseDamage: 28,
  headMult: 4,
  falloffStartM: 15,
  falloffPerM: 0.5,
  minDamage: 14,
  spreadStand: 0.006,
  spreadMove: 0.04,
  spreadAir: 0.12,
  spreadCrouchMult: 0.7,
  recoil: Array.from({ length: 12 }, (_, i): [number, number] => [(i % 2 ? -1 : 1) * 0.002, 0.02]),
  recoilResetSec: 0.25,
  auto: false,
  aimSpreadMult: 0.5,
  aimFov: 62,
}

export const SNIPER: GunSpec = {
  rpm: 45,
  magSize: 5,
  reloadSec: 3.2,
  baseDamage: 115,
  headMult: 4,
  falloffStartM: 50,
  falloffPerM: 0.3,
  minDamage: 80,
  spreadStand: 0.07,
  spreadMove: 0.15,
  spreadAir: 0.25,
  spreadCrouchMult: 0.8,
  recoil: [[0, 0.06]],
  recoilResetSec: 1.0,
  auto: false,
  aimSpreadMult: 0.008,
  aimFov: 18,
}

export const LOADOUT: ReadonlyArray<LoadoutEntry> = [
  { id: 'rifle', name: 'Rifle', spec: RIFLE },
  { id: 'pistol', name: 'Pistol', spec: PISTOL },
  { id: 'sniper', name: 'Sniper', spec: SNIPER },
]

/** Seconds to raise a gun after switching; it cannot fire until then. */
export const DRAW_SEC = 0.45

export function nextSlot(current: number, count: number, wheelDir: number): number {
  if (wheelDir === 0) return current
  return (((current + Math.sign(wheelDir)) % count) + count) % count
}
