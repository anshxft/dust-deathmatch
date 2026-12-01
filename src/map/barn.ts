import layout from './barn.json'
import { HIDDEN, wallBand, type Solid, type Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * The hay barn in the farm cell west of town (modelled in Blender from the same barn.json: kit_landmarks.py).
 * The model is drawn as one kit piece; here are its invisible colliders - walls with real openings, the gambrel
 * gables and roof as stepped slabs, the loft on its beam and posts, the stair and loft rail - and its hay bales,
 * which are visible cover (drawn by the bale kit piece).
 */

const [CX, CZ] = layout.center
const HL = layout.length / 2
const HW = layout.width / 2
const T = layout.wall
const { eave: EAVE, ridge: RIDGE } = layout
const [BREAK_W, BREAK_Y] = layout.break
export const HAY = '#c9a85a'
const BALE: Vec3 = [1, 0.45, 0.5]

/** Underside of the gambrel roof over barn-local z. */
export function barnRoofY(z: number): number {
  const a = Math.abs(z)
  if (a >= BREAK_W) return EAVE + ((HW - a) / (HW - BREAK_W)) * (BREAK_Y - EAVE)
  return BREAK_Y + ((BREAK_W - a) / BREAK_W) * (RIDGE - BREAK_Y)
}

/** A box by its barn-local extents (x along the barn, z across it), in world space. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color = HIDDEN): Solid {
  return { pos: [CX + (x0 + x1) / 2, (y0 + y1) / 2, CZ + (z0 + z1) / 2], size: [x1 - x0, y1 - y0, z1 - z0], color }
}

type Wall = 'n' | 's' | 'e' | 'w'

/** One wall up to the eave, split into horizontal bands at every opening's sill and head so stacked openings work. */
function wall(side: Wall): Solid[] {
  const ops = layout.openings.filter((o) => o.wall === side)
  const long = side === 'n' || side === 's'
  const length = long ? layout.length - 2 * T : layout.width
  const cuts = [...new Set([0, EAVE, ...ops.flatMap((o) => [o.y0, o.y1]).filter((y) => y > 0 && y < EAVE)])].sort((a, b) => a - b)
  const make = (c: number, len: number, y0: number, y1: number): Solid => {
    if (side === 'n') return box(c - len / 2, c + len / 2, y0, y1, -HW, -HW + T)
    if (side === 's') return box(c - len / 2, c + len / 2, y0, y1, HW - T, HW)
    if (side === 'e') return box(HL - T, HL, y0, y1, c - len / 2, c + len / 2)
    return box(-HL, -HL + T, y0, y1, c - len / 2, c + len / 2)
  }
  const out: Solid[] = []
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const [a, b] = [cuts[i], cuts[i + 1]]
    const gaps = ops.filter((o) => o.y0 <= a + 1e-6 && o.y1 >= b - 1e-6).map((o) => ({ at: o.at, width: o.w, y0: a, y1: b }))
    out.push(...wallBand(length, a, b, gaps, make))
  }
  if (!long) out.push(...gableTop(side, ops))
  return out
}

/** The gable above the eave, as half-metre columns up to the roof line (shy of it, never poking through). */
function gableTop(side: Wall, ops: typeof layout.openings): Solid[] {
  const out: Solid[] = []
  const x0 = side === 'e' ? HL - T : -HL
  for (let z = -HW; z < HW - 1e-6; z += 0.5) {
    const top = barnRoofY(Math.max(Math.abs(z), Math.abs(z + 0.5)))
    const over = ops.filter((o) => o.y1 > EAVE && o.at - o.w / 2 <= z + 1e-6 && o.at + o.w / 2 >= z + 0.5 - 1e-6)
    const bottom = Math.max(EAVE, ...over.map((o) => o.y1))
    if (top > bottom) out.push(box(x0, x0 + T, bottom, top, z, z + 0.5))
  }
  return out
}

/** The roof as slabs stepped up the two steep lower slopes and one over the shallow top. */
function roof(): Solid[] {
  const out: Solid[] = []
  const bands = 5
  for (const s of [-1, 1]) {
    for (let i = 0; i < bands; i += 1) {
      const a = BREAK_W + ((HW - BREAK_W) * i) / bands
      const b = BREAK_W + ((HW - BREAK_W) * (i + 1)) / bands
      const [z0, z1] = s > 0 ? [a, b] : [-b, -a]
      out.push(box(-HL, HL, barnRoofY(b), barnRoofY(a) + 0.25, z0, z1))
    }
  }
  out.push(box(-HL, HL, BREAK_Y, RIDGE + 0.3, -BREAK_W, BREAK_W))
  return out
}

function loft(): Solid[] {
  const { top, x0: lx, posts } = layout.loft
  const st = layout.stairs
  const out: Solid[] = [
    box(lx, HL - T, top - 0.2, top, -HW + T, HW - T), // deck
    box(lx - 0.1, lx + 0.18, top - 0.5, top - 0.2, -HW + T, HW - T), // beam under its open edge
    ...posts.map((pz) => box(lx - 0.075, lx + 0.175, 0, top - 0.5, pz - 0.125, pz + 0.125)),
    // rail along the open edge, stopping at the stair head
    box(lx - 0.05, lx + 0.05, top, top + 1, -(HW - T), st.z - st.width / 2 - 0.1),
  ]
  const steps = Math.round(top / 0.2)
  for (let i = 0; i < steps; i += 1) {
    out.push(box(st.x0 + i * 0.3, st.x0 + (i + 1) * 0.3, 0, (i + 1) * 0.2, st.z - st.width / 2, st.z + st.width / 2))
  }
  return out
}

/** The two sliding door leaves pushed open along the east gable. */
function doorLeaves(): Solid[] {
  const big = layout.openings.find((o) => o.kind === 'barn')
  if (!big) return []
  const w = big.w / 2
  return [box(HL, HL + 0.16, 0, big.y1 + 0.12, w, 2 * w + 0.1), box(HL, HL + 0.16, 0, big.y1 + 0.12, -2 * w - 0.1, -w)]
}

/** Invisible colliders of the barn shell. */
export const BARN_HIDDEN: Solid[] = [...(['n', 's', 'e', 'w'] as Wall[]).flatMap(wall), ...roof(), ...loft(), ...doorLeaves()]

/** Hay bales inside and round the barn: real cover, drawn as the Blender bale. */
export const BARN_BALES: Solid[] = layout.bales.map(([x, y, z, alongX]) => {
  const [sx, sy, sz] = alongX ? BALE : [BALE[2], BALE[1], BALE[0]]
  return { pos: [CX + x, y + sy / 2, CZ + z], size: [sx, sy, sz], color: HAY }
})

export const isBale = (s: Solid) => s.color === HAY && s.size[1] === BALE[1]

/** The barn model and one bale model per bale. */
export function barnPieces(): KitPiece[] {
  return [
    { kind: 'barn', pos: [CX, 0, CZ], yaw: 0, sx: 1, sy: 1 },
    ...layout.bales.map(([x, y, z, alongX]): KitPiece => ({ kind: 'haybale', pos: [CX + x, y, CZ + z], yaw: alongX ? 0 : Math.PI / 2, sx: 1, sy: 1 })),
  ]
}

/** The barn and its yard (with the bales stacked outside the big doors): nothing else is built or scattered here. */
export function inBarnYard(x: number, z: number, margin = 2): boolean {
  return x > CX - HL - margin && x < CX + HL + 4 + margin && Math.abs(z - CZ) < HW + margin
}
