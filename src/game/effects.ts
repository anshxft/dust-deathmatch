import type { GunId } from '../weapons/loadout'
/** Small hooks that let loot change the player and their guns without the modules importing each other. */

type HealFn = (amount: number, cap: number) => void

let healFn: HealFn | null = null
let refillFn: (() => void) | null = null
let buff = { mult: 1, until: 0 }

export function registerHeal(fn: HealFn): () => void {
  healFn = fn
  return () => {
    if (healFn === fn) healFn = null
  }
}

export function heal(amount: number, cap: number): void {
  healFn?.(amount, cap)
}

export function registerRefill(fn: () => void): () => void {
  refillFn = fn
  return () => {
    if (refillFn === fn) refillFn = null
  }
}

export function refillAmmo(): void {
  refillFn?.()
}

export function setDamageBuff(mult: number, seconds: number): void {
  buff = { mult, until: performance.now() + seconds * 1000 }
}

export function damageMult(): number {
  return performance.now() < buff.until ? buff.mult : 1
}

export function buffSecondsLeft(): number {
  return Math.max(0, Math.ceil((buff.until - performance.now()) / 1000))
}

let grantFn: ((gun: GunId) => void) | null = null

export function registerGrant(fn: (gun: GunId) => void): () => void {
  grantFn = fn
  return () => {
    if (grantFn === fn) grantFn = null
  }
}

/** Gives the player a gun from loot; it replaces the gun in the same slot. */
export function grantGunToPlayer(gun: GunId): void {
  grantFn?.(gun)
}

/** Gear from floor pickups. Helmet lasts until death; the inhaler gives a short sprint boost. */
let gear = { helmet: false, boostUntil: 0 }
export const HELMET_HEAD_MULT = 0.6
export const BOOST_SPEED = 1.15

export function setHelmet(on: boolean): void {
  gear = { ...gear, helmet: on }
}
export function hasHelmet(): boolean {
  return gear.helmet
}
export function startBoost(seconds: number): void {
  gear = { ...gear, boostUntil: performance.now() / 1000 + seconds }
}
export function speedBoost(): number {
  return performance.now() / 1000 < gear.boostUntil ? BOOST_SPEED : 1
}
