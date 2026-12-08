export type GunSpec = {
  rpm: number
  magSize: number
  reloadSec: number
  baseDamage: number
  headMult: number
  falloffStartM: number
  falloffPerM: number
  minDamage: number
  spreadStand: number
  spreadMove: number
  spreadAir: number
  spreadCrouchMult: number
  recoil: ReadonlyArray<readonly [number, number]>
  recoilResetSec: number
  /** true = holds fire; false = one shot per click */
  auto: boolean
  aimSpreadMult: number
  aimFov: number
  /** bullets per shot (shotgun); 1 when absent */
  pellets?: number
}

export type GunState = {
  ammo: number
  reloadLeft: number
  cooldown: number
  shotIndex: number
  sinceLastShot: number
  triggerHeld: boolean
}

/** Longest frame the gun simulates: real time at low FPS, but no burst after a backgrounded tab. */
export const GUN_MAX_DT = 0.25

export function gunDt(rawDt: number): number {
  return Math.min(Math.max(rawDt, 0), GUN_MAX_DT)
}

export function initGun(spec: GunSpec): GunState {
  return { ammo: spec.magSize, reloadLeft: 0, cooldown: 0, shotIndex: 0, sinceLastShot: Infinity, triggerHeld: false }
}

/** Advance the gun by dt. Frame-rate independent: may fire several shots in one long tick. */
export function tickGun(
  state: GunState,
  spec: GunSpec,
  dt: number,
  wantFire: boolean,
  wantReload: boolean,
): { state: GunState; shots: number } {
  const interval = 60 / spec.rpm
  let { ammo, reloadLeft, cooldown, shotIndex, sinceLastShot } = state
  const pressedNow = wantFire && !state.triggerHeld
  const canFire = spec.auto ? wantFire : pressedNow
  let shots = 0
  let time = dt

  if (reloadLeft > 0) {
    const used = Math.min(reloadLeft, time)
    reloadLeft -= used
    time -= used
    if (reloadLeft <= 0) {
      reloadLeft = 0
      ammo = spec.magSize
    }
    cooldown = 0
  } else if (wantReload && ammo < spec.magSize) {
    reloadLeft = spec.reloadSec
    time = 0
  }

  if (reloadLeft === 0 && time > 0) {
    cooldown -= time
    while (canFire && ammo > 0 && cooldown <= 0 && (spec.auto || shots === 0)) {
      ammo -= 1
      shots += 1
      shotIndex += 1
      cooldown += interval
    }
    if (cooldown < 0) cooldown = 0
    if (ammo === 0) reloadLeft = spec.reloadSec
  }

  sinceLastShot = shots > 0 ? 0 : sinceLastShot + dt
  if (sinceLastShot >= spec.recoilResetSec) shotIndex = 0

  return { state: { ammo, reloadLeft, cooldown, shotIndex, sinceLastShot, triggerHeld: wantFire }, shots }
}

/** How much of a gun's moving spread applies: firing on the move stays usable. */
const MOVE_SPREAD = 0.55

export function spreadFor(
  spec: GunSpec,
  speedMps: number,
  onGround: boolean,
  crouch: boolean,
  walk: boolean,
): number {
  if (!onGround) return spec.spreadAir
  const moving = Math.min(speedMps / 6, 1)
  const moveSpread = spec.spreadMove * MOVE_SPREAD * (walk ? 0.35 : 1)
  const base = spec.spreadStand + moveSpread * moving
  return crouch ? base * spec.spreadCrouchMult : base
}

export function damageFor(spec: GunSpec, distanceM: number, isHead: boolean): number {
  const falloff = Math.max(0, distanceM - spec.falloffStartM) * spec.falloffPerM
  const body = Math.max(spec.minDamage, spec.baseDamage - falloff)
  return Math.round(isHead ? body * spec.headMult : body)
}

export function recoilAt(spec: GunSpec, shotIndex: number): readonly [number, number] {
  const i = Math.min(Math.max(shotIndex, 0), spec.recoil.length - 1)
  return spec.recoil[i]
}
