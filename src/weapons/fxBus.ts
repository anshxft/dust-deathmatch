import type * as THREE from 'three'

/** Lets bots draw bullet tracers with the player's tracer pool (owned by Weapon) without importing it. */
type TracerFn = (from: THREE.Vector3, to: THREE.Vector3) => void
let tracer: TracerFn | null = null

export function registerTracer(fn: TracerFn): () => void {
  tracer = fn
  return () => {
    if (tracer === fn) tracer = null
  }
}

export function spawnWorldTracer(from: THREE.Vector3, to: THREE.Vector3): void {
  tracer?.(from, to)
}
