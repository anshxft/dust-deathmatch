/**
 * World → radar pixels, rotated so the player's look direction points up.
 * (fx, fz) is the flat unit look vector. Returns null when outside `range` unless `clampEdge`.
 */
export function toRadar(dx: number, dz: number, fx: number, fz: number, range: number, radiusPx: number, clampEdge = false): [number, number] | null {
  // three.js: looking along -Z, right is +X → right = (-fz, fx)
  let side = dx * -fz + dz * fx
  let ahead = dx * fx + dz * fz
  const d = Math.hypot(side, ahead)
  if (d > range) {
    if (!clampEdge) return null
    side = (side / d) * range
    ahead = (ahead / d) * range
  }
  const k = radiusPx / range
  return [side * k, -ahead * k]
}
