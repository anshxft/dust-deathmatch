/** Where the two wagon-wheel ruts run, as u (they sit 1.3 m either side of the middle of a 16 m wide road). */
const RUTS = [0.5 - 1.3 / 16, 0.5 + 1.3 / 16]

/**
 * How strongly the packed-dirt road shows at (u across the width, v along it), both 0..1: solid down the middle, fading
 * into the open sand over a ragged edge, a shade deeper in the two wheel ruts, so no straight line is ever visible where the two meet.
 */
export function roadAlpha(u: number, v: number): number {
  const side = u < 0.5 ? 0 : 40
  const wander = noise(v * 37 + side) * 0.16 + noise(v * 131 + side) * 0.07
  const edge = Math.min(u, 1 - u) - wander // distance in from this side's wandering edge
  const ends = Math.min(1, Math.min(v, 1 - v) / 0.04)
  const rut = Math.max(...RUTS.map((r) => smooth(1 - Math.abs(u - r - (noise(v * 61) - 0.5) * 0.015) / 0.055)))
  return smooth(edge / 0.2) * smooth(ends) * (0.6 + noise(u * 9 + v * 83) * 0.12 + rut * 0.28)
}

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

const hash = (n: number) => {
  const h = Math.sin(n * 127.1) * 43758.5453
  return h - Math.floor(h)
}

function noise(x: number): number {
  const i = Math.floor(x)
  return hash(i) + (hash(i + 1) - hash(i)) * smooth(x - i)
}
