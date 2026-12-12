/** The relay sits on the chain server's own address: http becomes ws, https becomes wss. */
export const relayUrl = (api: string) => `${api.replace(/^http/, 'ws')}/play`

/** A link that opens the game on the right map with the room's code already filled in. */
export function inviteLink(page: string, room: string, map: string): string {
  const url = new URL(page)
  url.search = new URLSearchParams({ mode: 'friends', map, room }).toString()
  url.hash = ''
  return url.toString()
}
