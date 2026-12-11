/** Damage between the player and others during the current life, for the death screen. */
export type Killcam = { killerId: string; weapon: string; distance: number | null; dealt: number; taken: number; headshot: boolean; killerHp?: number | null }

const PLAYER_ID = 'player'
/** ponytail: bots only carry the rifle today; read the bot's gun here once A2 adds more weapons. */
const BOT_WEAPON = 'Rifle'

export type DamageLog = Map<string, { dealt: number; taken: number }>

export function newLog(): DamageLog {
  return new Map()
}

/** Records a landed hit that involves the player; ignores bot-vs-bot. */
export function recordDamage(log: DamageLog, attacker: string, victim: string, damage: number): void {
  const other = attacker === PLAYER_ID ? victim : victim === PLAYER_ID ? attacker : null
  if (!other || other === PLAYER_ID) return
  const e = log.get(other) ?? { dealt: 0, taken: 0 }
  log.set(other, attacker === PLAYER_ID ? { ...e, dealt: e.dealt + damage } : { ...e, taken: e.taken + damage })
}

export function killcamFor(log: DamageLog, killerId: string, distance: number | null, headshot: boolean): Killcam {
  const e = log.get(killerId) ?? { dealt: 0, taken: 0 }
  return { killerId, weapon: BOT_WEAPON, distance, headshot, dealt: Math.round(e.dealt), taken: Math.round(e.taken) }
}
