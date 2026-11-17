export type HitResult = 'hit' | 'kill' | 'ignored'
type DamageFn = (damage: number, isHead: boolean) => HitResult

const registry = new Map<string, DamageFn>()

export function registerTarget(id: string, onDamage: DamageFn): () => void {
  registry.set(id, onDamage)
  return () => {
    if (registry.get(id) === onDamage) registry.delete(id)
  }
}

export function damageTarget(id: string, damage: number, isHead: boolean): HitResult {
  return registry.get(id)?.(damage, isHead) ?? 'ignored'
}
