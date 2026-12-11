import { describe, expect, it } from 'vitest'
import { levelFrom, lobbyFrom, searchWith } from './lobbyConfig'

describe('lobbyFrom', () => {
  it('defaults to 10-minute deathmatch with 9 bots', () => expect(lobbyFrom('')).toEqual({ mode: 'classic', bots: 9 }))
  it('reads mode and bot count', () => expect(lobbyFrom('?mode=quick&count=13')).toEqual({ mode: 'quick', bots: 13 }))
  it('ignores junk', () => expect(lobbyFrom('?mode=x&count=99')).toEqual({ mode: 'classic', bots: 9 }))
})
describe('lobbyFrom on phones', () => {
  it('can default to fewer bots', () => expect(lobbyFrom('', 5).bots).toBe(5))
})
describe('levelFrom', () => {
  it('reads easy and pro, else normal', () => {
    expect(levelFrom('?bots=pro')).toBe('pro')
    expect(levelFrom('?bots=x')).toBe('normal')
  })
})
describe('searchWith', () => {
  it('writes the choices and keeps other keys', () =>
    expect(searchWith('?quality=low&mode=quick', { mode: 'marathon', bots: 13, level: 'easy' })).toBe('?quality=low&mode=marathon&bots=easy&count=13'))
})
