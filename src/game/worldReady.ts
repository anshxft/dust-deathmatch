import { useSyncExternalStore } from 'react'

/** Set once the 3D world has mounted, its shaders are compiled and a few frames have rendered. */
let ready = false
const listeners = new Set<() => void>()

export function markWorldReady(): void {
  if (ready) return
  ready = true
  listeners.forEach((l) => l())
}

export function isWorldReady(): boolean {
  return ready
}

export function useWorldReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => ready,
  )
}
