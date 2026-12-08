import { HIDDEN, type Flight, type Solid, type Vec3 } from './building'

/** A board of the dressing: centre, size (x across the flight, z along it) and how far it pitches about x (rad). */
export type Board = { pos: Vec3; size: Vec3; pitch: number; dark: boolean }

const RAIL_H = 0.92

/**
 * What makes a stack of blocks read as a staircase: a tread board with a nosing on every step, a stringer down each
 * side hiding the saw-tooth, and on open sides newel posts, balusters and a sloping handrail (which also collides).
 */
export function dressFlight(f: Flight): { boards: Board[]; colliders: Solid[] } {
  const n = Math.round(f.rise / 0.2)
  const h = f.rise / n
  const run = 0.3
  const pitch = -f.dirZ * Math.atan2(h, run)
  const slope = Math.hypot(f.rise, n * run)
  const midZ = f.z + (f.dirZ * n * run) / 2
  /** height of the line through the nosings, at step centre i */
  const top = (i: number) => f.base + (i + 1) * h
  const at = (i: number) => f.z + f.dirZ * (i + 0.5) * run
  const boards: Board[] = []
  const colliders: Solid[] = []
  const board = (pos: Vec3, size: Vec3, dark = false, tilt = 0) => boards.push({ pos, size, dark, pitch: tilt })
  for (let i = 0; i < n; i += 1) board([f.x, top(i) + 0.012, at(i) - f.dirZ * 0.025], [f.width, 0.045, run + 0.05])
  for (const side of [-1, 1] as const) {
    const x = f.x + side * (f.width / 2 + 0.012)
    board([x, f.base + f.rise / 2 + h / 2 - 0.1, midZ], [0.05, 0.3, slope], true, pitch)
  }
  for (const side of f.rails) {
    // just outside the treads, so the handrail takes nothing off the walking width
    const x = f.x + side * (f.width / 2 + 0.04)
    board([x, f.base + f.rise / 2 + h / 2 + RAIL_H, midZ], [0.09, 0.07, slope], true, pitch)
    for (let i = 0; i < n; i += 1) {
      const newel = i === 0 || i === n - 1
      const tall = newel ? RAIL_H + 0.18 : RAIL_H
      board([x, top(i) + tall / 2, at(i)], newel ? [0.11, tall, 0.11] : [0.045, tall, 0.045], newel)
      colliders.push({ pos: [x, top(i) + RAIL_H / 2, at(i)], size: [0.08, RAIL_H, run], color: HIDDEN })
    }
  }
  return { boards, colliders }
}
