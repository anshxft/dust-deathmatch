import { SNOW } from './theme'
import { dressFlight, type Board } from './stairLook'
import { HIDDEN, BOARDWALK_H, DOOR_W, FLOOR_H, FRONTAGE_D, WALL_T, WIN_SILL, WIN_TOP, WIN_W, type BuildingDef, type Side, type Solid, type Vec3 } from './building'
import { DISTRICT_BUILDINGS, DISTRICT_NAMED, LANDMARKS, TOWN_BUILDINGS, TOWN_SOLIDS } from './town'
import { fencePieces, fenceRun } from './fences'
import { WINDMILL_PIECES } from './windmill'
import { BOXCAR_X, BOXCAR_Z } from './districts'
import { batwings, hasInterior, interior } from './interiors'
import { streetProps } from './street'
import { barnPieces } from './barn'
import { vaultParts } from './vault'

/** Decorative-only geometry (no colliders): porches, frames, fences. Colours pick the texture via surfaceFor. */
export type Roof = { pos: Vec3; w: number; d: number; rise: number; alongX: boolean }
export type Sign = { pos: Vec3; yaw: number; text: string; w?: number }
/** A tilted board (lean-to porch roof): centre, length along the wall, depth down the slope, pitch, wall axis. */
export type Lean = { pos: Vec3; len: number; depth: number; pitch: number; side: Side }
/** Window glass pane (visual only). */
export type Pane = { pos: Vec3; size: Vec3 }
/** Grime overlay quad on a wall face: `kind` 0 = dirt band at the base, 1 = streak under a window. */
/** A door leaf on its hinge (mid height): yaw of its long (x) axis when shut, how far it swings into the room, width. */
export type DoorLeaf = { hinge: Vec3; shut: number; swing: number; w: number }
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

const OPEN_ANGLE = (92 * Math.PI) / 180
const DOOR_H_LEAF = 2.2
const NORM: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }

/** Each door leaf hangs from one jamb and swings ~80° into the room, leaving the doorway clear. */
function doorLeaves(def: BuildingDef): DoorLeaf[] {
  return def.doors.map((d) => {
    const [nx, nz] = NORM[d.side]
    const ax = alongX(d.side) ? 1 : 0
    const az = alongX(d.side) ? 0 : 1
    const wall = onSide(def, d.side, d.at - DOOR_W / 2, -WALL_T / 2, 0)
    const shut = Math.atan2(-az, ax)
    const open = Math.atan2(-(az * Math.cos(OPEN_ANGLE) - nz * Math.sin(OPEN_ANGLE)), ax * Math.cos(OPEN_ANGLE) - nx * Math.sin(OPEN_ANGLE))
    const swing = Math.atan2(Math.sin(open - shut), Math.cos(open - shut))
    return { hinge: [wall[0], DOOR_H_LEAF / 2, wall[2]], shut, swing, w: DOOR_W - 0.06 }
  })
}

const FURN = '#8a6a44'
const FLOOR = '#9a8670'
const FURN_DARK = '#7a6248'

/** Ground-floor furniture: a table with two chairs in the room, and a tall shelf against a wall with no door (west is left to the stairs). */
/** Plank floor so the inside reads as a room, not the desert outside. */
function plankFloor(def: BuildingDef): Solid {
  return { pos: [def.x, 0.015, def.z], size: [def.w - WALL_T, 0.03, def.d - WALL_T], color: FLOOR }
}

