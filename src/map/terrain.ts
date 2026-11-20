import { TOWN_BOUNDS } from './town'

/** Flat inside the play area; dunes rise beyond the edge and a ridge of hills rings the horizon. Visual only. */
const MARGIN = 6
const DUNE_RISE = 45
const RIDGE_START = 150
const RIDGE_RISE = 120

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function hash(x: number, z: number): number {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return h - Math.floor(h)
}

/** Smooth value noise in [0, 1]. */
function noise(x: number, z: number): number {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const fx = x - xi
  const fz = z - zi
  const u = fx * fx * (3 - 2 * fx)
  const v = fz * fz * (3 - 2 * fz)
  const a = hash(xi, zi)
  const b = hash(xi + 1, zi)
  const c = hash(xi, zi + 1)
  const d = hash(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

const fbm = (x: number, z: number) => noise(x, z) * 0.6 + noise(x * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, z * 4.3) * 0.1

/** Metres beyond the play-area square (0 inside it). */
export function outside(x: number, z: number): number {
  const b = TOWN_BOUNDS
  return Math.max(0, b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ)
}

export function terrainHeight(x: number, z: number): number {
  const d = outside(x, z) - MARGIN
  if (d <= 0) return 0
  const dunes = smooth(0, DUNE_RISE, d) * (6 + 12 * fbm(x * 0.02, z * 0.02))
  const ridge = smooth(RIDGE_START, RIDGE_START + RIDGE_RISE, d) * (25 + 35 * fbm(x * 0.008 + 7, z * 0.008 + 3))
  return dunes + ridge
}
