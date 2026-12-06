import type { GunSpec } from './gun'

/** Own recoil pattern: 8 shots climb straight up, then a slow left-right sway. Values are [yawRad, pitchRad] per shot. */
const pattern: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => {
  if (i < 8) return [0, (0.012 + i * 0.0015) * 0.8]
  const sway = Math.sin((i - 8) / 3.5) * 0.007
  return [sway, 0.003]
})

export const RIFLE: GunSpec = {
  rpm: 600,
  magSize: 45,
  reloadSec: 2.4,
  baseDamage: 17,
  headMult: 3,
  falloffStartM: 20,
  falloffPerM: 0.4,
  minDamage: 10,
  spreadStand: 0.001,
  spreadMove: 0.035,
  spreadAir: 0.15,
  spreadCrouchMult: 0.6,
  recoil: pattern,
  recoilResetSec: 0.35,
  auto: true,
  aimSpreadMult: 0.35,
  aimFov: 50,
}
