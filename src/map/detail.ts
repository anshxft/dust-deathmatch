import { SNOW } from './theme'
import { depotDressing, insideDepot } from './compound'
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
    else if (!SNOW) out.push(piece('window', onSide(def, w.side, w.at, face, y + WIN_SILL), w.side), piece('sash', onSide(def, w.side, w.at, face, y + WIN_SILL), w.side))
  }
  for (const d of def.doors) out.push(piece('door', onSide(def, d.side, d.at, face, 0), d.side))
  return out
}

const STONE = SNOW ? '#454b52' : '#8e7a64'

/** Corner posts, stone plinth, floor band, eave fascia and window shutters: breaks up the flat box walls. */
function trim(def: BuildingDef, pieces: KitPiece[]): Solid[] {
  const top = def.floors * FLOOR_H
  const out: Solid[] = []
  if (SNOW) return out // the snow map's trim is the facade kit (facadeTrim)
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

/** A piece of the apartment facade kit (public/models/kit/facade.glb), snow map only. */
export type FacadePiece = { node: 'F_Window' | 'F_Crown' | 'F_Cornice' | 'F_Base'; pos: Vec3; yaw: number; sx: number; sy: number; sz: number }
/** Length of one band piece in the kit (m), and the window piece's size. */
const BAND_M = 3
const KIT_WIN_W = 2.12
const KIT_WIN_H = 2

/**
 * Stone base, floor cornices, roof crown and window frames on a building's outer faces. Visual only: walls, openings
 * and colliders stay exactly as they were.
 */
export function facadeTrim(def: BuildingDef): FacadePiece[] {
  const out: FacadePiece[] = []
  const face = WALL_T / 2
  const top = def.floors * FLOOR_H
  for (const side of ['n', 's', 'e', 'w'] as Side[]) {
    const len = alongX(side) ? def.w : def.d
    // the stretch [a, b] along this side, filled with whole pieces scaled to fit
    const band = (node: FacadePiece['node'], a: number, b: number, y: number, sy = 1, sz = 1) => {
      const n = Math.max(1, Math.round((b - a) / BAND_M))
      const w = (b - a) / n
      for (let i = 0; i < n; i += 1) out.push({ node, pos: onSide(def, side, a + (i + 0.5) * w, face, y), yaw: FACING[side], sx: w / BAND_M, sy, sz })
    }
    for (const [a, b] of doorlessSpans(def, side, len + 0.3)) band('F_Base', a, b, 0, 0.7, 0.75)
    for (let f = 1; f < def.floors; f += 1) band('F_Cornice', -len / 2 - 0.1, len / 2 + 0.1, f * FLOOR_H - 0.1, 1, 2)
    band('F_Crown', -len / 2 - 0.3, len / 2 + 0.3, top - 0.2)
  }
  for (const w of def.windows ?? []) {
    if (w.tall) continue
    const y = w.floor * FLOOR_H + WIN_SILL - 0.15
    out.push({ node: 'F_Window', pos: onSide(def, w.side, w.at, face, y), yaw: FACING[w.side], sx: (WIN_W + 0.3) / KIT_WIN_W, sy: (WIN_TOP - WIN_SILL + 0.3) / KIT_WIN_H, sz: 1 })
  }
  return out
}

const SNOW_CAP = '#f4f8ff'

/** Snow lying on the flat roof, inside the crown. */
function snowRoof(def: BuildingDef): Solid {
  return { pos: [def.x, def.floors * FLOOR_H + 0.4, def.z], size: [def.w + 0.5, 0.2, def.d + 0.5], color: SNOW_CAP }
}

/** Rail fences along the outer alleys, in 8 m runs with gaps for movement (visual only, as before). */
function alleyFences(): KitPiece[] {
  const out: KitPiece[] = []
  for (const x of [-30, 30]) {
    for (let z = -40; z < 40; z += 16) out.push(...fenceRun([x, 0, z + 4], 8, false, 'fence', 'fencepost'))
  }
  return out.filter((p) => !insideDepot({ pos: p.pos, size: [0, 0, 0] }))
}

export type TownDetailParts = { boxes: Solid[]; roofs: Roof[]; signs: Sign[]; grime: Grime[]; doors: DoorLeaf[]; leans: Lean[]; panes: Pane[]; lamps: Vec3[]; posts: Post[]; pieces: KitPiece[]; solids: Solid[]; stairBoards: Board[]; facade: FacadePiece[] }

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
    if (SNOW) boxes.push(snowRoof(def))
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
      boxes.push(snowRoof(def))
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
  const facade = SNOW ? [...TOWN_BUILDINGS.map((b) => b.def), ...DISTRICT_BUILDINGS, ...LANDMARKS.buildings].flatMap(facadeTrim) : []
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
  const depot = depotDressing()
  boxes.push(...depot.boxes)
  signs.push(...depot.signs)
  return { boxes, roofs, signs, grime: grimes, doors, leans, panes, lamps, posts, pieces, solids, stairBoards, facade }
}
