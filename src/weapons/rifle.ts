import type { GunSpec } from './gun'

/** Own recoil pattern: 8 shots climb straight up, then a slow left-right sway. Values are [yawRad, pitchRad] per shot. */
const pattern: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => {
  if (i < 8) return [0, 0.012 + i * 0.0015]
  const sway = Math.sin((i - 8) / 3.5) * 0.009
  return [sway, 0.004]
})

export const RIFLE: GunSpec = {
  rpm: 600,
  magSize: 30,
  reloadSec: 2.4,
  baseDamage: 34,
  headMult: 4,
  falloffStartM: 20,
  falloffPerM: 0.4,
  minDamage: 18,
  spreadStand: 0.002,
  spreadMove: 0.06,
  spreadAir: 0.15,
  spreadCrouchMult: 0.6,
  recoil: pattern,
  recoilResetSec: 0.35,
  auto: true,
  aimSpreadMult: 0.35,
  aimFov: 50,
}
