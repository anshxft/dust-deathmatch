import type { Quality } from './atmosphereConfig'

/**
 * How much of the town each quality draws: map chunks farther than `drawDistance` (m) are not drawn at all, and the
 * base haze (`fog`, FogExp2 density) is thick enough there (~85% fogged) that you don't see where drawing stops.
 * The mesa and the bots are always drawn.
 */
export const BUDGET: Record<Quality, { drawDistance: number; fog: number }> = {
  high: { drawDistance: 200, fog: 0.0075 },
  medium: { drawDistance: 130, fog: 0.0105 },
  low: { drawDistance: 100, fog: 0.0135 },
}

/** The budget in force now (App sets it whenever the quality level changes). */
export const renderBudget = { ...BUDGET.high }

export function setRenderBudget(quality: Quality): void {
  Object.assign(renderBudget, BUDGET[quality])
}