function furniture(def: BuildingDef): Solid[] {
  const innerW = def.w - WALL_T * 2
  const innerD = def.d - WALL_T * 2
  if (innerW < 3 || innerD < 3) return []
  const floor = plankFloor(def)
  const tx = def.x + innerW * 0.12
  const tz = def.z + innerD * 0.08
  const out: Solid[] = [
    floor,
    { pos: [tx, 0.75, tz], size: [1.4, 0.08, 0.8], color: FURN },
    ...[-0.6, 0.6].flatMap((dx) => [-0.3, 0.3].map((dz): Solid => ({ pos: [tx + dx, 0.36, tz + dz], size: [0.07, 0.72, 0.07], color: FURN_DARK }))),
    ...[-0.75, 0.75].map((dz): Solid => ({ pos: [tx, 0.45, tz + dz], size: [0.45, 0.06, 0.45], color: FURN_DARK })),
    ...[-0.75, 0.75].map((dz): Solid => ({ pos: [tx, 0.7, tz + dz + Math.sign(dz) * 0.2], size: [0.45, 0.5, 0.05], color: FURN_DARK })),
  ]
  const blocked = (side: Side, at: number) => def.doors.some((d) => d.side === side && Math.abs(d.at - at) < 1.6)
  const shelfAt = alongX('n') ? -innerW * 0.25 : 0
  for (const side of ['e', 'n', 's'] as Side[]) {
    const at = side === 'e' ? -innerD * 0.25 : shelfAt
    if (blocked(side, at)) continue
    const p = onSide(def, side, at, -WALL_T / 2 - 0.22, 0.9)
    out.push({ pos: p, size: sized(side, 1.4, 0.4, 1.8), color: FURN })
    break
  }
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

const PORCH_H = 2.8
const FRAME = 0.1
const TRIM = SNOW ? '#454b52' : '#5a4532' // dark steel on the snow map, timber on the sand map

/** Point on a side's outer face: `along` metres along it, `out` metres outward. */
function onSide(def: BuildingDef, side: Side, along: number, out: number, y: number): Vec3 {
  if (side === 'e') return [def.x + def.w / 2 + out, y, def.z + along]
  if (side === 'w') return [def.x - def.w / 2 - out, y, def.z + along]
  if (side === 's') return [def.x + along, y, def.z + def.d / 2 + out]
  return [def.x + along, y, def.z - def.d / 2 - out]
}
const alongX = (side: Side) => side === 'n' || side === 's'
const sized = (side: Side, along: number, out: number, h: number): Vec3 => (alongX(side) ? [along, h, out] : [out, h, along])

const POST_GAP = 2.6
const LEAN_DROP = 0.4
const RAIL_Y = BOARDWALK_H + 0.85

/**
 * Covered front: posts along the boardwalk edge, a railing between them (open in front of doors), a hitching
 * rail out on the street. One-storey shops get a sloping lean-to roof; on two-storey ones the posts carry the balcony.
 */
/** A Blender kit piece (public/models/kit/town.glb): where, facing out of the wall (yaw), and its x/y scale. */
export type KitKind = 'window' | 'sash' | 'door' | 'shutter' | 'cornice' | 'bracket' | 'chimney' | 'crate' | 'trough' | 'lamppost' | 'lantern' | 'well' | 'balustrade' | 'barn' | 'haybale' | 'vault' | 'fence' | 'fencepost' | 'ironfence' | 'ironpost' | 'headstone' | 'cross' | 'grave' | 'deadtree' | 'windmill' | 'boxcar'
export type KitPiece = { kind: KitKind; pos: Vec3; yaw: number; sx: number; sy: number; sz?: number }
/** Turns the kit's +z (out of the wall) to face out of each side. */
const FACING: Record<Side, number> = { e: Math.PI / 2, w: -Math.PI / 2, s: 0, n: Math.PI }
const piece = (kind: KitKind, pos: Vec3, side: Side, sx = 1, sy = 1): KitPiece => ({ kind, pos, yaw: FACING[side], sx, sy })

/** A porch post: base on the boardwalk, height to the beam, and whether its brackets run along x. */
export type Post = { pos: Vec3; h: number; alongX: boolean }

function porch(def: BuildingDef, side: Side, leans: Lean[], postsOut: Post[], pieces: KitPiece[]): Solid[] {
  const len = alongX(side) ? def.w : def.d
  const postH = def.floors >= 2 ? FLOOR_H - 0.2 - BOARDWALK_H : PORCH_H
  const out: Solid[] = []
  const n = Math.max(2, Math.round(len / POST_GAP) + 1)
  const posts = Array.from({ length: n }, (_, i) => -len / 2 + 0.2 + (i * (len - 0.4)) / (n - 1))
  for (const a of posts) postsOut.push({ pos: onSide(def, side, a, FRONTAGE_D - 0.1, BOARDWALK_H), h: postH, alongX: alongX(side) })
  // upper balconies: posts standing on the balcony below carry the next one; turned balustrades round each deck
  for (let f = 1; f < def.floors; f += 1) {
    if (f + 1 < def.floors) for (const a of posts) postsOut.push({ pos: onSide(def, side, a, FRONTAGE_D - 0.1, f * FLOOR_H), h: FLOOR_H - 0.2, alongX: alongX(side) })
    pieces.push(...balustrades(def, side, f * FLOOR_H))
  }
  // railing between neighbouring posts, except where it would block a door
  const doorAt = def.doors.filter((d) => d.side === side).map((d) => d.at)
  for (let i = 0; i + 1 < posts.length; i += 1) {
    const [a, b] = [posts[i], posts[i + 1]]
    if (doorAt.some((d) => d + DOOR_W / 2 + 0.3 > a && d - DOOR_W / 2 - 0.3 < b)) continue
    out.push({ pos: onSide(def, side, (a + b) / 2, FRONTAGE_D - 0.1, RAIL_Y), size: sized(side, b - a, 0.08, 0.1), color: TRIM })
    out.push({ pos: onSide(def, side, (a + b) / 2, FRONTAGE_D - 0.1, RAIL_Y - 0.4), size: sized(side, b - a, 0.06, 0.08), color: TRIM })
  }
  // hitching rail just off the boardwalk, clear of the doors
  const hitch = [-len / 4, len / 4].find((at) => !doorAt.some((d) => Math.abs(d - at) < 2))
  if (hitch !== undefined) {
    for (const e of [-1.1, 1.1]) out.push({ pos: onSide(def, side, hitch + e, FRONTAGE_D + 0.9, 0.5), size: [0.14, 1, 0.14], color: TRIM })
    out.push({ pos: onSide(def, side, hitch, FRONTAGE_D + 0.9, 0.95), size: sized(side, 2.5, 0.1, 0.1), color: TRIM })
  }
  if (def.floors === 1) {
    const pitch = Math.atan2(LEAN_DROP, FRONTAGE_D)
    const depth = Math.hypot(FRONTAGE_D + 0.25, LEAN_DROP)
    leans.push({ pos: onSide(def, side, 0, (FRONTAGE_D + 0.25) / 2, BOARDWALK_H + PORCH_H + LEAN_DROP / 2), len: len + 0.5, depth, pitch, side })
  }
  return out
}

/** Turned balustrade round a balcony deck at height `y`: the long run along the front and a short return at each end. */
function balustrades(def: BuildingDef, side: Side, y: number): KitPiece[] {
  const len = alongX(side) ? def.w : def.d
  const out: KitPiece[] = []
  const run = (from: number, to: number, at: (u: number) => Vec3, face: Side) => {
    const n = Math.max(1, Math.round(to - from))
    for (let i = 0; i < n; i += 1) out.push(piece('balustrade', at(from + ((i + 0.5) * (to - from)) / n), face, (to - from) / n))
  }
  run(-len / 2 + 0.1, len / 2 - 0.1, (u) => onSide(def, side, u, FRONTAGE_D - 0.05, y), side)
  const across: Side = alongX(side) ? 'e' : 's' // kit +x then runs out from the wall
  for (const end of [-1, 1]) run(0.15, FRONTAGE_D - 0.1, (v) => onSide(def, side, (end * (len - 0.1)) / 2, v, y), across)
  return out
}

/** Paint for each shop front, so the street is not one brown. */
const FACADE_PAINT = ['#a8735a', '#8c9a86', '#cbb894', '#7c8a9c', '#b89058', '#9c6a5a', '#a9a08a', '#86765e']
const CAP = '#5a4532'

/**
 * Western false front: the street wall rises past the roof and ends in a capped parapet, flat, stepped or
 * peaked by `style`. It hides the gable and carries the shop's big painted sign.
 */
function falseFront(def: BuildingDef, side: Side, style: number, paint: string, rise: number): { boxes: Solid[]; pieces: KitPiece[]; signY: number } {
  const len = (alongX(side) ? def.w : def.d) + 0.4
  const y0 = def.floors * FLOOR_H
  const h = rise + 1.1
  const boxes: Solid[] = [{ pos: onSide(def, side, 0, -WALL_T / 2, y0 + h / 2), size: sized(side, len, 0.3, h), color: paint }]
  const pieces: KitPiece[] = []
  // each parapet top: a thin cap over the wall, a moulded cornice under it on the street face
  const capAt = (w: number, y: number) => {
    boxes.push({ pos: onSide(def, side, 0, -0.08, y + 0.04), size: sized(side, w, 0.44, 0.08), color: CAP })
    pieces.push(piece('cornice', onSide(def, side, 0, 0, y - 0.21), side, w))
  }
  capAt(len + 0.5, y0 + h)
  // scroll brackets under the main cornice
  const nb = Math.max(2, Math.round(len / 1.3) + 1)
  for (let i = 0; i < nb; i += 1) pieces.push(piece('bracket', onSide(def, side, -len / 2 + 0.2 + (i * (len - 0.4)) / (nb - 1), 0, y0 + h - 0.21), side))
  if (style % 3 === 1) {
    // stepped centre
    boxes.push({ pos: onSide(def, side, 0, -WALL_T / 2, y0 + h + 0.4), size: sized(side, len * 0.45, 0.3, 0.8), color: paint })
    capAt(len * 0.45 + 0.4, y0 + h + 0.8)
  } else if (style % 3 === 2) {
    // two steps to a peak
    boxes.push({ pos: onSide(def, side, 0, -WALL_T / 2, y0 + h + 0.35), size: sized(side, len * 0.6, 0.3, 0.7), color: paint })
    capAt(len * 0.6 + 0.4, y0 + h + 0.7)
    boxes.push({ pos: onSide(def, side, 0, -WALL_T / 2, y0 + h + 1.0), size: sized(side, len * 0.25, 0.3, 0.6), color: paint })
    capAt(len * 0.25 + 0.4, y0 + h + 1.3)
  }
  // a cornice board where the parapet meets the wall
  boxes.push({ pos: onSide(def, side, 0, 0.04, y0 + 0.12), size: sized(side, len + 0.2, 0.16, 0.24), color: CAP })
  return { boxes, pieces, signY: y0 + h * 0.55 }
}

const GLASS_T = 0.03

/** Glass in every window plus a cross of glazing bars. */
function glazing(def: BuildingDef): { panes: Pane[]; bars: Solid[] } {
  const panes: Pane[] = []
  const bars: Solid[] = []
  for (const w of def.windows ?? []) {
    if (w.tall) continue
    const y0 = w.floor * FLOOR_H + WIN_SILL
    const h = WIN_TOP - WIN_SILL
    panes.push({ pos: onSide(def, w.side, w.at, -WALL_T / 2, y0 + h / 2), size: sized(w.side, WIN_W, GLASS_T, h) })
  }
  return { panes, bars }
}

const CHIMNEY = '#8a5a44' // brick (materials.ts)

/** Stone chimney rising through the back slope of the roof. */
/** Brick stack through the roof, finished with the Blender crown (corbelled courses, concrete cap, two clay pots). */
function chimney(def: BuildingDef, back: Side, rise: number, pieces: KitPiece[]): Solid[] {
  const top = def.floors * FLOOR_H
  const h = rise + 1.6
  const len = alongX(back) ? def.w : def.d
  const p = onSide(def, back, len * 0.25, -Math.min(def.w, def.d) * 0.22, top + h / 2)
  pieces.push({ kind: 'chimney', pos: [p[0], top + h, p[2]], yaw: 0, sx: 1, sy: 1 })
  return [{ pos: p, size: [0.8, h, 0.8], color: CHIMNEY }]
}

const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' }

/** Window casings with six-over-six sashes, and door casings (tall windows are doors onto a balcony). */
function frames(def: BuildingDef): KitPiece[] {
  const out: KitPiece[] = []
  const face = WALL_T / 2 // the kit's origin sits on the wall's outer face
  for (const w of def.windows ?? []) {
    const y = w.floor * FLOOR_H
    if (w.tall) out.push(piece('door', onSide(def, w.side, w.at, face, y), w.side))
    else out.push(piece('window', onSide(def, w.side, w.at, face, y + WIN_SILL), w.side), piece('sash', onSide(def, w.side, w.at, face, y + WIN_SILL), w.side))
  }
  for (const d of def.doors) out.push(piece('door', onSide(def, d.side, d.at, face, 0), d.side))
  return out
}

const STONE = SNOW ? '#454b52' : '#8e7a64'

/** Corner posts, stone plinth, floor band, eave fascia and window shutters: breaks up the flat box walls. */
function trim(def: BuildingDef, pieces: KitPiece[]): Solid[] {
  const top = def.floors * FLOOR_H
  const out: Solid[] = []
  if (!SNOW) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        out.push({ pos: [def.x + sx * (def.w / 2 + 0.02), top / 2, def.z + sz * (def.d / 2 + 0.02)], size: [0.3, top, 0.3], color: TRIM })
      }
    }
    for (const w of def.windows ?? []) {
      const y = w.floor * FLOOR_H + (WIN_SILL + WIN_TOP) / 2
      for (const dir of [-1, 1]) {
        pieces.push(piece('shutter', onSide(def, w.side, w.at + dir * (WIN_W / 2 + 0.38), WALL_T / 2, y), w.side, 0.55, WIN_TOP - WIN_SILL))
      }
    }
  }
  const sides: Side[] = ['n', 's', 'e', 'w']
  for (const side of sides) {
    const len = (alongX(side) ? def.w : def.d) + 0.1
    for (const [a, b] of doorlessSpans(def, side, len + 0.2)) {
      out.push({ pos: onSide(def, side, (a + b) / 2, WALL_T / 2 + 0.05, 0.25), size: sized(side, b - a, 0.16, 0.5), color: STONE })
    }
    out.push({ pos: onSide(def, side, 0, WALL_T / 2 + 0.07, top - 0.12), size: sized(side, len + 0.5, 0.2, 0.24), color: TRIM })
    for (let f = 1; f < def.floors; f += 1) out.push({ pos: onSide(def, side, 0, WALL_T / 2 + 0.04, f * FLOOR_H), size: sized(side, len + 0.1, 0.12, 0.18), color: TRIM })
  }
  return out
}

