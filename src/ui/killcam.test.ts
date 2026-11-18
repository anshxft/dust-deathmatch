import { describe, expect, it } from 'vitest'
import { killcamFor, newLog, recordDamage } from './killcam'

describe('killcam', () => {
  it('sums damage both ways against the killer only', () => {
    const log = newLog()
    recordDamage(log, 'player', 'bot-1', 30)
    recordDamage(log, 'bot-1', 'player', 40)
    recordDamage(log, 'bot-1', 'player', 60.4)
    recordDamage(log, 'bot-2', 'player', 10)
    recordDamage(log, 'bot-2', 'bot-1', 99)
    const k = killcamFor(log, 'bot-1', 12.3, true)
    expect(k).toEqual({ killerId: 'bot-1', weapon: 'Rifle', distance: 12.3, headshot: true, dealt: 30, taken: 100 })
  })

  it('is zero for an unknown killer', () => {
    expect(killcamFor(newLog(), 'bot-9', null, false)).toMatchObject({ dealt: 0, taken: 0 })
  })
})
