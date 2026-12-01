import type { Vec3 } from './building'
import { TOWN_BOUNDS, TOWN_SOLIDS, TOWN_SPAWNS } from './town'
import { inMesaZone } from './mesa'
import { inBarnYard } from './barn'

/**
 * Ground clutter that makes the desert floor read as real ground instead of flat sand: small stones and tufts of
 * dry grass, scattered with a fixed seed, kept off walls, the main street's ruts and spawn points.
 * Decoration only (no colliders); each kind is one instanced draw.
 */

export type Scatter = { pos: Vec3; yaw: number; scale: Vec3 }

const PEBBLES = 2400
const TUFTS = 600

function rng(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function clearAt(x: number, z: number, margin: number): boolean {
  if (Math.abs(x) < 3.5) return false // the worn middle of the main street stays bare
  if (inMesaZone(x, z, 0) || inBarnYard(x, z, 0)) return false
  for (const s of TOWN_SOLIDS) {
    if (Math.abs(x - s.pos[0]) < s.size[0] / 2 + margin && Math.abs(z - s.pos[2]) < s.size[2] / 2 + margin) return false
  }
  return TOWN_SPAWNS.every((p) => Math.hypot(x - p.pos[0], z - p.pos[2]) > 2)
}

export function groundScatter(): { pebbles: Scatter[]; tufts: Scatter[] } {
  const r = rng(91)
  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  const pick = (n: number, margin: number, make: (x: number, z: number) => Scatter) => {
    const out: Scatter[] = []
    for (let tries = 0; out.length < n && tries < n * 6; tries += 1) {
      const x = minX + 2 + r() * (maxX - minX - 4)
      const z = minZ + 2 + r() * (maxZ - minZ - 4)
      if (clearAt(x, z, margin)) out.push(make(x, z))
    }
    return out
  }
  const pebbles = pick(PEBBLES, 0.3, (x, z) => {
    const s = 0.08 + r() * r() * 0.3
    return { pos: [x, s * 0.25, z], yaw: r() * Math.PI * 2, scale: [s * (0.8 + r() * 0.6), s * 0.55, s * (0.8 + r() * 0.6)] }
  })
  const tufts = pick(TUFTS, 0.6, (x, z) => {
    const s = 0.5 + r() * 0.7
    return { pos: [x, 0, z], yaw: r() * Math.PI * 2, scale: [s, s * (0.7 + r() * 0.6), s] }
  })
  return { pebbles, tufts }
}