/** Plaster wall colours on the snow map, and the woods their lower boards come in. */
const PLASTER = new Set(['#d9cfbd', '#e9edf0', '#7d8a96', '#454b52'])
const BOARDS = ['#a88a64', '#7a6248', '#8c7a62']
const WAINSCOT_H = 0.95
const BATTEN_GAP = 2.4

/**
 * Breaks up the big blank plaster walls: weathered boards along the bottom and timber battens up the face.
 * Follows the wall pieces themselves, so doorways and windows stay open. Visual only, a few cm proud of the wall.
 */
export function winterWalls(walls: Solid[]): Solid[] {
  const out: Solid[] = []
  for (const s of walls) {
    const [w, h, d] = s.size
    const runsX = w > d
    const len = runsX ? w : d
    const thick = runsX ? d : w
    const base = s.pos[1] - h / 2
    if (!PLASTER.has(s.color) || thick > 0.5 || len < 0.9 || base > 0.1 || h < 0.8) continue
    const wood = BOARDS[Math.abs(Math.round(s.pos[0] / 7) + Math.round(s.pos[2] / 7) * 2) % BOARDS.length]
    const size = (along: number, across: number, high: number): Vec3 => (runsX ? [along, high, across] : [across, high, along])
    const boardH = Math.min(WAINSCOT_H, h)
    out.push({ pos: [s.pos[0], base + boardH / 2, s.pos[2]], size: size(len + 0.02, thick + 0.34, boardH), color: wood })
    out.push({ pos: [s.pos[0], base + boardH + 0.04, s.pos[2]], size: size(len + 0.04, thick + 0.38, 0.08), color: TRIM })
    if (h < 2) continue
    const n = Math.floor(len / BATTEN_GAP)
    for (let i = 1; i <= n; i += 1) {
      const a = -len / 2 + (i * len) / (n + 1)
      out.push({ pos: [s.pos[0] + (runsX ? a : 0), s.pos[1], s.pos[2] + (runsX ? 0 : a)], size: size(0.14, thick + 0.1, h), color: wood })
    }
  }
  return out
}

