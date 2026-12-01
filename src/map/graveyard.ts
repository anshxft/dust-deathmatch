import { HIDDEN, type Solid, type Vec3 } from './building'
import type { KitPiece } from './detail'
import { IRON_FENCE } from './fences'
import type { LandmarkSign } from './landmarks'

/**
 * Boot Hill, the graveyard north-west of town (cell -22, -66): a wrought-iron fence with a gate under a timber arch
 * on the town side, rows of graves - each a mound with a headstone or a wooden cross at its head - and a dead tree.
 * Headstones and the tree are low cover; the rest is drawn by Blender kit pieces (kit_landmarks.py).
 */

export const GRAVEYARD_CENTRE: [number, number] = [-22, -66]
const [CX, CZ] = GRAVEYARD_CENTRE
const HL = 8 // half length (x)
const HW = 6 // half width (z)
const GATE = 2.4
const ARCH = '#5a4532'
const FENCE_H = 1.15

/** Seeded so the graves are the same every match. */
function rand(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** Iron fence runs round the plot, open at the gate in the middle of the east side. */
function fence(): Solid[] {
  const t = 0.1
  const run = (x: number, z: number, lx: number, lz: number): Solid => ({ pos: [CX + x, FENCE_H / 2, CZ + z], size: [lx, FENCE_H, lz], color: IRON_FENCE })
  const side = (HW * 2 - GATE) / 2
  return [
    run(0, -HW, HL * 2, t),
    run(0, HW, HL * 2, t),
    run(-HL, 0, t, HW * 2),
    run(HL, -HW + side / 2, t, side),
    run(HL, HW - side / 2, t, side),
  ]
}

/** The gate arch: two posts and a beam carrying the board. */
function arch(): Solid[] {
  const post = (z: number): Solid => ({ pos: [CX + HL, 1.6, CZ + z], size: [0.22, 3.2, 0.22], color: ARCH })
  return [post(-GATE / 2 - 0.15), post(GATE / 2 + 0.15), { pos: [CX + HL, 3.25, CZ], size: [0.22, 0.2, GATE + 0.8], color: ARCH }]
}

export function graveyard(): { solids: Solid[]; pieces: KitPiece[]; signs: LandmarkSign[] } {
  const r = rand(42)
  const solids: Solid[] = [...fence(), ...arch()]
  const pieces: KitPiece[] = []
  // rows of graves running north-south, heads to the west, markers facing the gate
  for (const gx of [-5.5, -1.8, 1.9]) {
    for (let gz = -4.4; gz <= 4.5; gz += 2.2) {
      if (r() < 0.12) continue // an empty plot here and there
      const jitter = (r() - 0.5) * 0.3
      const head: Vec3 = [CX + gx - 1.1, 0, CZ + gz + jitter]
      pieces.push({ kind: 'grave', pos: [CX + gx, 0, CZ + gz + jitter], yaw: (r() - 0.5) * 0.1, sx: 0.9 + r() * 0.2, sy: 1 })
      const yaw = Math.PI / 2 + (r() - 0.5) * 0.25
      if (r() < 0.55) {
        const k = 0.85 + r() * 0.3
        pieces.push({ kind: 'headstone', pos: head, yaw, sx: k, sy: k, sz: k })
        solids.push({ pos: [head[0], 0.45 * k, head[2]], size: [0.3, 0.9 * k, 0.72 * k], color: HIDDEN })
      } else {
        pieces.push({ kind: 'cross', pos: head, yaw, sx: 1, sy: 0.85 + r() * 0.3 })
      }
    }
  }
  pieces.push({ kind: 'deadtree', pos: [CX + 5.6, 0, CZ + 3.6], yaw: 2.1, sx: 1, sy: 1 })
  solids.push({ pos: [CX + 5.6, 1.5, CZ + 3.6], size: [0.5, 3, 0.5], color: HIDDEN })
  const signs: LandmarkSign[] = [{ pos: [CX + HL + 0.13, 3.25, CZ], yaw: Math.PI / 2, text: 'BOOT HILL', w: 2.6 }]
  return { solids, pieces, signs }
}

/** The graveyard plot and its approach: nothing else is built or scattered here. */
export function inGraveyard(x: number, z: number, margin = 2): boolean {
  return Math.abs(x - CX) < HL + margin && Math.abs(z - CZ) < HW + margin
}
