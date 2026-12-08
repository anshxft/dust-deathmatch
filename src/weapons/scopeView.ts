import type { Optic } from '../game/scopes'

/**
 * What the weapon loop, the lens renderer and the scope art share every frame. A plain object, not React state: the
 * raise animation changes it 60 times a second.
 */
export const scopeView = {
  /** 0 lowered .. 1 raised */
  t: 0,
  /** full-screen FOV that equals the lens magnification (drives look speed and recoil), null when not looking through glass */
  fov: null as number | null,
  /** 1 right after a shot through the glass, decays to 0: the housing jumps back */
  kick: 0,
  /** the scope art: `root` swings in with the lens, `body` (the housing only) sways and kicks around it */
  root: null as HTMLElement | null,
  body: null as HTMLElement | null,
}

/** Raising and lowering the scope takes this long. */
export const RAISE_SEC = 0.16
/** Share of the raise in which the gun is still coming up to the eye; after it the scope itself swings into place. */
export const HANDOVER = 0.2

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

// one slow frame must not swallow the whole movement, so it counts as 1/20 s at most
export const stepRaise = (t: number, up: boolean, dt: number): number => clamp01(t + ((up ? 1 : -1) * Math.min(dt, 0.05)) / RAISE_SEC)

/** How far the scope has come into place: 0 still at the gun, 1 dead centre. Goes a hair past 1 on the way and settles. */
export const risen = (t: number): number => {
  const p = clamp01((t - HANDOVER) / (1 - HANDOVER)) - 1
  return 1 + 2.1 * p ** 3 + 1.1 * p ** 2
}

/**
 * Where the scope is on its way to the eye, for a lens of radius `r` px: it comes from where the gun is (low, right,
 * a little smaller and canted). The lens renderer and the art both use this, so they stay on top of each other.
 */
export function scopePose(t: number, r: number) {
  const away = 1 - risen(t)
  const x = 0.55 * r * away
  const y = 1.15 * r * away
  const scale = 1 - 0.22 * away
  return { x, y, scale, css: `translate(${x}px, ${y}px) scale(${scale}) rotate(${7 * away}deg)` }
}

/** [share of the height, bound by the width]: the sniper's glass is the big one, the compact sights are smaller. */
export const LENS_SIZE: Record<Optic, [number, number]> = { sniper: [0.33, 0.36], '4x': [0.26, 0.27], '2x': [0.23, 0.25], red: [0.22, 0.26] }

/** Lens radius in CSS px for a w × h view (for the red dot, the unit its picture is drawn in). */
export const lensRadius = (w: number, h: number, optic: Optic): number => Math.round(Math.min(h * LENS_SIZE[optic][0], w * LENS_SIZE[optic][1]))

/**
 * Vertical FOV (degrees) for the lens camera so that things in it look `mag` times bigger than around it: the lens
 * covers only `diameter` of the screen's `height`.
 */
export const lensFov = (baseFov: number, mag: number, diameter: number, height: number): number =>
  (2 * Math.atan((Math.tan((baseFov * Math.PI) / 360) * diameter) / (height * mag)) * 180) / Math.PI
