import type { GunId } from './loadout'

const ease = (t: number) => t * t * (3 - 2 * t)
const span = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)))
const bump = (p: number, a: number, b: number) => {
  const t = span(p, a, b)
  return t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0
}
/** 0 → 1 over [a, b], held, then 1 → 0 over [c, d] */
const hold = (p: number, a: number, b: number, c: number, d: number) => ease(span(p, a, b)) * (1 - ease(span(p, c, d)))

export type ReloadStyle = 'rifle' | 'smg' | 'revolver' | 'pistol' | 'bolt' | 'shotgun' | 'breakopen' | 'carbine' | 'lever' | 'drum' | 'belt' | 'stripper'
export const RELOAD_STYLE: Record<GunId, ReloadStyle> = {
  rifle: 'rifle',
  smg: 'smg',
  pistol: 'revolver',
  heavy: 'pistol',
  sniper: 'bolt',
  shotgun: 'shotgun',
  double: 'breakopen',
  m4: 'carbine',
  lever: 'lever',
  tommy: 'drum',
  lmg: 'belt',
  mauser: 'stripper',
}

export type Vec3 = [number, number, number]

export type ReloadPose = {
  /** viewmodel rotation (rad): pitch (+ muzzle up), yaw (+ muzzle left), roll */
  rx: number
  ry: number
  rz: number
  /** viewmodel lift along its own up axis (m), for slaps and jolts */
  ty: number
  /** where the gun is brought to for the reload: camera-space shift from the hip (m; +x right, +y up, +z toward you) */
  at: Vec3
  /** support (left) hand offset from its grip (m, viewmodel space: +x right, +y up, +z toward the player) */
  hand: Vec3
  /** firing (right) hand offset from the pistol grip */
  rhand: Vec3
  /** how far each hand has left the gun, 0..1 (arms IK) */
  reach: number
  rreach: number
  /** a fresh magazine / speedloader / shell is on its way */
  magInHand: boolean
}

/** Where the real parts are on the gun being reloaded, read off its model: offsets from the support hand. */
export type GunParts = {
  /** magazine / drum / belt box, from the support hand */
  mag: Vec3
  /** the firing hand, from the support hand (loading ports sit just ahead of it) */
  grip: Vec3
}
const DEFAULT_PARTS: GunParts = { mag: [0, -0.05, 0.12], grip: [0, 0, 0.26] }

/** Shotgun: shells thumbed into the tube one at a time (each lands at these moments), then one pump. */
const SHELLS = [0.28, 0.42, 0.56, 0.7]
const SHELL_CYCLE = 0.14

export type ReloadSfx = 'mag_out' | 'mag_in' | 'bolt' | 'clip' | 'pump'
/** Moments (progress 0..1) at which each gun's reload sounds play, on the motion that makes them. */
export const RELOAD_CUES: Record<ReloadStyle, Array<{ at: number; sfx: ReloadSfx }>> = {
  rifle: [{ at: 0.18, sfx: 'mag_out' }, { at: 0.62, sfx: 'mag_in' }, { at: 0.8, sfx: 'bolt' }],
  smg: [{ at: 0.2, sfx: 'mag_out' }, { at: 0.58, sfx: 'mag_in' }, { at: 0.86, sfx: 'bolt' }],
  revolver: [{ at: 0.3, sfx: 'clip' }, { at: 0.62, sfx: 'clip' }, { at: 0.86, sfx: 'bolt' }],
  pistol: [{ at: 0.16, sfx: 'mag_out' }, { at: 0.6, sfx: 'mag_in' }, { at: 0.8, sfx: 'bolt' }],
  bolt: [{ at: 0.12, sfx: 'bolt' }, { at: 0.32, sfx: 'mag_out' }, { at: 0.65, sfx: 'mag_in' }, { at: 0.86, sfx: 'bolt' }],
  shotgun: [...SHELLS.map((at) => ({ at, sfx: 'clip' as const })), { at: 0.86, sfx: 'pump' }],
  breakopen: [{ at: 0.16, sfx: 'bolt' }, { at: 0.48, sfx: 'clip' }, { at: 0.6, sfx: 'clip' }, { at: 0.78, sfx: 'bolt' }],
  carbine: [{ at: 0.14, sfx: 'mag_out' }, { at: 0.6, sfx: 'mag_in' }, { at: 0.79, sfx: 'bolt' }],
  lever: [...SHELLS.map((at) => ({ at, sfx: 'clip' as const })), { at: 0.84, sfx: 'bolt' }, { at: 0.92, sfx: 'bolt' }],
  drum: [{ at: 0.2, sfx: 'mag_out' }, { at: 0.64, sfx: 'mag_in' }, { at: 0.84, sfx: 'bolt' }],
  belt: [{ at: 0.14, sfx: 'clip' }, { at: 0.28, sfx: 'mag_out' }, { at: 0.54, sfx: 'mag_in' }, { at: 0.66, sfx: 'clip' }, { at: 0.78, sfx: 'bolt' }, { at: 0.9, sfx: 'pump' }],
  stripper: [{ at: 0.18, sfx: 'bolt' }, { at: 0.52, sfx: 'clip' }, { at: 0.66, sfx: 'mag_in' }, { at: 0.82, sfx: 'bolt' }],
}

