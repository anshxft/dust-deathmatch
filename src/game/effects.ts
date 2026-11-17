/** Small hooks that let loot change the player and their guns without the modules importing each other. */

type HealFn = (amount: number, cap: number) => void

let healFn: HealFn | null = null
let refillFn: (() => void) | null = null
let buff = { mult: 1, until: 0 }

export function registerHeal(fn: HealFn): () => void {
  healFn = fn
  return () => {
    if (healFn === fn) healFn = null
  }
}

export function heal(amount: number, cap: number): void {
  healFn?.(amount, cap)
}

export function registerRefill(fn: () => void): () => void {
  refillFn = fn
  return () => {
    if (refillFn === fn) refillFn = null
  }
}

export function refillAmmo(): void {
  refillFn?.()
}

export function setDamageBuff(mult: number, seconds: number): void {
  buff = { mult, until: performance.now() + seconds * 1000 }
}

export function damageMult(): number {
  return performance.now() < buff.until ? buff.mult : 1
}

export function buffSecondsLeft(): number {
  return Math.max(0, Math.ceil((buff.until - performance.now()) / 1000))
}
