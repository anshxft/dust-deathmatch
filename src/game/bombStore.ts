import { useSyncExternalStore } from 'react'
import { initBombs, type BombState } from './bombSquad'

/** The running Bomb Squad game, shared by the 3D bombs, the HUD, the radar, the bots and the touch button. */
export type BombView = BombState & { near: boolean; message: { text: string; at: number } | null }

let state: BombView = { ...initBombs(), near: false, message: null }
const listeners = new Set<() => void>()

export const getBombs = () => state
/** What the HUD and the 3D bomb actually show; the game ticks every frame, they redraw only when this changes. */
const shown = (b: BombView) => [b.live?.spot, b.live && Math.ceil(b.live.fuse), Math.round(b.progress * 10), b.near, b.defused, b.blasts, b.message?.at].join()

export function setBombs(next: BombView): void {
  const changed = shown(next) !== shown(state)
  state = next
  if (changed) listeners.forEach((l) => l())
}
export const resetBombs = () => setBombs({ ...initBombs(), near: false, message: null })

export function useBombs<T>(select: (s: BombView) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state),
  )
}
