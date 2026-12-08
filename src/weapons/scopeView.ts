/**
 * What the weapon loop, the lens renderer and the scope art share every frame. A plain object, not React state: the
 * raise animation changes it 60 times a second.
 */
export const scopeView = {
  /** 0 lowered .. 1 raised */
  t: 0,
  /** full-screen FOV that equals the lens magnification (drives look speed and recoil), null when not looking through glass */
  fov: null as number | null,
  /** the scope art: `root` rises with the lens, `body` (the housing only) sways a little around it */
  root: null as HTMLElement | null,
  body: null as HTMLElement | null,
}

/** Raising and lowering the scope takes this long. */
export const RAISE_SEC = 0.2
/** Share of the raise in which the gun is still coming up to the eye; after it the scope itself slides into place. */
export const HANDOVER = 0.3

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

export const stepRaise = (t: number, up: boolean, dt: number): number => clamp01(t + ((up ? 1 : -1) * dt) / RAISE_SEC)

/** How far the scope has come into place: 0 still below, 1 dead centre (eased). */
export const risen = (t: number): number => 1 - (1 - clamp01((t - HANDOVER) / (1 - HANDOVER))) ** 3

/** Lens radius in CSS px for a w × h view: 26% of the height in landscape, bounded by the width in portrait. */
export const lensRadius = (w: number, h: number): number => Math.round(Math.min(h * 0.26, w * 0.31))

/**
 * Vertical FOV (degrees) for the lens camera so that things in it look `mag` times bigger than around it: the lens
 * covers only `diameter` of the screen's `height`.
 */
export const lensFov = (baseFov: number, mag: number, diameter: number, height: number): number =>
  (2 * Math.atan((Math.tan((baseFov * Math.PI) / 360) * diameter) / (height * mag)) * 180) / Math.PI
