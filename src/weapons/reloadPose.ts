import type { GunId } from './loadout'

const ease = (t: number) => t * t * (3 - 2 * t)
const span = (p: number, a: number, b: number) => Math.min(1, Math.max(0, (p - a) / (b - a)))
const bump = (p: number, a: number, b: number) => {
  const t = span(p, a, b)
  return t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0
}
/** 0 → 1 over [a, b], held, then 1 → 0 over [c, d] */
const hold = (p: number, a: number, b: number, c: number, d: number) => ease(span(p, a, b)) * (1 - ease(span(p, c, d)))

export type ReloadStyle = 'rifle' | 'smg' | 'revolver' | 'pistol' | 'bolt' | 'shotgun'
export const RELOAD_STYLE: Record<GunId, ReloadStyle> = {
  rifle: 'rifle',
  smg: 'smg',
  pistol: 'revolver',
  heavy: 'pistol',
  sniper: 'bolt',
  shotgun: 'shotgun',
}

export type Vec3 = [number, number, number]

export type ReloadPose = {
  /** viewmodel rotation (rad): pitch (+ muzzle up), yaw, roll */
  rx: number
  ry: number
  rz: number
  /** viewmodel lift (m), for slaps and jolts */
  ty: number
  /** support hand offset from its grip (m, viewmodel space: +x right, +y up, +z toward the player) */
  hand: Vec3
  /** how far the support hand has left its grip, 0..1 (arms IK) */
  reach: number
  /** a fresh magazine / speedloader / shell is in the support hand */
  magInHand: boolean
}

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
}

const REST: ReloadPose = { rx: 0, ry: 0, rz: 0, ty: 0, hand: [0, 0, 0], reach: 0, magInHand: false }
const POUCH: Vec3 = [-0.05, -0.2, 0.12]

/** a·ka + b·kb */
const mix = (a: Vec3, ka: number, b: Vec3, kb: number): Vec3 => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]

/** Box magazine swap shared by the mag-fed guns: hand drops to the pouch, brings a fresh mag, seats it. */
function magSwap(p: number, out: [number, number], back: [number, number]) {
  const down = ease(span(p, out[0], out[1]))
  const up = ease(span(p, back[0], back[1]))
  return { handOut: down * (1 - up), magInHand: p > out[1] && p < back[1] + 0.02 }
}