const MODERN_WALLS = ['#e9edf0', '#7d8a96', '#454b52', '#d9cfbd', '#a88a64']
const SNOW_CAP = '#f4f8ff'
const SLAB = '#454b52'

/**
 * Modern massing on top of a building: a flat roof slab under snow, and an upper volume that overhangs the front,
 * wrapped in a band of glass. Visual only (it stands above head height and has no collider), so the footprint,
 * doors, walls and paths stay exactly as they were. `i` varies the height, offset, finish and glazing per house.
 */
function modernTop(def: BuildingDef, i: number): { boxes: Solid[]; panes: Pane[] } {
  const top = def.floors * FLOOR_H + 0.3
  const vh = (def.floors >= 3 ? 2.6 : 3.0) + (i % 3) * 0.4
  const vw = def.w - 1.2 - (i % 2) * 1.4
  const vd = def.d - 1.8
  const dz = (i % 2 === 0 ? 1 : -1) * 0.5
  const base = top + 0.4
  const cx = def.x + ((i * 7) % 3 - 1) * 0.6
  const cz = def.z + dz
  const wall = MODERN_WALLS[(i * 5 + 1) % MODERN_WALLS.length]
  const boxes: Solid[] = [
    { pos: [def.x, top + 0.18, def.z], size: [def.w + 0.8, 0.36, def.d + 0.8], color: SLAB },
    { pos: [def.x, top + 0.46, def.z], size: [def.w + 0.7, 0.2, def.d + 0.7], color: SNOW_CAP },
    { pos: [cx, base + vh / 2, cz], size: [vw, vh, vd], color: wall },
    { pos: [cx, base + vh + 0.15, cz], size: [vw + 0.8, 0.3, vd + 0.8], color: SLAB },
    { pos: [cx, base + vh + 0.4, cz], size: [vw + 0.7, 0.2, vd + 0.7], color: SNOW_CAP },
  ]
  const bandY = base + vh * 0.55
  const bandH = Math.min(1.5, vh - 1.0)
  const panes: Pane[] = []
  const front: Array<[Vec3, Vec3]> = [
    [[cx, bandY, cz - vd / 2 - 0.02], [vw - 1.4, bandH, GLASS_T]],
    [[cx, bandY, cz + vd / 2 + 0.02], [vw - 1.4, bandH, GLASS_T]],
    [[cx + vw / 2 + 0.02, bandY, cz], [GLASS_T, bandH, vd - 1.4]],
  ]
  for (const [pos, size] of front) panes.push({ pos, size })
  return { boxes, panes }
}

