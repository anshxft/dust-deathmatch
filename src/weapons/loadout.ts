import type { GunSpec } from './gun'
import { RIFLE } from './rifle'

export type GunId = 'rifle' | 'pistol' | 'sniper' | 'smg' | 'shotgun' | 'heavy' | 'double' | 'm4' | 'lever' | 'tommy' | 'lmg' | 'mauser'
export type LoadoutEntry = { id: GunId; name: string; spec: GunSpec }

export const PISTOL: GunSpec = {
  rpm: 360,
  magSize: 6,
  reloadSec: 1.8,
  baseDamage: 10,
  headMult: 3,
  falloffStartM: 15,
  falloffPerM: 0.5,
  minDamage: 6,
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
  baseDamage: 80,
  headMult: 2.5,
  falloffStartM: 50,
  falloffPerM: 0.3,
  minDamage: 60,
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

export const SMG: GunSpec = {
  rpm: 900,
  magSize: 30,
  reloadSec: 2.1,
  baseDamage: 11,
  headMult: 3,
  falloffStartM: 12,
  falloffPerM: 0.6,
  minDamage: 6,
  spreadStand: 0.012,
  spreadMove: 0.03,
  spreadAir: 0.1,
  spreadCrouchMult: 0.8,
  recoil: Array.from({ length: 30 }, (_, i): [number, number] => [Math.sin(i * 0.9) * 0.003, i < 8 ? 0.008 : 0.003]),
  recoilResetSec: 0.3,
  auto: true,
  aimSpreadMult: 0.6,
  aimFov: 62,
}

export const SHOTGUN: GunSpec = {
  rpm: 70,
  magSize: 8,
  reloadSec: 2.8,
  baseDamage: 13,
  headMult: 2,
  falloffStartM: 6,
  falloffPerM: 1.2,
  minDamage: 3,
  spreadStand: 0.07,
  spreadMove: 0.03,
  spreadAir: 0.1,
  spreadCrouchMult: 0.9,
  recoil: [[0, 0.07]],
  recoilResetSec: 0.8,
  auto: false,
  aimSpreadMult: 0.8,
  aimFov: 65,
  pellets: 9,
}

/** Coach gun: two barrels fired back to back, a heavier pellet load than the pump, then a break-open reload. */
export const DOUBLE: GunSpec = {
  ...SHOTGUN,
  rpm: 300,
  magSize: 2,
  reloadSec: 2.4,
  baseDamage: 15,
  pellets: 10,
  recoil: [[0, 0.09], [0, 0.09]],
  recoilResetSec: 0.6,
}

export const HEAVY_PISTOL: GunSpec = {
  rpm: 160,
  magSize: 7,
  reloadSec: 2.2,
  baseDamage: 24,
  headMult: 3,
  falloffStartM: 20,
  falloffPerM: 0.8,
  minDamage: 14,
  spreadStand: 0.008,
  spreadMove: 0.06,
  spreadAir: 0.15,
  spreadCrouchMult: 0.7,
  recoil: [[0, 0.045]],
  recoilResetSec: 0.5,
  auto: false,
  aimSpreadMult: 0.4,
  aimFov: 58,
}

/** Carbine: flatter and quicker than the AK-pattern rifle, a little lighter per hit. */
export const M4: GunSpec = {
  ...RIFLE,
  rpm: 750,
  magSize: 30,
  reloadSec: 2.2,
  baseDamage: 17,
  spreadStand: 0.005,
  recoil: Array.from({ length: 30 }, (_, i): [number, number] => [Math.sin(i * 0.5) * 0.0025, i < 6 ? 0.007 : 0.0025]),
  aimSpreadMult: 0.35,
  aimFov: 52,
}

/** Lever-action: slow, accurate, hits hard. */
export const LEVER: GunSpec = {
  rpm: 75,
  magSize: 8,
  reloadSec: 3.2,
  baseDamage: 40,
  headMult: 2.6,
  falloffStartM: 45,
  falloffPerM: 0.3,
  minDamage: 26,
  spreadStand: 0.004,
  spreadMove: 0.05,
  spreadAir: 0.14,
  spreadCrouchMult: 0.7,
  recoil: [[0, 0.045]],
  recoilResetSec: 0.8,
  auto: false,
  aimSpreadMult: 0.2,
  aimFov: 45,
}

/** Drum-fed Thompson: a long burst of heavy pistol rounds, loose at range. */
export const TOMMY: GunSpec = {
  ...SMG,
  rpm: 700,
  magSize: 50,
  reloadSec: 3.4,
  baseDamage: 14,
  falloffStartM: 14,
  spreadStand: 0.016,
  recoil: Array.from({ length: 50 }, (_, i): [number, number] => [Math.sin(i * 0.6) * 0.004, i < 8 ? 0.008 : 0.0035]),
  aimFov: 60,
}

/** Belt-fed machine gun: 100 rounds, heavy to move and slow to reload. */
export const LMG: GunSpec = {
  ...RIFLE,
  rpm: 550,
  magSize: 100,
  reloadSec: 5,
  baseDamage: 19,
  spreadStand: 0.016,
  spreadMove: 0.08,
  spreadAir: 0.2,
  spreadCrouchMult: 0.5,
  recoil: Array.from({ length: 100 }, (_, i): [number, number] => [Math.sin(i * 0.4) * 0.004, i < 10 ? 0.008 : 0.003]),
  aimFov: 58,
}

export const MAUSER: GunSpec = {
  ...PISTOL,
  rpm: 420,
  magSize: 10,
  reloadSec: 2.5,
  baseDamage: 13,
  falloffStartM: 20,
  aimFov: 60,
}

export const GUNS: Record<GunId, LoadoutEntry> = {
  m4: { id: 'm4', name: 'M4 Carbine', spec: M4 },
  lever: { id: 'lever', name: 'Winchester', spec: LEVER },
  tommy: { id: 'tommy', name: 'Tommy Gun', spec: TOMMY },
  lmg: { id: 'lmg', name: 'Machine Gun', spec: LMG },
  mauser: { id: 'mauser', name: 'Mauser', spec: MAUSER },
  rifle: { id: 'rifle', name: 'Rifle', spec: RIFLE },
  pistol: { id: 'pistol', name: 'Pistol', spec: PISTOL },
  sniper: { id: 'sniper', name: 'Sniper', spec: SNIPER },
  smg: { id: 'smg', name: 'SMG', spec: SMG },
  shotgun: { id: 'shotgun', name: 'Shotgun', spec: SHOTGUN },
  heavy: { id: 'heavy', name: 'Heavy Pistol', spec: HEAVY_PISTOL },
  double: { id: 'double', name: 'Coach Gun', spec: DOUBLE },
}

/** Which gun slot (0 primary, 1 sidearm, 2 sniper) each gun lives in. */
export const GUN_SLOT: Record<GunId, number> = { rifle: 0, smg: 0, shotgun: 0, double: 0, m4: 0, lever: 0, tommy: 0, lmg: 0, pistol: 1, heavy: 1, mauser: 1, sniper: 2 }
export const DEFAULT_GUNS: readonly GunId[] = ['rifle', 'pistol', 'sniper']
export const LOADOUT: ReadonlyArray<LoadoutEntry> = DEFAULT_GUNS.map((id) => GUNS[id])

export const GRENADE_SLOT = 3
export const KNIFE_SLOT = 4
export const SLOT_COUNT = 5
export const GRENADE_KINDS = ['smoke', 'flash', 'he', 'molotov'] as const
export type GrenadeKind = (typeof GRENADE_KINDS)[number]

/** The three gun slots as carried: null once the gun in it has been dropped. */
export type Carried = ReadonlyArray<GunId | null>

/** A new gun replaces whatever was in its slot. */
export function grantGun(slots: Carried, id: GunId): Array<GunId | null> {
  return slots.map((g, i) => (i === GUN_SLOT[id] ? id : g))
}

/** What to hold once the current gun is gone: the first gun still carried, else the knife. */
export function slotAfterDrop(slots: Carried): number {
  const i = slots.findIndex((g) => g !== null)
  return i >= 0 ? i : KNIFE_SLOT
}

/** A respawn hands back the starting gun in every slot that was left empty. */
export function restoreGuns(slots: Carried): GunId[] {
  return slots.map((g, i) => g ?? DEFAULT_GUNS[i])
}

export const isEmptySlot = (slots: Carried, slot: number): boolean => slot < GRENADE_SLOT && slots[slot] === null

export type Selection = { slot: number; nade: number }

/** Mouse wheel walks every slot, stepping through each grenade type while on the grenade slot; empty gun slots are skipped. */
export function wheelStep(sel: Selection, dir: number, held: Carried = DEFAULT_GUNS): Selection {
  if (dir === 0) return sel
  const step = Math.sign(dir)
  if (sel.slot === GRENADE_SLOT) {
    const nade = sel.nade + step
    if (nade >= 0 && nade < GRENADE_KINDS.length) return { slot: GRENADE_SLOT, nade }
  }
  let slot = nextSlot(sel.slot, SLOT_COUNT, step)
  while (isEmptySlot(held, slot)) slot = nextSlot(slot, SLOT_COUNT, step)
  if (slot === GRENADE_SLOT) return { slot, nade: step > 0 ? 0 : GRENADE_KINDS.length - 1 }
  return { slot, nade: sel.nade }
}

/** Seconds to raise a gun after switching; it cannot fire until then. */
export const DRAW_SEC = 0.45

export function nextSlot(current: number, count: number, wheelDir: number): number {
  if (wheelDir === 0) return current
  return (((current + Math.sign(wheelDir)) % count) + count) % count
}
