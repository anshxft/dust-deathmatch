import type { Health } from './api'

/** Waits between health checks. A free host sleeps when idle and can take about a minute to wake. */
export const RETRY_DELAYS_MS = [2000, 4000, 6000, 8000, 10000, 15000]

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** The chain server's health, asked again while it wakes; null when it stays silent or nobody is waiting any more. */
export async function waitForServer(
  health: () => Promise<Health>,
  onRetry: () => void,
  wanted: () => boolean,
  sleep: (ms: number) => Promise<void> = pause,
): Promise<Health | null> {
  for (let i = 0; wanted(); i += 1) {
    try {
      const h = await health()
      if (h.ok) return h
    } catch {
      // asleep or unreachable: try again below
    }
    if (i >= RETRY_DELAYS_MS.length) break
    onRetry()
    await sleep(RETRY_DELAYS_MS[i])
  }
  return null
}
