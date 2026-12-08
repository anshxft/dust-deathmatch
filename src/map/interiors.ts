import { VAULT_ROOM } from './vault'
import { besideWall, DOOR_W, FLOOR_H, HIDDEN, overlaps, stairZone, WALL_T, type BuildingDef, type Side, type Solid, type Vec3 } from './building'

/**
 * Furnished interiors for the named shops (visual only, no colliders, like the rest of the decor).
 * Each piece is placed in the shop's own frame - u along the front wall, v inward from it - and dropped if it
 * would sit on the staircase or in front of a doorway, so rooms never block a way in or up.
 */

const DARK = '#7a6248'
const WOOD = '#8a6a44'
const BARREL = '#6b4a2e'
const DESK_H = 0.8
/** Dark painted steel / black lacquer (planks texture, so it never reads as corrugated sheet). */
const IRON = '#3a3632'
const HAY = '#c9a85a'
const CLOTH = '#d8d0c0'
const BRASS = '#b48a3c'
const BOTTLES = ['#3e5a3a', '#6b4a2e', '#8fa3a0', '#5a3a2e']

export type Interior = { boxes: Solid[]; lamps: Vec3[] }

type Frame = {
  /** inner length along the front wall and inner depth back from it */
  len: number
  depth: number
  put: (u: number, v: number, y: number, su: number, sv: number, h: number, color: string) => void
  lamp: (u: number, v: number, y: number) => void
}

function frameFor(def: BuildingDef, front: Side, out: Solid[], lamps: Vec3[]): Frame {
  const alongX = front === 'n' || front === 's'
  const len = (alongX ? def.w : def.d) - WALL_T * 2
  const depth = (alongX ? def.d : def.w) - WALL_T * 2
  const keepOut: Array<{ pos: Vec3; size: Vec3 }> = []
  const stair = stairZone(def)
  if (stair) keepOut.push(stair)
  // a clear lane 1.8 m deep inside every doorway
  for (const d of def.doors) {
    const ax = d.side === 'n' || d.side === 's'
    keepOut.push({ pos: besideWall(def, d.side, d.at, -(WALL_T + 0.9), 1.2), size: ax ? [DOOR_W + 0.6, 2.4, 1.8] : [1.8, 2.4, DOOR_W + 0.6] })
  }
  return {
    len,
    depth,
    put: (u, v, y, su, sv, h, color) => {
      const s: Solid = { pos: besideWall(def, front, u, -(WALL_T + v), y), size: alongX ? [su, h, sv] : [sv, h, su], color }
      if (keepOut.some((k) => overlaps(k, s))) return
      out.push(s)
    },
    lamp: (u, v, y) => lamps.push(besideWall(def, front, u, -(WALL_T + v), y)),
  }
}

function table(f: Frame, u: number, v: number) {
  f.put(u, v, 0.76, 1.2, 0.8, 0.07, WOOD)
  for (const du of [-0.5, 0.5]) for (const dv of [-0.3, 0.3]) f.put(u + du, v + dv, 0.37, 0.07, 0.07, 0.74, DARK)
  for (const du of [-0.85, 0.85]) {
    f.put(u + du, v, 0.45, 0.42, 0.42, 0.06, DARK)
    f.put(u + du * 1.22, v, 0.72, 0.05, 0.42, 0.5, DARK)
  }
}

function shelfWithGoods(f: Frame, u: number, v: number, w: number, sideways: boolean, goods: string[]) {
  const [su, sv] = sideways ? [0.4, w] : [w, 0.4]
  f.put(u, v, 1.0, su, sv, 2.0, DARK)
  for (const y of [0.75, 1.25, 1.75]) {
    for (let i = 0; i < 5; i += 1) {
      const t = (i - 2) * (w / 5.5)
      f.put(sideways ? u : u + t, sideways ? v + t : v, y, 0.14, 0.14, 0.26, goods[(i + Math.round(y * 4)) % goods.length])
    }
  }
}

function saloon(f: Frame) {
  const { len, depth } = f
  // long bar along the back, a shelf of bottles behind it, and a brass foot rail
  // (kept left of centre: the back door's clear lane is on the right)
  f.put(-len * 0.16, depth - 2.1, 0.55, len * 0.42, 0.6, 1.1, DARK)
  f.put(-len * 0.16, depth - 2.1, 1.12, len * 0.42 + 0.1, 0.7, 0.05, WOOD)
  f.put(-len * 0.16, depth - 2.55, 0.18, len * 0.42, 0.05, 0.05, BRASS)
  shelfWithGoods(f, -len * 0.18, depth - 0.3, len * 0.36, false, BOTTLES)
  // upright piano by the far wall
  f.put(len / 2 - 1.2, depth - 0.5, 0.65, 1.5, 0.6, 1.3, IRON)
  f.put(len / 2 - 1.2, depth - 0.85, 0.78, 1.3, 0.18, 0.04, CLOTH)
  table(f, -len * 0.25, 2.8)
  table(f, len * 0.22, 3.2)
  f.lamp(-len * 0.2, depth / 2, FLOOR_H - 0.55)
  f.lamp(len * 0.2, depth / 2, FLOOR_H - 0.55)
}

