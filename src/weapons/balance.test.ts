import { describe, expect, it } from 'vitest'
import { MAX_HP } from '../game/health'
import { damageFor, type GunSpec } from './gun'
import { knifeDamage } from './knife'
import { HEAVY_PISTOL, PISTOL, SHOTGUN, SMG, SNIPER } from './loadout'
import { RIFLE } from './rifle'

const shots = (g: GunSpec, head: boolean, m = 10) => Math.ceil(MAX_HP / damageFor(g, m, head))

describe('damage balance (shots to kill at 10 m)', () => {
  it('everyone has 150 health', () => {
    expect(MAX_HP).toBe(150)
  })
  it('rifle: 9 body shots, 3 headshots', () => {
    expect(shots(RIFLE, false)).toBe(9)
    expect(shots(RIFLE, true)).toBe(3)
  })
  it('pistol is much weaker: 15 body shots, 5 headshots', () => {
    expect(shots(PISTOL, false)).toBe(15)
    expect(shots(PISTOL, true)).toBe(5)
  })
  it('headshots always matter: at least 2.5x a body shot for every gun', () => {
    for (const g of [RIFLE, PISTOL, SMG, HEAVY_PISTOL, SNIPER]) {
      expect(damageFor(g, 10, true) / damageFor(g, 10, false)).toBeGreaterThanOrEqual(2.5)
    }
  })
  it('sniper: 2 body shots, 1 headshot', () => {
    expect(shots(SNIPER, false)).toBe(2)
    expect(shots(SNIPER, true)).toBe(1)
  })
  it('pistol and SMG are weaker per shot than the rifle', () => {
    expect(shots(PISTOL, false)).toBeGreaterThan(shots(RIFLE, false))
    expect(shots(SMG, false)).toBeGreaterThan(shots(RIFLE, false))
  })
  it('heavy pistol: 3 headshots', () => {
    expect(shots(HEAVY_PISTOL, true)).toBe(3)
  })
  it('a full shotgun blast up close nearly kills, never instantly from range', () => {
    const blast = (m: number) => damageFor(SHOTGUN, m, false) * (SHOTGUN.pellets ?? 1)
    expect(blast(3)).toBeGreaterThanOrEqual(MAX_HP * 0.6)
    expect(blast(20)).toBeLessThan(MAX_HP * 0.4)
  })
  it('a knife backstab kills', () => {
    expect(knifeDamage('stab', true)).toBeGreaterThanOrEqual(MAX_HP)
  })
})
