/**
 * Pooled billboard particles for every world effect: bullet impacts by surface, grenade explosions, molotov
 * fire, muzzle smoke and brass casings. Pure state (typed arrays) so it is testable; `ParticleLayer.tsx` draws the two
 * pools (additive glow, alpha-blended smoke/debris) as two instanced draw calls.
 */

export type Vec3 = [number, number, number]
export type Impact = 'dust' | 'wood' | 'stone' | 'metal' | 'flesh'

/** One pool: fixed capacity, ring-buffer reuse of the oldest slot when full. */
export class Pool {
  readonly cap: number
  readonly pos: Float32Array
  readonly vel: Float32Array
  /** start rgb, end rgb */
  readonly col: Float32Array
  /** size start, size end, alpha peak, rotation */
  readonly shape: Float32Array
  /** age, life, gravity, drag */
  readonly time: Float32Array
  /** bounce off the ground (casings, debris) */
  readonly bounce: Uint8Array
  next = 0
  alive = 0

  constructor(cap: number) {
    this.cap = cap
    this.pos = new Float32Array(cap * 3)
    this.vel = new Float32Array(cap * 3)
    this.col = new Float32Array(cap * 6)
    this.shape = new Float32Array(cap * 4)
    this.time = new Float32Array(cap * 4)
    this.bounce = new Uint8Array(cap)
  }

  spawn(p: Spawn): void {
    const i = this.next
    this.next = (this.next + 1) % this.cap
    this.pos.set(p.pos, i * 3)
    this.vel.set(p.vel, i * 3)
    this.col.set([...p.from, ...(p.to ?? p.from)], i * 6)
    this.shape.set([p.size, p.grow ?? p.size, p.alpha ?? 1, p.rot ?? Math.random() * Math.PI * 2], i * 4)
    this.time.set([0, p.life, p.gravity ?? 0, p.drag ?? 0], i * 4)
    this.bounce[i] = p.bounce ? 1 : 0
  }

  /** Advance every live particle; returns how many are still alive. */
  step(dt: number): number {
    let alive = 0
    for (let i = 0; i < this.cap; i += 1) {
      const t = i * 4
      if (this.time[t] >= this.time[t + 1]) continue
      this.time[t] += dt
      const k = Math.max(0, 1 - this.time[t + 3] * dt)
      const v = i * 3
      this.vel[v] *= k
      this.vel[v + 1] = this.vel[v + 1] * k - this.time[t + 2] * dt
      this.vel[v + 2] *= k
      this.pos[v] += this.vel[v] * dt
      this.pos[v + 1] += this.vel[v + 1] * dt
      this.pos[v + 2] += this.vel[v + 2] * dt
      if (this.bounce[i] && this.pos[v + 1] < 0.02) {
        this.pos[v + 1] = 0.02
        this.vel[v + 1] = Math.abs(this.vel[v + 1]) * 0.35
        this.vel[v] *= 0.6
        this.vel[v + 2] *= 0.6
      }
      if (this.time[t] < this.time[t + 1]) alive += 1
    }
    this.alive = alive
    return alive
  }
}

export type Spawn = {
  pos: Vec3
  vel: Vec3
  from: Vec3
  to?: Vec3
  size: number
  grow?: number
  alpha?: number
  rot?: number
  life: number
  gravity?: number
  drag?: number
  bounce?: boolean
}

/** Glow (fire, sparks, flashes) is drawn additive; smoke, dust and debris alpha-blended. */
export const glow = new Pool(400)
export const soft = new Pool(700)

const r = (a: number, b: number) => a + Math.random() * (b - a)
const jitter = (n: Vec3, spread: number, speed: [number, number]): Vec3 => {
  const s = r(speed[0], speed[1])
  return [(n[0] + r(-spread, spread)) * s, (n[1] + r(-spread, spread)) * s, (n[2] + r(-spread, spread)) * s]
}

const SAND: Vec3 = [0.72, 0.6, 0.45]
const DUST_END: Vec3 = [0.8, 0.72, 0.6]
const WOOD: Vec3 = [0.42, 0.3, 0.19]
const STONE: Vec3 = [0.66, 0.6, 0.55]
const SPARK: Vec3 = [3, 2.1, 1]
const SPARK_END: Vec3 = [1.6, 0.5, 0.1]

/** Which impact a surface gives (see map/materials surfaceFor); bare ground and unknown solids kick up dust. */
export function impactFor(surface: string | undefined): Impact {
  if (surface === 'metal' || surface === 'iron') return 'metal'
  if (surface === 'planks' || surface === 'floor') return 'wood'
  if (surface === 'rock' || surface === 'plaster') return 'stone'
  return 'dust'
}

/** Bullet hit on a surface: a puff of that surface's dust plus what it throws (splinters, chips, sparks, blood). */
export function impact(kind: Impact, at: Vec3, normal: Vec3 = [0, 1, 0]): void {
  if (kind === 'flesh') {
    for (let i = 0; i < 3; i += 1) soft.spawn({ pos: at, vel: jitter(normal, 0.8, [0.3, 0.8]), from: [0.45, 0.04, 0.03], size: 0.12, grow: 0.45, alpha: 0.75, life: 0.4, drag: 3 })
    return
  }
  const base = kind === 'wood' ? WOOD : kind === 'stone' ? STONE : SAND
  // the puff: rises out of the surface and spreads
  for (let i = 0; i < (kind === 'dust' ? 5 : 3); i += 1) {
    soft.spawn({ pos: at, vel: jitter(normal, 0.5, [0.6, 1.6]), from: base, to: DUST_END, size: 0.15, grow: kind === 'dust' ? 0.9 : 0.6, alpha: 0.65, life: r(0.6, 1.1), gravity: -0.15, drag: 2.5 })
  }
  // what flies off: splinters / chips / grit, falling and bouncing
  const bits = kind === 'metal' ? 0 : kind === 'dust' ? 6 : 5
  for (let i = 0; i < bits; i += 1) {
    soft.spawn({ pos: at, vel: jitter(normal, 0.7, [2, 4.5]), from: kind === 'dust' ? [0.5, 0.4, 0.3] : base, size: kind === 'wood' ? 0.035 : 0.025, alpha: 1, life: r(0.5, 0.9), gravity: 9.8, bounce: true })
  }
  if (kind === 'metal' || kind === 'stone') {
    for (let i = 0; i < (kind === 'metal' ? 8 : 2); i += 1) {
      glow.spawn({ pos: at, vel: jitter(normal, 0.9, [3, 7]), from: SPARK, to: SPARK_END, size: 0.03, grow: 0.01, life: r(0.15, 0.35), gravity: 9.8 })
    }
  }
}

