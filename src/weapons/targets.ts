import { matchKill } from '../game/matchStore'
import { onDamage as killcamDamage } from '../ui/killcamStore'

export type HitResult = 'hit' | 'kill' | 'ignored'
type DamageFn = (damage: number, isHead: boolean, attacker: string) => HitResult

const registry = new Map<string, DamageFn>()

export function registerTarget(id: string, onDamage: DamageFn): () => void {
  registry.set(id, onDamage)
  return () => {
    if (registry.get(id) === onDamage) registry.delete(id)
  }
}

export function damageTarget(id: string, damage: number, isHead: boolean, attacker: string): HitResult {
  const res = registry.get(id)?.(damage, isHead, attacker) ?? 'ignored'
  if (res !== 'ignored') killcamDamage(attacker, id, damage, isHead, res === 'kill')
  if (res === 'kill') matchKill(attacker, id, isHead)
  return res
}
