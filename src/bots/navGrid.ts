import type { Solid } from '../map/building'

export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number }
export type NavGrid = { cell: number; cols: number; rows: number; minX: number; minZ: number; blocked: Uint8Array }
export type Point2 = [number, number]

/** Anything no taller than this is stepped over (boardwalks, door sills): the player's autostep is 0.4 m. */
const BODY_Y0 = 0.3
const BODY_Y1 = 1.7

/** Ground-level occupancy grid: a cell is blocked when any solid (inflated by the agent radius) covers its centre at body height. */
export function buildNavGrid(solids: Solid[], bounds: Bounds, cell = 0.5, radius = 0.35): NavGrid {
  const cols = Math.ceil((bounds.maxX - bounds.minX) / cell)
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / cell)
  const blocked = new Uint8Array(cols * rows)
  for (const s of solids) {
    const y0 = s.pos[1] - s.size[1] / 2
    const y1 = s.pos[1] + s.size[1] / 2
    if (y1 <= BODY_Y0 || y0 >= BODY_Y1) continue
    const x0 = s.pos[0] - s.size[0] / 2 - radius
    const x1 = s.pos[0] + s.size[0] / 2 + radius
    const z0 = s.pos[2] - s.size[2] / 2 - radius
    const z1 = s.pos[2] + s.size[2] / 2 + radius
    const c0 = Math.max(0, Math.floor((x0 - bounds.minX) / cell))
    const c1 = Math.min(cols - 1, Math.ceil((x1 - bounds.minX) / cell))
    const r0 = Math.max(0, Math.floor((z0 - bounds.minZ) / cell))
    const r1 = Math.min(rows - 1, Math.ceil((z1 - bounds.minZ) / cell))
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const cx = bounds.minX + (c + 0.5) * cell
        const cz = bounds.minZ + (r + 0.5) * cell
        if (cx > x0 && cx < x1 && cz > z0 && cz < z1) blocked[r * cols + c] = 1
      }
    }
  }
  return { cell, cols, rows, minX: bounds.minX, minZ: bounds.minZ, blocked }
}

const toCell = (g: NavGrid, x: number, z: number): [number, number] => [
  Math.floor((x - g.minX) / g.cell),
  Math.floor((z - g.minZ) / g.cell),
]
const toWorld = (g: NavGrid, c: number, r: number): Point2 => [g.minX + (c + 0.5) * g.cell, g.minZ + (r + 0.5) * g.cell]
const openCell = (g: NavGrid, c: number, r: number) =>
  c >= 0 && r >= 0 && c < g.cols && r < g.rows && g.blocked[r * g.cols + c] === 0

export function isOpen(g: NavGrid, x: number, z: number): boolean {
  const [c, r] = toCell(g, x, z)
  return openCell(g, c, r)
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
]

/** Binary min-heap of (f, index) in typed arrays: no per-push allocation. */
class MinHeap {
  private f = new Float32Array(1024)
  private idx = new Int32Array(1024)
  size = 0
  clear() {
    this.size = 0
  }
  push(f: number, i: number) {
    if (this.size === this.f.length) {
      const nf = new Float32Array(this.size * 2)
      nf.set(this.f)
      const ni = new Int32Array(this.size * 2)
      ni.set(this.idx)
      this.f = nf
      this.idx = ni
    }
    let k = this.size++
    while (k > 0) {
      const p = (k - 1) >> 1
      if (this.f[p] <= f) break
      this.f[k] = this.f[p]
      this.idx[k] = this.idx[p]
      k = p
    }
    this.f[k] = f
    this.idx[k] = i
  }
  pop(): number {
    const top = this.idx[0]
    const n = --this.size
    const lf = this.f[n]
    const li = this.idx[n]
    let k = 0
    for (;;) {
      const l = 2 * k + 1
      if (l >= n) break
      const m = l + 1 < n && this.f[l + 1] < this.f[l] ? l + 1 : l
      if (this.f[m] >= lf) break
      this.f[k] = this.f[m]
      this.idx[k] = this.idx[m]
      k = m
    }
    this.f[k] = lf
    this.idx[k] = li
    return top
  }
}

/** Scratch buffers reused across searches on the same grid (JS is single-threaded). */
const scratch = new WeakMap<NavGrid, { gScore: Float32Array; came: Int32Array; closed: Uint8Array; heap: MinHeap }>()
/** >1 trades a few % of path length for far fewer expanded cells on the 200 m map. */
const H_WEIGHT = 1.2

