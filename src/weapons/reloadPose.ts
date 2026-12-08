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
  breakopen: [{ at: 0.16, sfx: 'bolt' }, { at: 0.48, sfx: 'clip' }, { at: 0.6, sfx: 'clip' }, { at: 0.78, sfx: 'bolt' }],
  carbine: [{ at: 0.14, sfx: 'mag_out' }, { at: 0.6, sfx: 'mag_in' }, { at: 0.79, sfx: 'bolt' }],
  lever: [...SHELLS.map((at) => ({ at, sfx: 'clip' as const })), { at: 0.84, sfx: 'bolt' }, { at: 0.92, sfx: 'bolt' }],
  drum: [{ at: 0.2, sfx: 'mag_out' }, { at: 0.64, sfx: 'mag_in' }, { at: 0.84, sfx: 'bolt' }],
  belt: [{ at: 0.14, sfx: 'clip' }, { at: 0.28, sfx: 'mag_out' }, { at: 0.54, sfx: 'mag_in' }, { at: 0.66, sfx: 'clip' }, { at: 0.78, sfx: 'bolt' }, { at: 0.9, sfx: 'pump' }],
  stripper: [{ at: 0.18, sfx: 'bolt' }, { at: 0.52, sfx: 'clip' }, { at: 0.66, sfx: 'mag_in' }, { at: 0.82, sfx: 'bolt' }],
}

const REST: ReloadPose = { rx: 0, ry: 0, rz: 0, ty: 0, hand: [0, 0, 0], reach: 0, magInHand: false }
const POUCH: Vec3 = [-0.05, -0.2, 0.12]

/** Rifle: the magazine (back along the gun from the handguard grip) and the charging handle on the right. */
const RIFLE_MAG: Vec3 = [0, -0.01, 0.1]
const RIFLE_RACK: Vec3 = [0.09, 0.04, 0.12]
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** a·ka + b·kb */
const mix = (a: Vec3, ka: number, b: Vec3, kb: number): Vec3 => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]

