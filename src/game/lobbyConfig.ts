/** Match options chosen in the lobby. They live in the URL so a reload applies them (the world is built at start-up). */
export type ModeId = 'quick' | 'classic' | 'marathon'

export const MODES: Record<ModeId, { label: string; sec: number; kills: number; blurb: string }> = {
  quick: { label: 'Quick Draw', sec: 300, kills: 15, blurb: '5 min · first to 15' },
  classic: { label: 'Deathmatch', sec: 600, kills: 30, blurb: '10 min · first to 30' },
  marathon: { label: 'High Noon', sec: 900, kills: 50, blurb: '15 min · first to 50' },
}
export const BOT_COUNTS = [5, 9, 13] as const

export type LobbyConfig = { mode: ModeId; bots: number }

export function lobbyFrom(search: string, defaultBots = 9): LobbyConfig {
  const p = new URLSearchParams(search)
  const m = p.get('mode')
  const mode: ModeId = m === 'quick' || m === 'marathon' ? m : 'classic'
  const n = Number(p.get('count'))
  const bots = (BOT_COUNTS as readonly number[]).includes(n) ? n : defaultBots
  return { mode, bots }
}