/** 8-direction A*; diagonals only when both orthogonal neighbours are open (no corner cutting). */
/** Give up after this many expanded cells: an unreachable goal would otherwise flood the whole 160k-cell grid. */
export const MAX_EXPAND = 20000

export function findPath(g: NavGrid, from: Point2, to: Point2, maxExpand = MAX_EXPAND): Point2[] | null {
  const [sc, sr] = toCell(g, from[0], from[1])
  const [tc, tr] = toCell(g, to[0], to[1])
  if (!openCell(g, tc, tr) || sc < 0 || sr < 0 || sc >= g.cols || sr >= g.rows) return null
  const n = g.cols * g.rows
  const start = sr * g.cols + sc
  const goal = tr * g.cols + tc
  let buf = scratch.get(g)
  if (!buf) {
    buf = { gScore: new Float32Array(n), came: new Int32Array(n), closed: new Uint8Array(n), heap: new MinHeap() }
    scratch.set(g, buf)
  }
  const { gScore, came, closed } = buf
  gScore.fill(Infinity)
  came.fill(-1)
  closed.fill(0)
  const h = (i: number) => {
    const dc = Math.abs((i % g.cols) - tc)
    const dr = Math.abs(Math.floor(i / g.cols) - tr)
    return H_WEIGHT * (Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr))
  }
  const open = buf.heap
  open.clear()
  gScore[start] = 0
  open.push(h(start), start)
  while (open.size) {
    const cur = open.pop()
    if (cur === goal) {
      const out: Point2[] = []
      for (let i = cur; i !== -1; i = came[i]) out.push(toWorld(g, i % g.cols, Math.floor(i / g.cols)))
      return out.reverse()
    }
    if (closed[cur]) continue
    closed[cur] = 1
    if (--maxExpand < 0) return null
    const cc = cur % g.cols
    const cr = Math.floor(cur / g.cols)
    for (const [dc, dr, cost] of DIRS) {
      const nc = cc + dc
      const nr = cr + dr
      if (!openCell(g, nc, nr)) continue
      if (dc !== 0 && dr !== 0 && !(openCell(g, cc + dc, cr) && openCell(g, cc, cr + dr))) continue
      const ni = nr * g.cols + nc
      const tentative = gScore[cur] + cost
      if (tentative < gScore[ni]) {
        gScore[ni] = tentative
        came[ni] = cur
        open.push(tentative + h(ni), ni)
      }
    }
  }
  return null
}

/** True when every grid cell sampled along the straight line a→b (with the agent's width) is open. */
export function clearLine(g: NavGrid, a: Point2, b: Point2, halfWidth = g.cell * 0.6): boolean {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (d < 1e-6) return true
  // sample the centre line and both edges of a corridor as wide as the agent may stray from a cell centre
  const px = (-(b[1] - a[1]) / d) * halfWidth
  const pz = ((b[0] - a[0]) / d) * halfWidth
  const steps = Math.ceil(d / (g.cell * 0.5))
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const x = a[0] + (b[0] - a[0]) * t
    const z = a[1] + (b[1] - a[1]) * t
    if (!isOpen(g, x, z) || !isOpen(g, x + px, z + pz) || !isOpen(g, x - px, z - pz)) return false
  }
  return true
}

/** String-pulling: drop waypoints that can be skipped in a straight line, so agents walk smooth diagonals, not grid zig-zags. */
export function smoothPath(g: NavGrid, path: Point2[]): Point2[] {
  if (path.length < 3) return path
  const out: Point2[] = [path[0]]
  let anchor = 0
  while (anchor < path.length - 1) {
    let far = anchor + 1
    for (let j = path.length - 1; j > anchor + 1; j -= 1) {
      if (clearLine(g, path[anchor], path[j])) {
        far = j
        break
      }
    }
    out.push(path[far])
    anchor = far
  }
  return out
}

export function randomOpenPoint(g: NavGrid, rand: () => number): Point2 {
  for (let tries = 0; tries < 500; tries += 1) {
    const c = Math.floor(rand() * g.cols)
    const r = Math.floor(rand() * g.rows)
    if (openCell(g, c, r)) return toWorld(g, c, r)
  }
  return toWorld(g, Math.floor(g.cols / 2), Math.floor(g.rows / 2))
}
