export type Vec3 = [number, number, number]
/** A flight of stairs, carried on its first step so it can be dressed (treads, stringers, handrail). */
export type Flight = { x: number; z: number; dirZ: 1 | -1; rise: number; width: number; base: number; rails: ReadonlyArray<-1 | 1> }
export type Solid = { pos: Vec3; size: Vec3; color: string; flight?: Flight }
export type Side = 'n' | 's' | 'e' | 'w'

export type BuildingDef = {
  x: number
  z: number
  /** size along x */
  w: number
  /** size along z */
  d: number
  floors: 1 | 2 | 3
  doors: Array<{ side: Side; at: number }>
  /** `tall` makes a door-height opening on that floor (e.g. onto a balcony) instead of a window. */
  windows?: Array<{ side: Side; at: number; floor: 0 | 1 | 2; tall?: boolean }>
  color: string
}

export const FLOOR_H = 3.2
export const WALL_T = 0.3
export const DOOR_W = 1.4
export const DOOR_H = 2.3
export const WIN_W = 1.2
export const WIN_SILL = 1.0
export const WIN_TOP = 2.0
const STEP_RISE = 0.2
const STEP_RUN = 0.3
const STAIR_W = 1.2

export function overlaps(a: { pos: Vec3; size: Vec3 }, b: { pos: Vec3; size: Vec3 }): boolean {
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(a.pos[i] - b.pos[i]) * 2 >= a.size[i] + b.size[i] - 1e-6) return false
  }
  return true
}

/** Floor left clear between the north wall and the first step, so you can walk on from the front (player is 0.7 m wide). */
export const STAIR_FOOT = 1

/** Solid-block stairs climbing `rise` metres from height `base`, starting at (x, z) and running along dirZ. */
export function stairs(x: number, z: number, dirZ: 1 | -1, rise: number, width: number, color: string, base = 0, rails: Flight['rails'] = [-1, 1]): Solid[] {
  const count = Math.round(rise / STEP_RISE)
  return Array.from({ length: count }, (_, i) => {
    const h = (i + 1) * (rise / count)
    const step: Solid = { pos: [x, base + h / 2, z + dirZ * (i + 0.5) * STEP_RUN], size: [width, h, STEP_RUN], color }
    return i === 0 ? { ...step, flight: { x, z, dirZ, rise, width, base, rails } } : step
  })
}

export type Opening = { at: number; width: number; y0: number; y1: number }

/** One wall band along a side, split around openings. */
export function wallBand(
  length: number,
  bandY0: number,
  bandY1: number,
  openings: Opening[],
  make: (center: number, len: number, y0: number, y1: number) => Solid,
): Solid[] {
  const out: Solid[] = []
  const sorted = [...openings].sort((a, b) => a.at - b.at)
  let cursor = -length / 2
  for (const o of sorted) {
    const start = o.at - o.width / 2
    const end = o.at + o.width / 2
    if (start > cursor) out.push(make((cursor + start) / 2, start - cursor, bandY0, bandY1))
    if (o.y0 > bandY0) out.push(make(o.at, o.width, bandY0, o.y0))
    if (o.y1 < bandY1) out.push(make(o.at, o.width, o.y1, bandY1))
    cursor = end
  }
  if (cursor < length / 2) out.push(make((cursor + length / 2) / 2, length / 2 - cursor, bandY0, bandY1))
  return out
}