/** Rail fences along the outer alleys, in 8 m runs with gaps for movement (visual only, as before). */
function alleyFences(): KitPiece[] {
  const out: KitPiece[] = []
  for (const x of [-30, 30]) {
    for (let z = -40; z < 40; z += 16) out.push(...fenceRun([x, 0, z + 4], 8, false, 'fence', 'fencepost'))
  }
  return out
}

export type TownDetailParts = { boxes: Solid[]; roofs: Roof[]; signs: Sign[]; grime: Grime[]; doors: DoorLeaf[]; leans: Lean[]; panes: Pane[]; lamps: Vec3[]; posts: Post[]; pieces: KitPiece[]; solids: Solid[]; stairBoards: Board[] }

export function townDetail(): TownDetailParts {
  const boxes: Solid[] = []
  const roofs: Roof[] = []
  const signs: Sign[] = []
  const grimes: Grime[] = []
  const doors: DoorLeaf[] = []
  const leans: Lean[] = []
  const panes: Pane[] = []
  const lamps: Vec3[] = []
  const posts: Post[] = []
  const pieces: KitPiece[] = []
  // the decoration that also gets colliders: rails, hitching posts, furniture, porch and lamp posts, troughs
  const solids: Solid[] = []
  const solid = (list: Solid[]) => {
    boxes.push(...list)
    solids.push(...list.filter((s) => s.color !== FLOOR))
  }
  const yawFor: Record<Side, number> = { e: Math.PI / 2, w: -Math.PI / 2, s: 0, n: Math.PI }
  const shopFront = (def: BuildingDef, name: string, front: Side, i: number, rise: number) => {
    // modern houses keep the porch (and balconies, which are walkable) but get no western false front or shop sign
    solid(porch(def, front, leans, posts, pieces))
    if (SNOW) return
    const ff = falseFront(def, front, i, FACADE_PAINT[i % FACADE_PAINT.length], rise)
    boxes.push(...ff.boxes)
    pieces.push(...ff.pieces)
    const len = alongX(front) ? def.w : def.d
    signs.push({ pos: onSide(def, front, 0, 0.12, ff.signY), yaw: yawFor[front], text: name, w: Math.min(len - 1.2, 6.5) })
  }
  const modern = (def: BuildingDef, i: number) => {
    const mt = modernTop(def, i)
    boxes.push(...mt.boxes)
    panes.push(...mt.panes)
  }
  const glaze = (def: BuildingDef) => {
    const g = glazing(def)
    panes.push(...g.panes)
    boxes.push(...g.bars)
  }
  TOWN_BUILDINGS.forEach(({ def, name, front }, i) => {
    pieces.push(...frames(def))
    boxes.push(...trim(def, pieces))
    grimes.push(...grime(def))
    if (name === 'SALOON') {
      // swinging batwing doors on the street, ordinary doors elsewhere
      solid(batwings(def, front))
      doors.push(...doorLeaves({ ...def, doors: def.doors.filter((d) => d.side !== front) }))
    } else doors.push(...doorLeaves(def))
    if (name === 'BANK') pieces.push(vaultParts(def, front).piece)
    if (hasInterior(name)) {
      const room = interior(def, name, front)
      solid([plankFloor(def), ...room.boxes])
      lamps.push(...room.lamps)
    } else solid(furniture(def))
    glaze(def)
    const rise = def.w * 0.22
    if (SNOW) modern(def, i)
    // gable ridge runs along the street (z); the false front hides the street-side slope
    else roofs.push({ pos: [def.x, def.floors * FLOOR_H + 0.32, def.z], w: def.w + 0.6, d: def.d + 0.6, rise, alongX: false })
    shopFront(def, name, front, i, rise)
    if (!SNOW && i % 2 === 0) boxes.push(...chimney(def, OPPOSITE[front], rise, pieces))
  })
  DISTRICT_NAMED.forEach(({ def, name, front }, i) => shopFront(def, name, front, i + TOWN_BUILDINGS.length, Math.min(def.w, def.d) * 0.22))
  DISTRICT_BUILDINGS.forEach((def, i) => {
    pieces.push(...frames(def))
    boxes.push(...trim(def, pieces))
    grimes.push(...grime(def))
    doors.push(...doorLeaves(def))
    solid(furniture(def))
    glaze(def)
    if (SNOW) {
      modern(def, i + TOWN_BUILDINGS.length)
      return
    }
    // ridge runs along the longer side
    const ridgeX = def.w > def.d
    const rise = Math.min(def.w, def.d) * 0.22
    roofs.push({ pos: [def.x, def.floors * FLOOR_H + 0.32, def.z], w: (ridgeX ? def.d : def.w) + 0.6, d: (ridgeX ? def.w : def.d) + 0.6, rise, alongX: ridgeX })
    if (i % 3 !== 1) boxes.push(...chimney(def, ridgeX ? 'n' : 'e', rise, pieces))
  })
  // landmark buildings get the usual frames, trim, glass and floor; then their own decoration
  for (const def of LANDMARKS.buildings) {
    pieces.push(...frames(def))
    boxes.push(...trim(def, pieces), plankFloor(def))
    grimes.push(...grime(def))
    doors.push(...doorLeaves(def))
    glaze(def)
  }
  if (SNOW) boxes.push(...winterWalls(TOWN_SOLIDS))
  const street = streetProps()
  boxes.push(...street.boxes)
  lamps.push(...street.lamps)
  pieces.push(...street.pieces, ...LANDMARKS.pieces, ...barnPieces(), ...fencePieces(TOWN_SOLIDS), ...alleyFences(), ...WINDMILL_PIECES)
  pieces.push(...BOXCAR_Z.map((z): KitPiece => ({ kind: 'boxcar', pos: [BOXCAR_X, 0, z], yaw: Math.PI / 2, sx: 1, sy: 1 })))
  // every lamp, street or indoor, is the Blender lantern
  pieces.push(...lamps.map((p): KitPiece => ({ kind: 'lantern', pos: p, yaw: 0, sx: 1, sy: 1 })))
  solid(LANDMARKS.boxes)
  const standing = (pos: Vec3, size: Vec3): Solid => ({ pos: [pos[0], pos[1] + size[1] / 2, pos[2]], size, color: HIDDEN })
  solids.push(...posts.map((p) => standing(p.pos, [0.18, p.h, 0.18])))
  const flights = TOWN_SOLIDS.flatMap((s) => (s.flight ? [dressFlight(s.flight)] : []))
  const stairBoards = flights.flatMap((f) => f.boards)
  solids.push(...flights.flatMap((f) => f.colliders))
  for (const p of street.pieces) solids.push(standing(p.pos, p.kind === 'trough' ? [0.6, 0.7, 2] : [0.2, 3.4, 0.2]))
  roofs.push(...LANDMARKS.roofs)
  leans.push(...LANDMARKS.leans)
  signs.push(...LANDMARKS.signs)
  return { boxes, roofs, signs, grime: grimes, doors, leans, panes, lamps, posts, pieces, solids, stairBoards }
}