/** HE grenade: white-hot flash, rolling fireball, a dark smoke column that lingers, debris and a ground dust ring. */
export function explosion(at: Vec3): void {
  glow.spawn({ pos: [at[0], at[1] + 0.5, at[2]], vel: [0, 0, 0], from: [4.5, 3, 1.6], to: [2, 0.7, 0.15], size: 1.5, grow: 5, life: 0.15 })
  for (let i = 0; i < 26; i += 1) {
    glow.spawn({ pos: [at[0], at[1] + 0.4, at[2]], vel: jitter([0, 0.6, 0], 1, [2, 6]), from: [5, 2, 0.45], to: [1.4, 0.22, 0.03], size: 0.9, grow: 2.6, life: r(0.35, 0.7), gravity: -1.5, drag: 4 })
  }
  for (let i = 0; i < 22; i += 1) {
    soft.spawn({ pos: [at[0] + r(-1, 1), at[1] + r(0.3, 1.5), at[2] + r(-1, 1)], vel: jitter([0, 1, 0], 0.6, [0.8, 2.5]), from: [0.06, 0.05, 0.045], to: [0.24, 0.22, 0.2], size: 1.2, grow: 4.5, alpha: 0.85, life: r(2.5, 4.5), gravity: -0.4, drag: 1.2 })
  }
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2
    soft.spawn({ pos: [at[0], at[1] + 0.2, at[2]], vel: [Math.cos(a) * r(4, 7), 0.4, Math.sin(a) * r(4, 7)], from: SAND, to: DUST_END, size: 0.6, grow: 2.6, alpha: 0.6, life: r(1.2, 2), drag: 2.2 })
  }
  for (let i = 0; i < 24; i += 1) {
    soft.spawn({ pos: [at[0], at[1] + 0.3, at[2]], vel: jitter([0, 1, 0], 1.1, [4, 10]), from: [0.18, 0.14, 0.1], size: 0.05, life: r(1, 1.8), gravity: 9.8, bounce: true })
  }
  for (let i = 0; i < 20; i += 1) {
    glow.spawn({ pos: [at[0], at[1] + 0.4, at[2]], vel: jitter([0, 0.8, 0], 1, [6, 14]), from: SPARK, to: SPARK_END, size: 0.05, grow: 0.02, life: r(0.4, 0.9), gravity: 9.8 })
  }
}

/** One tick of molotov fire over a burning circle (call a few times a second while it burns). */
export function fireTick(at: Vec3, radius: number): void {
  for (let i = 0; i < 4; i += 1) {
    const a = Math.random() * Math.PI * 2
    const d = Math.sqrt(Math.random()) * radius * 0.9
    const p: Vec3 = [at[0] + Math.cos(a) * d, at[1] + 0.05, at[2] + Math.sin(a) * d]
    glow.spawn({ pos: p, vel: [r(-0.2, 0.2), r(1.2, 2.4), r(-0.2, 0.2)], from: [3.2, 1.5, 0.4], to: [1.1, 0.15, 0.02], size: r(0.35, 0.6), grow: 0.1, life: r(0.45, 0.8), drag: 1 })
  }
  if (Math.random() < 0.5) {
    soft.spawn({ pos: [at[0] + r(-radius, radius) * 0.5, at[1] + 1.2, at[2] + r(-radius, radius) * 0.5], vel: [r(-0.2, 0.2), r(0.8, 1.4), r(-0.2, 0.2)], from: [0.1, 0.09, 0.08], to: [0.35, 0.33, 0.3], size: 0.7, grow: 2.6, alpha: 0.5, life: r(2, 3), drag: 0.6 })
  }
}

/** A short wisp of smoke at the muzzle after a shot. */
export function muzzleSmoke(at: Vec3, dir: Vec3): void {
  soft.spawn({ pos: at, vel: [dir[0] * 0.6, dir[1] * 0.6 + 0.25, dir[2] * 0.6], from: [0.75, 0.72, 0.68], to: [0.85, 0.82, 0.78], size: 0.04, grow: 0.25, alpha: 0.14, life: 0.6, gravity: -0.3, drag: 2 })
}

/** A spent brass case flicked out to the right of the gun; it falls, bounces and lies there briefly. */
export function casing(at: Vec3, right: Vec3): void {
  soft.spawn({ pos: at, vel: [right[0] * r(1.5, 2.5), r(1.5, 2.5), right[2] * r(1.5, 2.5)], from: [0.95, 0.72, 0.3], size: 0.022, alpha: 1, life: 1.6, gravity: 9.8, bounce: true })
}

/** Clears both pools (match restart). */
export function clearParticles(): void {
  for (const p of [glow, soft]) {
    p.time.fill(0)
    p.next = 0
    p.alive = 0
  }
}
