import { describe, expect, it } from 'vitest'
import { lobbyFrom } from './lobbyConfig'

describe('lobbyFrom', () => {
  it('defaults to 10-minute deathmatch with 9 bots', () => expect(lobbyFrom('')).toEqual({ mode: 'classic', bots: 9 }))
  it('reads mode and bot count', () => expect(lobbyFrom('?mode=quick&count=13')).toEqual({ mode: 'quick', bots: 13 }))
  it('ignores junk', () => expect(lobbyFrom('?mode=x&count=99')).toEqual({ mode: 'classic', bots: 9 }))
})