/** Reload choreography for one gun by progress p (0..1). */
export function reloadPose(style: ReloadStyle, p: number): ReloadPose {
  if (p <= 0 || p >= 1) return REST
  switch (style) {
    case 'rifle': {
      // cant toward you, rock the old mag out, slap a fresh one in, reach over and rack the charging handle
      const tilt = hold(p, 0, 0.12, 0.88, 1)
      const { handOut, magInHand } = magSwap(p, [0.12, 0.3], [0.42, 0.6])
      const slap = bump(p, 0.6, 0.68)
      const rack = bump(p, 0.72, 0.9)
      return {
        rx: tilt * 0.12 - bump(p, 0.14, 0.26) * 0.05 + slap * 0.06 - rack * 0.03,
        ry: tilt * 0.18,
        rz: tilt * 0.38 - rack * 0.18,
        ty: slap * 0.015,
        hand: mix(POUCH, handOut, [0.11, 0.07, 0.15], rack),
        reach: Math.min(1, handOut + rack),
        magInHand,
      }
    }
    case 'smg': {
      // flatter cant the other way, mag from below, then slap the cocking handle up front
      const tilt = hold(p, 0, 0.12, 0.9, 1)
      const { handOut, magInHand } = magSwap(p, [0.14, 0.3], [0.4, 0.56])
      const seat = bump(p, 0.56, 0.64)
      const cock = bump(p, 0.7, 0.88)
      const snap = bump(p, 0.84, 0.9)
      return {
        rx: tilt * 0.08 + seat * 0.05 + snap * 0.05,
        ry: -tilt * 0.12,
        rz: -tilt * 0.3,
        ty: seat * 0.012 + snap * 0.01,
        hand: mix(POUCH, handOut, [-0.02, 0.09, -0.04 + 0.08 * cock], cock),
        reach: Math.min(1, handOut + cock),
        magInHand,
      }
    }
    case 'revolver': {
      // swing the cylinder out, muzzle up to dump the empties, muzzle down, speedloader in, flick it shut
      const open = hold(p, 0.02, 0.15, 0.8, 0.86)
      const dump = bump(p, 0.14, 0.4)
      const load = hold(p, 0.38, 0.48, 0.72, 0.8)
      const flick = bump(p, 0.8, 0.88)
      const pocket = bump(p, 0.18, 0.5)
      const atCyl = hold(p, 0.42, 0.56, 0.7, 0.8)
      return {
        rx: dump * 0.75 - load * 0.35 + flick * 0.04,
        ry: open * 0.1,
        rz: -open * 0.55 - flick * 0.15,
        ty: flick * 0.01,
        hand: mix([-0.03, -0.18, 0.1], pocket, [0.01, -0.02, 0.06], atCyl),
        reach: Math.min(1, pocket + atCyl),
        magInHand: p > 0.3 && p < 0.7,
      }
    }
    case 'pistol': {
      // thumb the release (mag drops), fresh mag into the grip, slap, rack the slide over the top
      const tilt = hold(p, 0, 0.1, 0.9, 1)
      const release = bump(p, 0.1, 0.18)
      const { handOut, magInHand } = magSwap(p, [0.14, 0.32], [0.42, 0.58])
      const seat = bump(p, 0.58, 0.66)
      const rack = bump(p, 0.7, 0.88)
      return {
        rx: tilt * 0.1 + seat * 0.08 + rack * 0.08,
        ry: tilt * 0.12,
        rz: tilt * 0.25,
        ty: release * 0.01 + seat * 0.012,
        hand: mix([-0.03, -0.17, 0.12], handOut, [0, 0.07, 0.1 + 0.05 * rack], rack),
        reach: Math.min(1, handOut + rack),
        magInHand,
      }
    }
    case 'bolt': {
      // bolt up and back, swap the box mag, bolt forward and down
      const roll = hold(p, 0, 0.08, 0.92, 1)
      const atBolt = bump(p, 0.02, 0.24) + bump(p, 0.72, 0.95)
      const open = hold(p, 0.08, 0.16, 0.8, 0.88)
      const { handOut, magInHand } = magSwap(p, [0.26, 0.4], [0.5, 0.64])
      const seat = bump(p, 0.62, 0.68)
      return {
        rx: roll * 0.06 + seat * 0.05,
        ry: roll * 0.1,
        rz: -roll * 0.22,
        ty: seat * 0.01,
        hand: mix(POUCH, handOut, [0.1, 0.03, 0.16 + 0.06 * open], atBolt),
        reach: Math.min(1, handOut + atBolt),
        magInHand,
      }
    }
    case 'shotgun': {
      // roll the gun belly-up, thumb shells into the tube one by one, roll back and pump
      const roll = hold(p, 0, 0.14, 0.76, 0.84)
      // each shell: the hand dips to the belt and comes back up to the loading port (k = 1 at the belt)
      const k = SHELLS.reduce((m, at) => Math.max(m, bump(p, at - SHELL_CYCLE + 0.02, at + 0.02)), 0)
      const loading = p > SHELLS[0] - SHELL_CYCLE && p < SHELLS[SHELLS.length - 1] + 0.03 ? 1 : 0
      const pump = bump(p, 0.8, 0.94)
      return {
        rx: roll * 0.16 + pump * 0.03,
        ry: roll * 0.1,
        rz: roll * 0.9,
        ty: pump * 0.008,
        hand: mix([-0.02, -0.07 - 0.1 * k, 0.06], loading, [0, 0, 0.1], pump),
        reach: Math.min(1, loading * 0.7 + pump * 0.3),
        magInHand: loading === 1 && k > 0.2,
      }
    }
  }
}
