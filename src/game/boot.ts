import { useSyncExternalStore } from 'react'
import { BOT_NAMES } from '../bots/Bots'
import { initChain, setChainPlayers } from '../chain/chainStore'
import { CRATE_SPOTS } from './crateSpots'
import { levelFrom, lobbyFrom, MODES, searchWith, type BotLevel, type LobbyConfig } from './lobbyConfig'
import { hasStarted, startMatch } from './matchStore'
import { isTouchDevice } from '../input/touch'
import { leaveRoom } from '../net/netStore'

/**
 * Creates the match once per page load. Kept out of App.tsx on purpose: a hot reload of App re-runs its
 * top-level code, which used to restart the match mid-game and freeze every bot.
 *
 * The lobby's choices (mode, bot skill, bot count) apply in place through setLobby: the world stays loaded and only
 * the match and the bots change. They are mirrored in the URL so a refresh keeps them.
 */
export type Lobby = LobbyConfig & { level: BotLevel }

// phones default to fewer bots so the match stays smooth
let lobby: Lobby = { ...lobbyFrom(window.location.search, isTouchDevice() ? 5 : 9), level: levelFrom(window.location.search) }
const listeners = new Set<() => void>()

function createMatch(l: Lobby) {
  startMatch(
    // friends rooms have no bots: the others are added as they join
    [{ id: 'player', name: 'You' }, ...Array.from({ length: l.mode === 'friends' ? 0 : l.bots }, (_, i) => ({ id: `bot-${i}`, name: BOT_NAMES[i % BOT_NAMES.length] }))],
    MODES[l.mode].sec,
    MODES[l.mode].kills,
  )
  setChainPlayers(l.bots + 1)
}

createMatch(lobby)
void initChain(CRATE_SPOTS.length, lobby.bots + 1)

export function getLobby(): Lobby {
  return lobby
}

/** Change a match option from the lobby. Ignored once the match has started (it would wipe the score). */
export function setLobby(patch: Partial<Lobby>): void {
  if (hasStarted()) return
  const next = { ...lobby, ...patch }
  if (next.mode === lobby.mode && next.bots === lobby.bots && next.level === lobby.level) return
  if (next.mode !== 'friends') leaveRoom()
  lobby = next
  createMatch(lobby)
  // replaceState, not location.search: changing the URL that way reloads the page and the whole world
  history.replaceState(history.state, '', searchWith(window.location.search, lobby) + window.location.hash)
  listeners.forEach((l) => l())
}

export function useLobby(): Lobby {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => lobby,
  )
}
