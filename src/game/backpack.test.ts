import { describe, expect, it } from 'vitest'
import { addItem, CARRY_CAP, START_KIT, takeItem } from './backpack'

describe('backpack', () => {
  it('starts with 2 medkits and 2 inhalers', () => {
    expect(START_KIT).toEqual({ medkit: 2, bandage: 0, inhaler: 2 })
  })
  it('stacks up to the cap and refuses more', () => {
    let b = START_KIT
    for (let i = 0; i < 10; i += 1) b = addItem(b, 'bandage') ?? b
    expect(b.bandage).toBe(CARRY_CAP)
  })
  it('spends one at a time and never goes negative', () => {
    expect(takeItem(START_KIT, 'medkit')?.medkit).toBe(1)
    expect(takeItem(START_KIT, 'bandage')).toBeNull()
  })
})
