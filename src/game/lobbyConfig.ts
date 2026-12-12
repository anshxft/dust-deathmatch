/** Match options chosen in the lobby. They apply at once (game/boot.ts) and are mirrored in the URL so a refresh keeps them. */
export type ModeId = 'quick' | 'classic' | 'marathon' | 'bomb' | 'friends'
/** A kill limit this high means the mode is won some other way. */
export const NO_KILL_LIMIT = 999

export const MODES: Record<ModeId, { label: string; sec: number; kills: number; blurb: string }> = {
  quick: { label: 'Quick Draw', sec: 300, kills: 15, blurb: '5 min · first to 15' },
  classic: { label: 'Deathmatch', sec: 600, kills: 30, blurb: '10 min · first to 30' },
  marathon: { label: 'High Noon', sec: 900, kills: 50, blurb: '15 min · first to 50' },
  bomb: { label: 'Bomb Squad', sec: 420, kills: NO_KILL_LIMIT, blurb: 'Defuse 5 bombs, 3 blasts lose' },
  friends: { label: 'With Friends', sec: 600, kills: 15, blurb: 'Room code, no bots' },
}
export const BOT_COUNTS = [5, 9, 13] as const

export type LobbyConfig = { mode: ModeId; bots: number }

export function lobbyFrom(search: string, defaultBots = 9): LobbyConfig {
  const p = new URLSearchParams(search)
  const m = p.get('mode')
  const mode: ModeId = m === 'quick' || m === 'marathon' || m === 'bomb' || m === 'friends' ? m : 'classic'
  const n = Number(p.get('count'))
  const bots = (BOT_COUNTS as readonly number[]).includes(n) ? n : defaultBots
  return { mode, bots }
}

export const BOT_LEVELS = ['easy', 'normal', 'pro'] as const
export type BotLevel = (typeof BOT_LEVELS)[number]

/** Bot skill from the URL's `bots` key (normal unless easy or pro). */
export function levelFrom(search: string): BotLevel {
  const v = new URLSearchParams(search).get('bots')
  return v === 'easy' || v === 'pro' ? v : 'normal'
}

/** The query string with the lobby's choices written in (other keys kept), for history.replaceState. */
export function searchWith(search: string, lobby: LobbyConfig & { level: BotLevel }): string {
  const p = new URLSearchParams(search)
  p.set('mode', lobby.mode)
  p.set('bots', lobby.level)
  p.set('count', String(lobby.bots))
  return `?${p.toString()}`
}
