import type * as THREE from 'three'
import type { Vec3 } from '../map/building'

/** Anything that can fight: the player and every bot. Positions are feet; eye is where it sees from. */
export type Actor = {
  id: string
  kind: 'player' | 'bot'
  alive: () => boolean
  feet: () => THREE.Vector3
  eye: () => THREE.Vector3
  /** horizontal look direction [x, z]; bots only (used for backstabs and flashes) */
  facing?: () => [number, number]
  /** health left; bots only (the death screen shows the killer's) */
  hp?: () => number
  /** blind for `sec` seconds (flashbang) */
  blind?: (sec: number) => void
}

const registry = new Map<string, Actor>()

export function registerActor(actor: Actor): () => void {
  registry.set(actor.id, actor)
  return () => {
    if (registry.get(actor.id) === actor) registry.delete(actor.id)
  }
}

export function livingActors(): Actor[] {
  return [...registry.values()].filter((a) => a.alive())
}

export function farthestSpawn<T extends { pos: Vec3 }>(spawns: T[], enemies: Array<[number, number, number]>): T {
  let best = spawns[0]
  let bestScore = -Infinity
  for (const s of spawns) {
    const nearest = enemies.length
      ? Math.min(...enemies.map((e) => Math.hypot(e[0] - s.pos[0], e[2] - s.pos[2])))
      : 0
    // small random jitter so ties don't always pick the same spawn
    const score = nearest + Math.random() * 0.01
    if (score > bestScore) {
      bestScore = score
      best = s
    }
  }
  return best
}

export type Shot = { pos: [number, number, number]; shooter: string; at: number }
const shots: Shot[] = []
const SHOT_MEMORY_SEC = 2

/** Record a gunshot so nearby bots can hear it. `at` is in seconds. */
export function emitShot(pos: [number, number, number], shooter: string, at: number): void {
  shots.push({ pos, shooter, at })
  while (shots.length && at - shots[0].at > SHOT_MEMORY_SEC) shots.shift()
  if (shots.length > 64) shots.shift()
}

/** Shots recorded after `at` seconds (oldest first), for sound and radar. */
export function shotsSince(at: number): readonly Shot[] {
  return shots.filter((s) => s.at > at)
}

/** Most recent shot by someone else within `range` metres in the last 2 s, as an [x, z] point. */
export function recentShotNear(listener: [number, number, number], self: string, now: number, range: number): [number, number] | null {
  for (let i = shots.length - 1; i >= 0; i -= 1) {
    const s = shots[i]
    if (now - s.at > SHOT_MEMORY_SEC) break
    if (s.shooter === self) continue
    if (Math.hypot(s.pos[0] - listener[0], s.pos[2] - listener[2]) <= range) return [s.pos[0], s.pos[2]]
  }
  return null
}
