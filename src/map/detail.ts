import { DOOR_W, FLOOR_H, WALL_T, WIN_SILL, WIN_TOP, WIN_W, type BuildingDef, type Side, type Solid, type Vec3 } from './building'
import { DISTRICT_BUILDINGS, DISTRICT_NAMED, TOWN_BUILDINGS } from './town'

/** Decorative-only geometry (no colliders): porches, frames, fences. Colours pick the texture via surfaceFor. */
export type Roof = { pos: Vec3; w: number; d: number; rise: number; alongX: boolean }
export type Sign = { pos: Vec3; yaw: number; text: string }
/** Grime overlay quad on a wall face: `kind` 0 = dirt band at the base, 1 = streak under a window. */
export type Grime = { pos: Vec3; yaw: number; w: number; h: number; kind: 0 | 1 }

const YAW: Record<Side, number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }

/** [from, to] stretches along a side of length `len` that skip its doorways. */
function doorlessSpans(def: BuildingDef, side: Side, len: number): Array<[number, number]> {
  const doors = def.doors.filter((d) => d.side === side).map((d) => d.at).sort((a, b) => a - b)
  const out: Array<[number, number]> = []
  let from = -len / 2
  for (const d of doors) {
    if (d - DOOR_W / 2 - FRAME - from > 0.05) out.push([from, d - DOOR_W / 2 - FRAME])
    from = d + DOOR_W / 2 + FRAME
  }
  if (len / 2 - from > 0.05) out.push([from, len / 2])
  return out
}

function grime(def: BuildingDef): Grime[] {
  const out: Grime[] = []
  const o = WALL_T / 2 + 0.135 // just proud of the 0.12 m plinth so it never z-fights
  for (const side of ['n', 's', 'e', 'w'] as Side[]) {
    const len = alongX(side) ? def.w : def.d
    for (const [a, b] of doorlessSpans(def, side, len)) out.push({ pos: onSide(def, side, (a + b) / 2, o, 1.1), w: b - a, h: 1.2, kind: 0, yaw: YAW[side] })
  }
  for (const w of def.windows ?? []) {
    const y = w.floor * FLOOR_H + WIN_SILL
    out.push({ pos: onSide(def, w.side, w.at, o, y - 0.55), w: WIN_W, h: 1.1, kind: 1, yaw: YAW[w.side] })
  }
  return out
}

const PORCH_D = 2.2
const PORCH_H = 2.8
const POST = 0.16
const FRAME = 0.1
const TRIM = '#5a4532'

/** Point on a side's outer face: `along` metres along it, `out` metres outward. */
function onSide(def: BuildingDef, side: Side, along: number, out: number, y: number): Vec3 {
  if (side === 'e') return [def.x + def.w / 2 + out, y, def.z + along]
  if (side === 'w') return [def.x - def.w / 2 - out, y, def.z + along]
  if (side === 's') return [def.x + along, y, def.z + def.d / 2 + out]
  return [def.x + along, y, def.z - def.d / 2 - out]
}
const alongX = (side: Side) => side === 'n' || side === 's'
const sized = (side: Side, along: number, out: number, h: number): Vec3 => (alongX(side) ? [along, h, out] : [out, h, along])

function porch(def: BuildingDef, side: Side): Solid[] {
  const len = alongX(side) ? def.w : def.d
  const out: Solid[] = [{ pos: onSide(def, side, 0, PORCH_D / 2, PORCH_H), size: sized(side, len + 0.4, PORCH_D + 0.2, 0.12), color: TRIM }]
  for (const a of [-len / 2 + 0.2, len / 2 - 0.2]) {
    out.push({ pos: onSide(def, side, a, PORCH_D - 0.1, PORCH_H / 2), size: [POST, PORCH_H, POST], color: TRIM })
  }
  return out
}

function frames(def: BuildingDef): Solid[] {
  const out: Solid[] = []
  const add = (side: Side, at: number, y0: number, y1: number, w: number) => {
    const o = WALL_T / 2 + 0.02
    out.push(
      { pos: onSide(def, side, at - w / 2 - FRAME / 2, o, (y0 + y1) / 2), size: sized(side, FRAME, 0.06, y1 - y0 + FRAME), color: TRIM },
      { pos: onSide(def, side, at + w / 2 + FRAME / 2, o, (y0 + y1) / 2), size: sized(side, FRAME, 0.06, y1 - y0 + FRAME), color: TRIM },
      { pos: onSide(def, side, at, o, y1 + FRAME / 2), size: sized(side, w + FRAME * 2, 0.06, FRAME), color: TRIM },
    )
    if (y0 > 0.01) out.push({ pos: onSide(def, side, at, o + 0.03, y0 - FRAME / 2), size: sized(side, w + FRAME * 2, 0.12, FRAME), color: TRIM })
  }
  for (const w of def.windows ?? []) add(w.side, w.at, w.floor * FLOOR_H + WIN_SILL, w.floor * FLOOR_H + WIN_TOP, WIN_W)
  for (const d of def.doors) add(d.side, d.at, 0, 2.3, DOOR_W)
  return out
}

