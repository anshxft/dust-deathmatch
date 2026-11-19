import type { GrenadeKind } from './loadout'

type V3 = readonly [number, number, number]

/** Seconds from throw to burst. */
export const FUSE_SEC: Record<GrenadeKind, number> = { smoke: 1.6, flash: 1.4, he: 1.7, molotov: 1.3 }
export const THROW_SPEED = 15

export const SMOKE_RADIUS = 4
export const SMOKE_SEC = 15
export const FLASH_RANGE = 25
export const FLASH_MAX_SEC = 3.5
export const BOT_BLIND_SEC = 2
export const HE_RADIUS = 6
export const HE_MAX_DAMAGE = 100
export const FIRE_RADIUS = 3
export const FIRE_SEC = 7
export const FIRE_DPS = 30

/** True if the segment a→b passes through any smoke sphere. */
export function smokeBlocks(a: V3, b: V3, smokes: ReadonlyArray<{ pos: V3; r: number }>): boolean {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
  return smokes.some(({ pos, r }) => {
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((pos[0] - a[0]) * d[0] + (pos[1] - a[1]) * d[1] + (pos[2] - a[2]) * d[2]) / len2)) : 0
    const c = [a[0] + d[0] * t - pos[0], a[1] + d[1] * t - pos[1], a[2] + d[2] * t - pos[2]]
    return c[0] * c[0] + c[1] * c[1] + c[2] * c[2] < r * r
  })
}

/** 0..1 flash strength for a viewer: full when looking at it up close, weak from behind, none past range. */
export function flashAmount(eye: V3, lookDir: V3, flash: V3): number {
  const to = [flash[0] - eye[0], flash[1] - eye[1], flash[2] - eye[2]]
  const dist = Math.hypot(to[0], to[1], to[2])
  if (dist >= FLASH_RANGE) return 0
  const lookLen = Math.hypot(lookDir[0], lookDir[1], lookDir[2]) || 1
  const cos = dist < 1e-3 ? 1 : (to[0] * lookDir[0] + to[1] * lookDir[1] + to[2] * lookDir[2]) / (dist * lookLen)
  // facing: 1 when within ~60° of the flash, fading to 0.15 when it is behind
  const facing = cos >= 0.5 ? 1 : cos <= -0.3 ? 0.15 : 0.15 + ((cos + 0.3) / 0.8) * 0.85
  return facing * (1 - dist / FLASH_RANGE)
}

/** HE damage by distance from the blast; linear falloff to zero at the edge. */
export function heDamage(dist: number): number {
  return dist >= HE_RADIUS ? 0 : Math.round(HE_MAX_DAMAGE * (1 - dist / HE_RADIUS))
}

export function inFire(feet: V3, fire: V3): boolean {
  return Math.hypot(feet[0] - fire[0], feet[2] - fire[2]) <= FIRE_RADIUS && Math.abs(feet[1] - fire[1]) < 1.5
}

/** Launch velocity that lobs a grenade at 40° to land near `to` (height difference ignored, speed capped). */
export function lobVelocity(from: V3, to: V3, gravity = 9.81, maxSpeed = 20): [number, number, number] {
  const dx = to[0] - from[0]
  const dz = to[2] - from[2]
  const d = Math.hypot(dx, dz)
  const angle = (40 * Math.PI) / 180
  const v = Math.min(maxSpeed, Math.sqrt((gravity * Math.max(d, 1)) / Math.sin(2 * angle)))
  const h = d > 1e-6 ? v * Math.cos(angle) : 0
  return [d > 1e-6 ? (dx / d) * h : 0, v * Math.sin(angle), d > 1e-6 ? (dz / d) * h : 0]
}