function sideWalls(def: BuildingDef, side: Side): Solid[] {
  const alongX = side === 'n' || side === 's'
  const length = alongX ? def.w : def.d
  const fixed =
    side === 'n' ? def.z - def.d / 2 : side === 's' ? def.z + def.d / 2 : side === 'w' ? def.x - def.w / 2 : def.x + def.w / 2
  const center = alongX ? def.x : def.z
  const out: Solid[] = []
  for (let f = 0; f < def.floors; f += 1) {
    const y0 = f * FLOOR_H
    const openings: Opening[] = []
    if (f === 0) {
      def.doors.filter((d) => d.side === side).forEach((d) => openings.push({ at: d.at, width: DOOR_W, y0, y1: y0 + DOOR_H }))
    }
    ;(def.windows ?? [])
      .filter((w) => w.side === side && w.floor === f)
      .forEach((w) => openings.push(w.tall ? { at: w.at, width: DOOR_W, y0, y1: y0 + DOOR_H } : { at: w.at, width: WIN_W, y0: y0 + WIN_SILL, y1: y0 + WIN_TOP }))
    out.push(
      ...wallBand(length, y0, y0 + FLOOR_H, openings, (c, len, a, b) => ({
        pos: alongX ? [center + c, (a + b) / 2, fixed] : [fixed, (a + b) / 2, center + c],
        size: alongX ? [len, b - a, WALL_T] : [WALL_T, b - a, len],
        color: def.color,
      })),
    )
  }
  return out
}

export function buildBuilding(def: BuildingDef): Solid[] {
  const solids: Solid[] = (['n', 's', 'e', 'w'] as Side[]).flatMap((s) => sideWalls(def, s))
  const top = def.floors * FLOOR_H
  const innerW = def.w - WALL_T
  const innerD = def.d - WALL_T
  solids.push({ pos: [def.x, top + 0.15, def.z], size: [def.w + 0.6, 0.3, def.d + 0.6], color: '#6f5a44' })

  if (def.floors === 2) {
    // stairs along the inner west wall, climbing toward +z from near the north wall
    const stairX = def.x - innerW / 2 + STAIR_W / 2
    const stairZ0 = def.z - innerD / 2 + STAIR_FOOT
    solids.push(...stairs(stairX, stairZ0, 1, FLOOR_H, STAIR_W, '#8c7a62', 0, [1]))
    const holeZ1 = stairZ0 + (FLOOR_H / STEP_RISE) * STEP_RUN
    const slabY = FLOOR_H - 0.1
    solids.push({ pos: [def.x + STAIR_W / 2, slabY, def.z], size: [innerW - STAIR_W, 0.2, innerD], color: '#7d6a52' })
    const restD = def.z + innerD / 2 - holeZ1
    if (restD > 0.05) solids.push({ pos: [stairX, slabY, holeZ1 + restD / 2], size: [STAIR_W, 0.2, restD], color: '#7d6a52' })
  }
  if (def.floors === 3) solids.push(...switchback(def))
  return solids
}

/**
 * Three storeys: a switchback in two lanes along the inner west wall. The first flight climbs +z in the wall lane,
 * the second turns back up -z in the lane beside it; each floor slab is open only over the flight that rises
 * through it, so the landings at both turns are solid floor.
 */
function switchback(def: BuildingDef): Solid[] {
  const innerW = def.w - WALL_T
  const innerD = def.d - WALL_T
  const z0 = def.z - innerD / 2 + STAIR_FOOT
  const z1 = z0 + (FLOOR_H / STEP_RISE) * STEP_RUN
  const zBack = def.z + innerD / 2
  const zFront = def.z - innerD / 2
  const laneX = [0, 1].map((i) => def.x - innerW / 2 + STAIR_W * (i + 0.5))
  const out: Solid[] = [
    ...stairs(laneX[0], z0, 1, FLOOR_H, STAIR_W, '#8c7a62', 0, [1]),
    ...stairs(laneX[1], z1, -1, FLOOR_H, STAIR_W, '#8c7a62', FLOOR_H, [1]),
  ]
  const restW = innerW - STAIR_W * 2
  for (let f = 1; f < 3; f += 1) {
    const y = f * FLOOR_H - 0.1
    const slab = (x: number, w: number, za: number, zb: number) => out.push({ pos: [x, y, (za + zb) / 2], size: [w, 0.2, zb - za], color: '#7d6a52' })
    slab(def.x - innerW / 2 + STAIR_W * 2 + restW / 2, restW, zFront, zBack)
    laneX.forEach((x, lane) => {
      if (lane !== f - 1) return slab(x, STAIR_W, zFront, zBack)
      slab(x, STAIR_W, zFront, z0) // the stairwell over this floor's flight
      slab(x, STAIR_W, z1, zBack)
    })
  }
  // a rail on the top floor along the open stairwell, so nobody walks off into it
  out.push({ pos: [laneX[1] + STAIR_W / 2 + 0.05, 2 * FLOOR_H + 0.5, (z0 + z1) / 2], size: [0.1, 1, z1 - z0], color: '#7a6248' })
  return out
}

