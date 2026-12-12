import { describe, expect, it } from 'vitest'
import { revealRows } from './crateReveal'

describe('revealRows', () => {
  it('shows the active step with a running timer', () => {
    const rows = revealRows({ status: 'opening', verified: false, stepAt: [0, 100] }, 1600)
    expect(rows.map((r) => r.state)).toEqual(['done', 'active', 'todo', 'todo'])
    expect(rows[0].ms).toBe(100)
    expect(rows[1].ms).toBe(1500)
  })

  it('links txs once known and finishes verified', () => {
    const rows = revealRows({ status: 'open', verified: true, openTx: '0xa', revealTx: '0xb', stepAt: [0, 10, 2000, 9000] }, 9500)
    expect(rows.map((r) => r.state)).toEqual(['done', 'done', 'done', 'done'])
    expect(rows[1].tx).toBe('0xa')
    expect(rows[2].ms).toBe(7000)
    expect(rows[3].tx).toBe('0xb')
  })

  it('says a sealed crate is only for the player', () => {
    const rows = revealRows({ status: 'open', sealed: true, verified: true, openTx: '0xa', stepAt: [0, 10, 2000, 4000] }, 4500)
    expect(rows[3].label).toBe('Loot revealed, only you can see it')
    expect(rows[1].tx).toBe('0xa')
  })

  it('marks offline crates as not verified', () => {
    const rows = revealRows({ status: 'open', verified: false, stepAt: [0, undefined as unknown as number, undefined as unknown as number, 1200] }, 2000)
    expect(rows.map((r) => r.state)).toEqual(['done', 'skipped', 'skipped', 'done'])
    expect(rows[3].label).toMatch(/not verified/)
    expect(rows[0].ms).toBe(1200)
  })
})
