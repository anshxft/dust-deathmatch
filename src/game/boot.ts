import { BOT_NAMES } from '../bots/Bots'
import { initChain } from '../chain/chainStore'
import { CRATE_SPOTS } from './crateSpots'
import { lobbyFrom, MODES } from './lobbyConfig'
import { startMatch } from './matchStore'
import { isTouchDevice } from '../input/touch'

/**
 * Creates the match once per page load. Kept out of App.tsx on purpose: a hot reload of App re-runs its
 * top-level code, which used to restart the match mid-game and freeze every bot.
 */
// phones default to fewer bots so the match stays smooth
export const LOBBY = lobbyFrom(window.location.search, isTouchDevice() ? 5 : 9)
export const BOT_COUNT = LOBBY.bots

startMatch(
  [{ id: 'player', name: 'You' }, ...Array.from({ length: BOT_COUNT }, (_, i) => ({ id: `bot-${i}`, name: BOT_NAMES[i % BOT_NAMES.length] }))],
  MODES[LOBBY.mode].sec,
  MODES[LOBBY.mode].kills,
)
void initChain(CRATE_SPOTS.length, BOT_COUNT + 1)