const STONE = '#8e7a64'
const SHUTTER = '#6b4f36'

/** Corner posts, stone plinth, floor band, eave fascia and window shutters: breaks up the flat box walls. */
function trim(def: BuildingDef): Solid[] {
  const top = def.floors * FLOOR_H
  const out: Solid[] = []
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      out.push({ pos: [def.x + sx * (def.w / 2 + 0.02), top / 2, def.z + sz * (def.d / 2 + 0.02)], size: [0.3, top, 0.3], color: TRIM })
    }
  }
  const sides: Side[] = ['n', 's', 'e', 'w']
  for (const side of sides) {
    const len = (alongX(side) ? def.w : def.d) + 0.1
    for (const [a, b] of doorlessSpans(def, side, len + 0.2)) {
      out.push({ pos: onSide(def, side, (a + b) / 2, WALL_T / 2 + 0.05, 0.25), size: sized(side, b - a, 0.16, 0.5), color: STONE })
    }
    out.push({ pos: onSide(def, side, 0, WALL_T / 2 + 0.07, top - 0.12), size: sized(side, len + 0.5, 0.2, 0.24), color: TRIM })
    if (def.floors === 2) out.push({ pos: onSide(def, side, 0, WALL_T / 2 + 0.04, FLOOR_H), size: sized(side, len + 0.1, 0.12, 0.18), color: TRIM })
  }
  for (const w of def.windows ?? []) {
    const y = w.floor * FLOOR_H + (WIN_SILL + WIN_TOP) / 2
    for (const dir of [-1, 1]) {
      out.push({ pos: onSide(def, w.side, w.at + dir * (WIN_W / 2 + 0.38), WALL_T / 2 + 0.03, y), size: sized(w.side, 0.55, 0.05, WIN_TOP - WIN_SILL), color: SHUTTER })
    }
  }
  return out
}

function fences(): Solid[] {
  const out: Solid[] = []
  // rail fences along the outer alleys, broken into segments with gaps for movement
  for (const x of [-30, 30]) {
    for (let z = -40; z < 40; z += 16) {
      out.push({ pos: [x, 0.55, z + 4], size: [0.08, 0.1, 8], color: TRIM }, { pos: [x, 0.95, z + 4], size: [0.08, 0.1, 8], color: TRIM })
      for (const pz of [z, z + 4, z + 8]) out.push({ pos: [x, 0.6, pz], size: [0.14, 1.2, 0.14], color: TRIM })
    }
  }
  return out
}

export function townDetail(): { boxes: Solid[]; roofs: Roof[]; signs: Sign[]; grime: Grime[] } {
  const boxes: Solid[] = [...fences()]
  const roofs: Roof[] = []
  const signs: Sign[] = []
  const grimes: Grime[] = []
  for (const { def, name, front } of TOWN_BUILDINGS) {
    boxes.push(...porch(def, front), ...frames(def), ...trim(def))
    grimes.push(...grime(def))
    const top = def.floors * FLOOR_H + 0.3
    // gable ridge runs along the street (z), slopes face the street and the back alley
    roofs.push({ pos: [def.x, top + 0.02, def.z], w: def.w + 0.6, d: def.d + 0.6, rise: def.w * 0.22, alongX: false })
    const signPos = onSide(def, front, 0, PORCH_D + 0.05, PORCH_H - 0.45)
    signs.push({ pos: signPos, yaw: front === 'e' ? Math.PI / 2 : -Math.PI / 2, text: name })
  }
  const yawFor: Record<Side, number> = { e: Math.PI / 2, w: -Math.PI / 2, s: 0, n: Math.PI }
  for (const { def, name, front } of DISTRICT_NAMED) {
    boxes.push(...porch(def, front))
    signs.push({ pos: onSide(def, front, 0, PORCH_D + 0.05, PORCH_H - 0.45), yaw: yawFor[front], text: name })
  }
  for (const def of DISTRICT_BUILDINGS) {
    boxes.push(...frames(def), ...trim(def))
    grimes.push(...grime(def))
    const top = def.floors * FLOOR_H + 0.3
    // ridge runs along the longer side
    const ridgeX = def.w > def.d
    roofs.push({ pos: [def.x, top + 0.02, def.z], w: (ridgeX ? def.d : def.w) + 0.6, d: (ridgeX ? def.w : def.d) + 0.6, rise: Math.min(def.w, def.d) * 0.22, alongX: ridgeX })
  }
  return { boxes, roofs, signs, grime: grimes }
}