const ZERO: Vec3 = [0, 0, 0]
const REST: ReloadPose = { rx: 0, ry: 0, rz: 0, ty: 0, at: ZERO, hand: ZERO, rhand: ZERO, reach: 0, rreach: 0, magInHand: false }
/** Below the screen, where fresh magazines and shells come from. */
const POUCH: Vec3 = [-0.12, -0.4, 0.14]
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const add = (a: Vec3, x: number, y: number, z: number): Vec3 => [a[0] + x, a[1] + y, a[2] + z]
/** A hand's path: from its grip, move to each target over [from, to] in turn. */
const track = (p: number, steps: Array<[number, number, Vec3]>): Vec3 => steps.reduce<Vec3>((h, [a, b, to]) => lerp3(h, to, ease(span(p, a, b))), ZERO)

/**
 * How each gun is held up to be worked on: brought off the hip toward the middle of the screen and turned so the side
 * being loaded faces the player. [x, y, z] shift and [pitch, yaw, roll].
 */
const STAGE: Record<ReloadStyle, { at: Vec3; rot: Vec3 }> = {
  rifle: { at: [-0.11, 0.2, -0.12], rot: [0.5, 0.45, -0.7] },
  smg: { at: [-0.1, 0.16, -0.06], rot: [0.4, 0.55, -0.6] },
  carbine: { at: [-0.1, 0.2, -0.1], rot: [0.45, 0.55, -0.55] },
  drum: { at: [-0.1, 0.16, -0.08], rot: [0.35, 0.65, -0.35] },
  belt: { at: [-0.1, 0.13, -0.14], rot: [0.25, 0.6, -0.25] },
  bolt: { at: [-0.12, 0.15, -0.12], rot: [0.3, 0.65, -0.45] },
  shotgun: { at: [-0.15, 0.18, -0.26], rot: [0.3, 0.45, 0.95] },
  lever: { at: [-0.15, 0.18, -0.24], rot: [0.3, 0.55, 0.55] },
  breakopen: { at: [-0.1, 0.16, -0.18], rot: [0.3, 0.6, -0.3] },
  pistol: { at: [-0.13, 0.17, -0.07], rot: [0.3, 0.9, 0.2] },
  revolver: { at: [-0.13, 0.16, -0.08], rot: [0.2, 0.8, -0.4] },
  stripper: { at: [-0.12, 0.16, -0.08], rot: [0.2, 0.8, -0.2] },
}

/** Break-open guns: how far the barrels have swung down on their hinge, 0 (shut) .. 1 (fully open). */
export function breakOpen(p: number): number {
  return p <= 0 || p >= 1 ? 0 : hold(p, 0.1, 0.2, 0.72, 0.8)
}

/**
 * Swing (rad) of the gun's own moving part ('break' node): coach gun barrels drop, the machine gun's feed cover
 * lifts, the Winchester's lever goes down and back on reload and after every shot (sinceShot seconds ago).
 */
export function moverAngle(style: ReloadStyle, p: number, sinceShot: number): number {
  if (style === 'breakopen') return -0.7 * breakOpen(p)
  if (style === 'belt') return 0.8 * breakOpen(p)
  if (style === 'lever') return 0.85 * Math.max(bump(p, 0.8, 0.9), bump(p, 0.9, 0.98), bump(sinceShot, 0.12, 0.6))
  return 0
}

type Work = Partial<ReloadPose>