function store(f: Frame) {
  const { len, depth } = f
  shelfWithGoods(f, -len / 2 + 0.3, depth / 2, depth * 0.7, true, ['#9c7a50', '#c9b48c', '#6b4a2e', '#8c9a86'])
  shelfWithGoods(f, len / 2 - 0.3, depth / 2, depth * 0.7, true, ['#b89058', '#7c8a9c', '#a8735a', '#c9b48c'])
  f.put(0, depth - 1.6, 0.5, len * 0.45, 0.7, 1.0, DARK)
  for (const [u, v] of [[-1.2, 1.4], [-0.6, 1.5], [1.3, 1.2]] as const) f.put(u, v, 0.35, 0.6, 0.45, 0.7, CLOTH) // flour sacks
  f.lamp(0, depth / 2, FLOOR_H - 0.55)
}

function bank(f: Frame) {
  const { len, depth } = f
  // the walk-in vault stands in the back corner (vault.ts); a lamp inside it
  f.lamp(len / 2 - VAULT_ROOM.u / 2, depth - VAULT_ROOM.v / 2, 2.25)
  // manager's desk with the ledger, scales and a stack of coin
  const [u, v] = [-len / 2 + 0.85, depth - 1.2] // clear of the back door
  f.put(u, v, 0.4, 1.6, 0.8, DESK_H, WOOD)
  f.put(u - 0.35, v, 0.83, 0.45, 0.34, 0.06, CLOTH)
  f.put(u + 0.2, v, 0.9, 0.08, 0.08, 0.2, BRASS)
  f.put(u + 0.5, v + 0.1, 0.86, 0.16, 0.16, 0.12, BRASS)
  f.lamp(0, depth * 0.3, FLOOR_H - 0.55)
}

function stable(f: Frame) {
  const { len, depth } = f
  // stalls along the back with low dividers, hay bales and a water trough
  for (let u = -len / 2 + 3; u < len / 2 - 1; u += 3) f.put(u, depth - 1.6, 0.65, 0.12, 3, 1.3, DARK)
  for (const [u, v, y] of [[-len / 2 + 1.2, 1.2, 0.3], [-len / 2 + 1.2, 1.2, 0.9], [-len / 2 + 2.4, 1.2, 0.3]] as const) f.put(u, v, y, 1.1, 0.6, 0.6, HAY)
  f.put(len / 2 - 1.5, 1.4, 0.35, 2, 0.6, 0.7, WOOD)
  f.lamp(0, depth / 2, FLOOR_H - 0.55)
}

function sheriff(f: Frame) {
  const { len, depth } = f
  // desk and chair by the door, a barred cell in the back corner with a cot
  f.put(-len / 4, 2.2, 0.4, 1.6, 0.8, 0.8, WOOD)
  f.put(-len / 4, 3, 0.45, 0.45, 0.45, 0.06, DARK)
  const cellU = len / 2 - 1.6
  const cellV = depth - 1.6
  for (let u = cellU - 1.5; u <= len / 2; u += 0.22) f.put(u, cellV - 1.5, 1.2, 0.05, 0.05, 2.4, IRON)
  for (let v = cellV - 1.5; v <= depth; v += 0.22) f.put(cellU - 1.5, v, 1.2, 0.05, 0.05, 2.4, IRON)
  f.put(cellU, depth - 0.5, 0.3, 1.8, 0.7, 0.4, CLOTH)
  f.put(-len / 2 + 0.25, depth / 2, 1.5, 0.15, 1.6, 0.8, DARK) // gun rack
  f.lamp(0, depth / 2, FLOOR_H - 0.55)
}

