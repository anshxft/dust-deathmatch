import { listenerPose } from '../audio/spatial'
import { livingActors } from '../bots/actors'
import { setHud } from './hudStore'
import { killcamFor, newLog, recordDamage } from './killcam'

let log = newLog()

/** Called for every landed hit; on the player's death publishes the killcam and starts a fresh life log. */
export function onDamage(attacker: string, victim: string, damage: number, isHead: boolean, isKill: boolean): void {
  recordDamage(log, attacker, victim, damage)
  if (!isKill || victim !== 'player') return
  const killer = livingActors().find((a) => a.id === attacker)
  const from = killer?.feet()
  const distance = from ? Math.hypot(from.x - listenerPose.x, from.z - listenerPose.z) : null
  setHud({ killcam: { ...killcamFor(log, attacker, distance, isHead), killerHp: killer?.hp ? Math.round(killer.hp()) : null } })
  log = newLog()
}