/** Depth of a shop's frontage (boardwalk below, balcony above) out from its front wall. */
export const FRONTAGE_D = 2.2
/** Boardwalk deck height: low enough to step onto (autostep 0.4 m) and for bots to walk over. */
export const BOARDWALK_H = 0.25
const BOARDWALK = '#8c7a62'

/** Centre of a box hugging `side` of the building: `along` metres along it, `out` metres out from the wall face. */
export function besideWall(def: BuildingDef, side: Side, along: number, out: number, y: number): Vec3 {
  if (side === 'e') return [def.x + def.w / 2 + out, y, def.z + along]
  if (side === 'w') return [def.x - def.w / 2 - out, y, def.z + along]
  if (side === 's') return [def.x + along, y, def.z + def.d / 2 + out]
  return [def.x + along, y, def.z - def.d / 2 - out]
}

/**
 * Walkable frontage of a shop on its street side: a raised plank boardwalk along the whole front and, on
 * two-storey buildings, a railed balcony over it reached through the upstairs door. These are colliders.
 */
export function frontage(def: BuildingDef, front: Side): Solid[] {
  const alongX = front === 'n' || front === 's'
  const len = alongX ? def.w : def.d
  const sized = (along: number, out: number, h: number): Vec3 => (alongX ? [along, h, out] : [out, h, along])
  const out: Solid[] = [{ pos: besideWall(def, front, 0, FRONTAGE_D / 2, BOARDWALK_H / 2), size: sized(len + 0.6, FRONTAGE_D, BOARDWALK_H), color: BOARDWALK }]
  // a railed balcony on every upper floor; the rails collide but are drawn by the balustrade kit (detail.ts)
  for (let f = 1; f < def.floors; f += 1) {
    const deckY = f * FLOOR_H - 0.1
    out.push({ pos: besideWall(def, front, 0, FRONTAGE_D / 2, deckY), size: sized(len, FRONTAGE_D, 0.2), color: BOARDWALK })
    const railY = f * FLOOR_H + 0.5
    out.push({ pos: besideWall(def, front, 0, FRONTAGE_D - 0.05, railY), size: sized(len, 0.1, 1), color: HIDDEN })
    for (const end of [-1, 1]) out.push({ pos: besideWall(def, front, (end * (len - 0.1)) / 2, FRONTAGE_D / 2, railY), size: sized(0.1, FRONTAGE_D, 1), color: HIDDEN })
  }
  return out
}

/** Colour of colliders that the town batches don't draw (something else shows them). */
export const HIDDEN = 'none'

/** Footprint of a two-storey building's inner staircase (full height), or null. Furniture keeps out of it. */
export function stairZone(def: BuildingDef): { pos: Vec3; size: Vec3 } | null {
  if (def.floors === 1) return null
  const innerW = def.w - WALL_T
  const innerD = def.d - WALL_T
  const z0 = def.z - innerD / 2
  const z1 = z0 + STAIR_FOOT + (FLOOR_H / STEP_RISE) * STEP_RUN
  const lanes = def.floors === 3 ? 2 : 1
  return {
    pos: [def.x - innerW / 2 + (STAIR_W * lanes) / 2, (FLOOR_H * def.floors) / 2, (z0 + z1) / 2],
    size: [STAIR_W * lanes + 0.4, FLOOR_H * def.floors, z1 - z0 + 0.6],
  }
}