function hotel(f: Frame) {
  const { len, depth } = f
  // reception desk and a lobby bench downstairs, guest beds and wash stands on both upper floors
  f.put(len * 0.15, depth * 0.55, 0.55, 2.4, 0.7, 1.1, DARK)
  f.put(len * 0.15, depth - 0.25, 1.6, 1.6, 0.1, 1, WOOD) // key board
  f.put(-len * 0.3, 1.2, 0.25, 2, 0.5, 0.45, DARK) // lobby bench
  for (const y of [FLOOR_H, FLOOR_H * 2]) {
    for (const u of [-len * 0.3, len * 0.3]) {
      f.put(u, depth - 1.2, y + 0.25, 1.1, 2, 0.3, DARK)
      f.put(u, depth - 1.2, y + 0.45, 1, 1.9, 0.12, CLOTH)
      f.put(u + 1, depth - 0.4, y + 0.45, 0.5, 0.4, 0.9, WOOD) // wash stand
    }
    f.lamp(0, depth / 2, y + FLOOR_H - 0.55)
  }
  f.lamp(0, depth / 2, FLOOR_H - 0.55)
}

function barber(f: Frame) {
  const { len, depth } = f
  f.put(0, depth - 1.6, 0.35, 0.7, 0.7, 0.7, '#7a2e24') // red barber chair
  f.put(0, depth - 1.25, 0.95, 0.7, 0.1, 0.8, '#7a2e24')
  f.put(0, depth - 0.2, 1.5, 1.2, 0.05, 1, '#c7d0d0') // mirror
  f.put(len / 2 - 0.6, depth - 0.6, 0.45, 0.8, 0.5, 0.9, WOOD) // wash stand
  f.lamp(0, depth / 2, FLOOR_H - 0.55)
}

function telegraph(f: Frame) {
  const { len, depth } = f
  f.put(0, depth - 1.3, 0.4, 2, 0.8, 0.8, WOOD)
  f.put(0.4, depth - 1.3, 0.85, 0.3, 0.2, 0.1, BRASS) // telegraph key
  shelfWithGoods(f, -len / 2 + 0.3, depth / 2, depth * 0.6, true, [CLOTH, '#c9b48c'])
  f.put(len / 2 - 0.4, 1.8, 0.25, 0.4, 1.8, 0.45, DARK) // bench
  f.lamp(0, depth / 2, FLOOR_H - 0.55)
}

const ROOMS: Record<string, (f: Frame) => void> = {
  SALOON: saloon,
  'GENERAL STORE': store,
  BANK: bank,
  STABLE: stable,
  SHERIFF: sheriff,
  'GRAND HOTEL': hotel,
  BARBER: barber,
  TELEGRAPH: telegraph,
}

/** True when this shop gets a dedicated interior (the generic table and shelf are then skipped). */
export const hasInterior = (name: string) => name in ROOMS

/** Furniture and lamps for one named shop. */
export function interior(def: BuildingDef, name: string, front: Side): Interior {
  const boxes: Solid[] = []
  const lamps: Vec3[] = []
  const room = ROOMS[name]
  if (room) room(frameFor(def, front, boxes, lamps))
  return { boxes, lamps }
}

/** Saloon batwing doors: two short leaves swung open inside the front doorway. */
export function batwings(def: BuildingDef, front: Side): Solid[] {
  const out: Solid[] = []
  const alongX = front === 'n' || front === 's'
  for (const d of def.doors.filter((o) => o.side === front)) {
    for (const e of [-1, 1]) {
      const pos = besideWall(def, front, d.at + (e * (DOOR_W - 0.06)) / 2, -(WALL_T + 0.33), 1.1)
      out.push({ pos, size: alongX ? [0.05, 1.05, 0.62] : [0.62, 1.05, 0.05], color: WOOD })
    }
  }
  return out
}

/**
 * What you bump into in the bank: a gold shipment waiting for the vault - crates stacked along one side wall, barrels
 * along the other (drawn by their Blender models) - and the manager's desk. The middle of the room stays open.
 */
export function bankSolids(def: BuildingDef, front: Side): Solid[] {
  const alongX = front === 'n' || front === 's'
  const len = (alongX ? def.w : def.d) - WALL_T * 2
  const at = (u: number, v: number, y: number, size: Vec3, color: string): Solid => ({ pos: besideWall(def, front, u, -(WALL_T + v), y), size, color })
  const crate = (v: number, y: number) => at(-len / 2 + 0.65, v, y, [1.2, 1.2, 1.2], WOOD)
  const barrel = (v: number) => at(len / 2 - 0.5, v, 0.45, [0.8, 0.9, 0.8], BARREL)
  const desk = interior(def, 'BANK', front).boxes.filter((b) => b.size[1] === DESK_H)
  return [crate(2.4, 0.6), crate(2.4, 1.8), crate(3.65, 0.6), barrel(2.2), barrel(3.1), ...desk.map((b) => ({ ...b, color: HIDDEN }))]
}