/** What the hands do for one gun at progress p, and the jolts that answer them. Offsets are added to STAGE. */
function work(style: ReloadStyle, p: number, g: GunParts): Work {
  const { mag, grip } = g
  switch (style) {
    case 'rifle': {
      // AK: the left hand rocks the banana mag forward and out to the side, brings a fresh one, rocks it home, then
      // reaches over the top to rack the charging handle
      const out = add(mag, -0.15, -0.09, -0.06)
      const rack = add(mag, 0.09, 0.14, 0.02)
      const jolt = bump(p, 0.78, 0.86)
      const slap = bump(p, 0.56, 0.66)
      const h = track(p, [[0.05, 0.18, mag], [0.19, 0.28, out], [0.28, 0.37, POUCH], [0.42, 0.54, out], [0.55, 0.62, mag], [0.66, 0.76, rack], [0.88, 0.97, ZERO]])
      return { rx: slap * 0.06, rz: -jolt * 0.08, ty: slap * 0.014, hand: add(h, 0, 0, jolt * 0.09), reach: hold(p, 0.03, 0.1, 0.88, 0.97), magInHand: p > 0.18 && p < 0.62 }
    }
    case 'smg': {
      // mag out from below, fresh one in, cocking handle pulled back up front and slapped down
      const knob: Vec3 = [-0.03, 0.11, -0.02]
      const seat = bump(p, 0.56, 0.64)
      const snap = bump(p, 0.84, 0.9)
      return {
        rx: seat * 0.06 + snap * 0.06,
        ty: seat * 0.014 + snap * 0.01,
        hand: track(p, [[0.08, 0.2, mag], [0.22, 0.34, POUCH], [0.42, 0.58, mag], [0.66, 0.74, knob], [0.74, 0.82, add(knob, 0, 0, 0.13)], [0.83, 0.88, add(knob, 0, -0.06, 0)], [0.9, 0.98, ZERO]]),
        reach: hold(p, 0.06, 0.12, 0.9, 0.98),
        magInHand: p > 0.2 && p < 0.58,
      }
    }
    case 'carbine': {
      // spent mag stripped down fast, fresh one punched up, then the palm slaps the bolt catch on the left
      const punch = bump(p, 0.58, 0.68)
      const slap = bump(p, 0.77, 0.86)
      const catchAt = add(mag, -0.06, 0.1, 0.03)
      return {
        rx: punch * 0.08,
        rz: slap * 0.14,
        ty: punch * 0.018 + slap * 0.008,
        hand: track(p, [[0.04, 0.14, mag], [0.16, 0.3, POUCH], [0.42, 0.56, add(mag, 0, -0.09, 0)], [0.56, 0.6, mag], [0.68, 0.76, add(catchAt, -0.07, 0, 0)], [0.76, 0.8, catchAt], [0.88, 0.97, ZERO]]),
        reach: hold(p, 0.03, 0.1, 0.88, 0.97),
        magInHand: p > 0.14 && p < 0.6,
      }
    }
    case 'drum': {
      // the drum is slid out of the side of the gun, a full one slid back in, then the knob on top pulled back
      const out = add(mag, -0.2, -0.03, 0)
      const knob: Vec3 = [0, 0.13, 0.04]
      const yank = bump(p, 0.8, 0.9)
      const seat = bump(p, 0.64, 0.72)
      return {
        rz: yank * 0.22 + seat * 0.1,
        ty: seat * 0.016 + yank * 0.008,
        hand: add(track(p, [[0.08, 0.2, mag], [0.2, 0.3, out], [0.32, 0.42, POUCH], [0.44, 0.54, out], [0.54, 0.64, mag], [0.7, 0.8, knob], [0.92, 0.99, ZERO]]), 0, 0, yank * 0.11),
        reach: hold(p, 0.05, 0.1, 0.92, 0.98),
        magInHand: p > 0.2 && p < 0.64,
      }
    }
    case 'belt': {
      // feed cover up, empty box off, full one hung, belt laid across, cover slammed, handle charged
      const cover: Vec3 = [0.02, 0.16, 0.12]
      const slam = bump(p, 0.7, 0.8)
      const charge = bump(p, 0.86, 0.95)
      return {
        rx: -slam * 0.1,
        rz: -charge * 0.2,
        ty: -slam * 0.028 + charge * 0.014,
        hand: add(track(p, [[0.06, 0.14, cover], [0.18, 0.28, mag], [0.3, 0.4, POUCH], [0.42, 0.54, mag], [0.56, 0.64, add(cover, -0.07, -0.05, 0)], [0.64, 0.68, add(cover, 0.03, -0.05, 0)], [0.69, 0.74, cover], [0.8, 0.86, [0.11, 0.03, 0.08]], [0.95, 1, ZERO]]), 0, 0, charge * 0.11),
        reach: hold(p, 0.04, 0.09, 0.95, 1),
        magInHand: p > 0.28 && p < 0.54,
      }
    }
    case 'bolt': {
      // right hand lifts the bolt and draws it back, left swaps the box mag, right drives the bolt home
      const handle: Vec3 = [0.07, 0.09, -0.02]
      const back = add(handle, 0, 0.01, 0.11)
      const seat = bump(p, 0.65, 0.72)
      const r = track(p, [[0.02, 0.09, handle], [0.1, 0.17, back], [0.2, 0.28, ZERO], [0.72, 0.8, back], [0.83, 0.89, handle], [0.92, 0.98, ZERO]])
      return {
        rx: seat * 0.05,
        ty: seat * 0.012 + bump(p, 0.84, 0.9) * 0.006,
        rhand: r,
        rreach: Math.max(hold(p, 0.02, 0.08, 0.2, 0.28), hold(p, 0.72, 0.79, 0.9, 0.98)),
        hand: track(p, [[0.2, 0.32, mag], [0.33, 0.43, POUCH], [0.5, 0.65, mag], [0.7, 0.8, ZERO]]),
        reach: hold(p, 0.2, 0.28, 0.68, 0.8),
        magInHand: p > 0.32 && p < 0.65,
      }
    }
    case 'pistol': {
      // pistol up high: release, spent mag falls away, fresh one slapped into the grip, slide racked back
      const base = add(mag, 0, -0.09, 0)
      const slide: Vec3 = [0.01, 0.13, 0.02]
      const seat = bump(p, 0.6, 0.68)
      const rack = bump(p, 0.78, 0.9)
      return {
        rx: seat * 0.09 + rack * 0.1,
        ty: bump(p, 0.12, 0.2) * 0.008 + seat * 0.014,
        hand: add(track(p, [[0.04, 0.16, base], [0.17, 0.32, POUCH], [0.42, 0.54, add(base, 0, -0.08, 0)], [0.55, 0.6, base], [0.66, 0.76, slide], [0.9, 0.98, ZERO]]), 0, 0, rack * 0.1),
        reach: hold(p, 0.03, 0.1, 0.9, 0.98),
        magInHand: p > 0.16 && p < 0.6,
      }
    }
    case 'revolver': {
      // cylinder swung out, muzzle up so the empties drop as the palm hits the ejector, muzzle down, speedloader, flick shut
      const cyl: Vec3 = [-0.02, 0.1, -0.03]
      const dump = bump(p, 0.14, 0.4)
      const load = hold(p, 0.38, 0.48, 0.72, 0.8)
      const flick = bump(p, 0.8, 0.9)
      return {
        rx: dump * 0.85 - load * 0.45 + flick * 0.05,
        rz: -flick * 0.2,
        ty: flick * 0.012,
        hand: track(p, [[0.06, 0.18, add(cyl, 0, 0, -0.08)], [0.22, 0.28, add(cyl, 0, 0, -0.02)], [0.31, 0.42, POUCH], [0.46, 0.6, add(cyl, 0, 0, 0.07)], [0.62, 0.68, add(cyl, 0, 0, 0.03)], [0.72, 0.8, ZERO]]),
        reach: hold(p, 0.05, 0.12, 0.72, 0.8),
        magInHand: p > 0.4 && p < 0.66,
      }
    }
    case 'stripper': {
      // bolt drawn back, a clip stood in the guide on top, rounds thumbed down, clip flicked off, bolt snaps shut
      const top: Vec3 = [0, 0.14, -0.02]
      const press = bump(p, 0.52, 0.68)
      const snap = bump(p, 0.82, 0.92)
      return {
        rx: -press * 0.16 + snap * 0.12,
        ty: -press * 0.018 + snap * 0.014,
        hand: track(p, [[0.05, 0.16, add(top, 0, -0.03, 0.04)], [0.17, 0.22, add(top, 0, -0.03, 0.11)], [0.26, 0.36, POUCH], [0.4, 0.52, add(top, 0, 0.06, 0)], [0.53, 0.66, add(top, 0, -0.01, 0)], [0.7, 0.8, add(top, 0, -0.03, 0.11)], [0.81, 0.85, add(top, 0, -0.03, 0.03)], [0.9, 0.98, ZERO]]),
        reach: hold(p, 0.04, 0.12, 0.9, 0.98),
        magInHand: p > 0.34 && p < 0.7,
      }
    }
    case 'breakopen': {
      // right thumb on the top lever, barrels drop, muzzle up so the empties fall, two shells thumbed into the
      // chambers one at a time, then a flick snaps the gun shut
      const breech: Vec3 = [-0.01, 0.07, grip[2] - 0.12]
      const dump = bump(p, 0.18, 0.4)
      const snap = bump(p, 0.74, 0.86)
      const feeding = p > 0.34 && p < 0.66
      return {
        rx: dump * 0.4 - hold(p, 0.36, 0.44, 0.62, 0.7) * 0.15 + snap * 0.35,
        ty: dump * 0.06 + snap * 0.05,
        rhand: [0, 0.07 * bump(p, 0.06, 0.2), 0],
        rreach: bump(p, 0.06, 0.2) * 0.5,
        // before and after feeding the left hand rides the fore-end down with the open barrels
        hand: feeding ? track(p, [[0.34, 0.37, POUCH], [0.4, 0.48, breech], [0.49, 0.53, POUCH], [0.54, 0.6, add(breech, 0.025, 0, 0)], [0.62, 0.66, ZERO]]) : [0, -0.09 * breakOpen(p), 0],
        reach: hold(p, 0.32, 0.38, 0.62, 0.68),
        magInHand: feeding && (p < 0.48 || (p > 0.53 && p < 0.6)),
      }
    }
    case 'shotgun':
    case 'lever': {
      // gun rolled so the loading port shows, shells pushed in one by one, then the pump (or two strokes of the lever)
      const port: Vec3 = style === 'lever' ? [0.06, 0.03, grip[2] - 0.09] : [-0.01, -0.07, grip[2] - 0.1]
      // each shell: the hand dips to the belt and comes back up to the port (k = 1 at the belt)
      const k = SHELLS.reduce((m, at) => Math.max(m, bump(p, at - SHELL_CYCLE + 0.02, at + 0.02)), 0)
      const first = SHELLS[0] - SHELL_CYCLE
      const last = SHELLS[SHELLS.length - 1] + 0.03
      const loading = hold(p, first - 0.06, first + 0.02, last, last + 0.06)
      const feed = lerp3(port, add(port, -0.08, -0.24, 0.08), k)
      const shells = { reach: loading, magInHand: p > first && p < last && k > 0.15 }
      if (style === 'lever') {
        const stroke = Math.max(bump(p, 0.8, 0.9), bump(p, 0.9, 0.98))
        return { ...shells, rx: -stroke * 0.14, rz: -stroke * 0.12, ty: stroke * 0.016, hand: lerp3(ZERO, feed, loading), rhand: [0, -0.09 * stroke, 0.05 * stroke], rreach: stroke * 0.3 }
      }
      const pump = bump(p, 0.8, 0.94)
      return { ...shells, rx: pump * 0.05, ty: pump * 0.01, hand: add(lerp3(ZERO, feed, loading), 0, 0, 0.13 * pump) }
    }
  }
}

/** Spent cases that fly out of the gun: break-open and revolver cylinders are dumped all at once. */
export const EJECT: Partial<Record<ReloadStyle, { at: number; count: number }>> = { breakopen: { at: 0.24, count: 2 }, revolver: { at: 0.24, count: 6 } }

/** Reload choreography for one gun by progress p (0..1). */
export function reloadPose(style: ReloadStyle, p: number, parts: GunParts = DEFAULT_PARTS): ReloadPose {
  if (p <= 0 || p >= 1) return REST
  const w = work(style, p, parts)
  const { at, rot } = STAGE[style]
  // the shotgun and lever roll back before they are worked; everything else stays up until the end
  const up = style === 'shotgun' || style === 'lever' ? hold(p, 0, 0.14, 0.76, 0.9) : hold(p, 0, 0.13, 0.88, 1)
  return {
    ...REST,
    ...w,
    rx: rot[0] * up + (w.rx ?? 0),
    ry: rot[1] * up + (w.ry ?? 0),
    rz: rot[2] * up + (w.rz ?? 0),
    at: [at[0] * up, at[1] * up, at[2] * up],
  }
}
