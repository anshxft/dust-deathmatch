/** Bomb Squad: one bomb is live at a time; hold the use key on it before the fuse runs out. Pure, so it can be tested. */

export const BOMB_GOAL = 5
export const MAX_BLASTS = 3
export const FUSE_SEC = 75
export const DEFUSE_SEC = 5
export const GAP_SEC = 4
export const DEFUSE_REACH = 2.2

export type Bomb = { spot: number; fuse: number }
export type BombState = {
  live: Bomb | null
  /** seconds until the next bomb is planted */
  gap: number
  progress: number
  defused: number
  blasts: number
  lastSpot: number
  result: 'won' | 'lost' | null
}
export type BombEvent = 'planted' | 'defused' | 'blast'

export const initBombs = (): BombState => ({ live: null, gap: GAP_SEC, progress: 0, defused: 0, blasts: 0, lastSpot: -1, result: null })

export function tickBombs(
  s: BombState,
  dt: number,
  holding: boolean,
  spots: number,
  rand: () => number,
  allowed: (spot: number) => boolean = () => true,
): { state: BombState; event?: BombEvent } {
  if (s.result) return { state: s }
  if (!s.live) {
    const gap = s.gap - dt
    if (gap > 0) return { state: { ...s, gap } }
    // never the same place twice in a row
    const open = Array.from({ length: spots }, (_, i) => i).filter((i) => i !== s.lastSpot && allowed(i))
    const spot = open.length ? open[Math.floor(rand() * open.length)] : (s.lastSpot + 1) % spots
    return { state: { ...s, gap: 0, progress: 0, lastSpot: spot, live: { spot, fuse: FUSE_SEC } }, event: 'planted' }
  }
  const progress = holding ? s.progress + dt : 0
  if (progress >= DEFUSE_SEC) {
    const defused = s.defused + 1
    return { state: { ...s, live: null, progress: 0, gap: GAP_SEC, defused, result: defused >= BOMB_GOAL ? 'won' : null }, event: 'defused' }
  }
  const fuse = s.live.fuse - dt
  if (fuse <= 0) {
    const blasts = s.blasts + 1
    return { state: { ...s, live: null, progress: 0, gap: GAP_SEC, blasts, result: blasts >= MAX_BLASTS ? 'lost' : null }, event: 'blast' }
  }
  return { state: { ...s, progress, live: { ...s.live, fuse } } }
}
