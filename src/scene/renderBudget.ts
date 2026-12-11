import type { Quality } from './atmosphereConfig'
import { SNOW } from '../map/theme'

/**
 * How much of the town each quality draws: map chunks farther than `drawDistance` (m) are not drawn at all, and the
 * base haze (`fog`, FogExp2 density) is thick enough there (~85% fogged) that you don't see where drawing stops.
 * The bots are always drawn.
 */
export const BUDGET: Record<Quality, { drawDistance: number; fog: number }> = {
  high: { drawDistance: 200, fog: SNOW ? 0.0058 : 0.0075 },
  medium: { drawDistance: 100, fog: SNOW ? 0.011 : 0.013 },
  low: { drawDistance: 100, fog: 0.0135 },
}

/** The budget in force now (App sets it whenever the quality level changes). */
export const renderBudget = { ...BUDGET.high }

export function setRenderBudget(quality: Quality): void {
  Object.assign(renderBudget, BUDGET[quality])
}