/** Box magazine swap shared by the mag-fed guns: hand drops to the pouch, brings a fresh mag, seats it. */
function magSwap(p: number, out: [number, number], back: [number, number]) {
  const down = ease(span(p, out[0], out[1]))
  const up = ease(span(p, back[0], back[1]))
  return { handOut: down * (1 - up), magInHand: p > out[1] && p < back[1] + 0.02 }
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

/** Reload choreography for one gun by progress p (0..1). */
export function reloadPose(style: ReloadStyle, p: number): ReloadPose {
  if (p <= 0 || p >= 1) return REST
  switch (style) {
    case 'rifle': {
      // muzzle tipped up and brought up into view; the hand slides back to the mag, pulls it down and away, brings a
      // fresh one up into the well, rocks it home, then reaches over to rack the charging handle on the right
      const tilt = hold(p, 0, 0.12, 0.88, 1)
      const slap = bump(p, 0.56, 0.64)
      const jolt = bump(p, 0.78, 0.86)
      let hand: Vec3 = [0, 0, 0]
      hand = lerp3(hand, RIFLE_MAG, ease(span(p, 0.08, 0.18)))
      hand = lerp3(hand, POUCH, ease(span(p, 0.22, 0.34)))
      hand = lerp3(hand, RIFLE_MAG, ease(span(p, 0.44, 0.56)))
      hand = lerp3(hand, RIFLE_RACK, ease(span(p, 0.64, 0.74)))
      hand = lerp3(hand, [0, 0, 0], ease(span(p, 0.86, 0.96)))
      hand = [hand[0], hand[1], hand[2] + jolt * 0.05] // yank the handle back
      return {
        rx: tilt * 0.5 + slap * 0.05,
        ry: tilt * 0.14,
        rz: tilt * 0.3 - jolt * 0.05,
        ty: tilt * 0.08 + slap * 0.012,
        hand,
        reach: hold(p, 0.04, 0.1, 0.88, 0.96),
        magInHand: p > 0.2 && p < 0.58,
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
        rx: tilt * 0.42 + seat * 0.05 + snap * 0.05,
        ry: -tilt * 0.12,
        rz: -tilt * 0.45,
        ty: tilt * 0.07 + seat * 0.012 + snap * 0.01,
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
      // pistol brought up high and canted to watch the mag well: thumb the release, fresh mag in, slap, rack the slide
      const tilt = hold(p, 0, 0.1, 0.9, 1)
      const release = bump(p, 0.1, 0.18)
      const { handOut, magInHand } = magSwap(p, [0.14, 0.32], [0.42, 0.58])
      const seat = bump(p, 0.58, 0.66)
      const rack = bump(p, 0.7, 0.88)
      return {
        rx: tilt * 0.5 + seat * 0.08 + rack * 0.08,
        ry: tilt * 0.12,
        rz: tilt * 0.4,
        ty: tilt * 0.07 + release * 0.01 + seat * 0.012,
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
    case 'breakopen': {
      // thumb the lever and let the barrels drop, tip the muzzle up so the empties fall out, two shells from the
      // belt into the chambers, then flick the gun up to snap the barrels shut
      const lift = hold(p, 0, 0.12, 0.86, 1)
      const dump = bump(p, 0.18, 0.4)
      const snap = bump(p, 0.74, 0.84)
      const k = Math.max(bump(p, 0.36, 0.5), bump(p, 0.5, 0.62)) // hand down to the belt and back, once per shell
      const loading = p > 0.36 && p < 0.64 ? 1 : 0
      return {
        rx: lift * 0.35 + dump * 0.45 - loading * 0.25 + snap * 0.3,
        ry: lift * 0.12,
        rz: lift * 0.3,
        // pitching the long gun muzzle-up drops its action below the screen, so lift in step with the pitch
        ty: lift * 0.2 + dump * 0.1 + snap * 0.04,
        // when not feeding shells the hand rides the fore-end down with the open barrels
        hand: [-0.03 * loading, loading ? -0.06 - 0.12 * k : -0.09 * breakOpen(p), 0.04 * loading],
        reach: loading * 0.8,
        magInHand: loading === 1 && k > 0.2,
      }
    }
    case 'carbine': {
      // gun rolled to the right to show the well, spent mag stripped down fast, fresh one punched up, then the hand
      // slaps the bolt release on the left of the receiver
      const tilt = hold(p, 0, 0.1, 0.86, 0.98)
      const { handOut, magInHand } = magSwap(p, [0.12, 0.3], [0.42, 0.58])
      const punch = bump(p, 0.56, 0.66)
      const slap = bump(p, 0.7, 0.88)
      return {
        rx: tilt * 0.3 + punch * 0.07,
        ry: -tilt * 0.2,
        rz: -tilt * 0.55 + slap * 0.12,
        ty: tilt * 0.06 + punch * 0.016 + slap * 0.008,
        hand: mix(POUCH, handOut, [-0.07, 0.05, 0.12], slap),
        reach: Math.min(1, handOut + slap),
        magInHand,
      }
    }
    case 'lever': {
      // loading gate rolled up into view, cartridges thumbed in one by one, then two quick strokes of the lever
      const roll = hold(p, 0, 0.14, 0.74, 0.82)
      const k = SHELLS.reduce((m, at) => Math.max(m, bump(p, at - SHELL_CYCLE + 0.02, at + 0.02)), 0)
      const loading = p > SHELLS[0] - SHELL_CYCLE && p < SHELLS[SHELLS.length - 1] + 0.03 ? 1 : 0
      const work = Math.max(bump(p, 0.8, 0.9), bump(p, 0.9, 0.98))
      return {
        rx: roll * 0.1 - work * 0.12,
        ry: roll * 0.22,
        rz: roll * 0.7 - work * 0.1,
        ty: roll * 0.13 + work * 0.014,
        hand: [0.05 * loading, loading * (0.03 - 0.1 * k), 0.15 * loading],
        reach: loading * 0.85,
        magInHand: loading === 1 && k < 0.8,
      }
    }
    case 'drum': {
      // gun held flat, the drum slid out to the side, a full one slid back in, then the knob on top pulled back
      const tilt = hold(p, 0, 0.1, 0.9, 1)
      const side: Vec3 = [-0.17, -0.05, 0.04]
      const knob: Vec3 = [0, 0.13, 0.02]
      let hand: Vec3 = [0, 0, 0]
      hand = lerp3(hand, [0, -0.04, 0.05], ease(span(p, 0.08, 0.2)))
      hand = lerp3(hand, side, ease(span(p, 0.2, 0.32)))
      hand = lerp3(hand, POUCH, ease(span(p, 0.32, 0.4)))
      hand = lerp3(hand, side, ease(span(p, 0.44, 0.52)))
      hand = lerp3(hand, [0, -0.04, 0.05], ease(span(p, 0.52, 0.64)))
      hand = lerp3(hand, knob, ease(span(p, 0.7, 0.8)))
      hand = lerp3(hand, [0, 0, 0], ease(span(p, 0.9, 0.98)))
      const yank = bump(p, 0.8, 0.9)
      const seat = bump(p, 0.62, 0.7)
      return {
        rx: tilt * 0.22 + seat * 0.04,
        ry: tilt * 0.1,
        rz: tilt * 0.12 + yank * 0.2 + seat * 0.08,
        ty: tilt * 0.09 + seat * 0.014 + yank * 0.008,
        hand: [hand[0], hand[1], hand[2] + yank * 0.09],
        reach: hold(p, 0.05, 0.1, 0.92, 0.98),
        magInHand: p > 0.2 && p < 0.66,
      }
    }
    case 'belt': {
      // open the feed cover, pull the empty box off, hang a full one, lay the belt in, slam the cover, charge
      const tilt = hold(p, 0, 0.08, 0.94, 1)
      const cover: Vec3 = [0.02, 0.15, 0.07]
      const boxAt: Vec3 = [0.02, -0.02, 0.08]
      let hand: Vec3 = [0, 0, 0]
      hand = lerp3(hand, cover, ease(span(p, 0.06, 0.14)))
      hand = lerp3(hand, boxAt, ease(span(p, 0.2, 0.28)))
      hand = lerp3(hand, POUCH, ease(span(p, 0.3, 0.38)))
      hand = lerp3(hand, boxAt, ease(span(p, 0.44, 0.54)))
      hand = lerp3(hand, [0.04, 0.09, 0.08], ease(span(p, 0.58, 0.66)))
      hand = lerp3(hand, cover, ease(span(p, 0.7, 0.76)))
      hand = lerp3(hand, [0.11, 0.02, 0.04], ease(span(p, 0.8, 0.86)))
      hand = lerp3(hand, [0, 0, 0], ease(span(p, 0.94, 1)))
      const slam = bump(p, 0.74, 0.82)
      const charge = bump(p, 0.86, 0.95)
      return {
        rx: tilt * 0.14 - slam * 0.08,
        ry: tilt * 0.08,
        rz: tilt * 0.28 - charge * 0.18,
        ty: tilt * 0.045 - slam * 0.025 + charge * 0.012,
        hand: [hand[0], hand[1], hand[2] + charge * 0.1],
        reach: hold(p, 0.04, 0.09, 0.95, 1),
        magInHand: p > 0.3 && p < 0.54,
      }
    }
    case 'stripper': {
      // bolt pulled back, a clip stood in the guide on top, rounds thumbed down, clip flicked away, bolt snaps shut
      const lift = hold(p, 0, 0.1, 0.88, 1)
      const bolt = bump(p, 0.1, 0.24)
      const atTop = hold(p, 0.34, 0.46, 0.68, 0.76)
      const press = bump(p, 0.48, 0.64)
      const snap = bump(p, 0.8, 0.9)
      const fetch = bump(p, 0.24, 0.42)
      return {
        rx: lift * 0.16 - press * 0.14 + snap * 0.1,
        ry: lift * 0.24,
        rz: -lift * 0.18,
        ty: lift * 0.1 - press * 0.016 + snap * 0.012,
        hand: mix(mix([-0.03, -0.16, 0.1], fetch, [0.02, 0.11 - press * 0.05, 0.08], atTop), 1, [0.03, 0.1, 0.14], bolt),
        reach: Math.min(1, fetch + atTop + bolt),
        magInHand: p > 0.3 && p < 0.7,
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
