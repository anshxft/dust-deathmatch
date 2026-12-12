import { describe, expect, it } from 'vitest'
import { fheLog, type LogSource } from './fheLog'

const base: LogSource = { mode: 'online', crates: [], end: { status: 'idle', verified: false }, reward: { status: 'idle' } }
const texts = (s: Partial<LogSource>) => fheLog({ ...base, ...s }).map((l) => l.text)

describe('fheLog', () => {
  it('starts with the encrypted draw once the match is on-chain', () => {
    expect(texts({ matchId: '7', startTx: '0xa' })).toEqual(['Match #7: crate rolls and bounty drawn, encrypted'])
    expect(fheLog({ ...base, matchId: '7', startTx: '0xa' })[0].tx).toBe('0xa')
  })

  it('follows one crate from sealed to decrypted, newest crate first', () => {
    const crates: LogSource['crates'] = [
      { status: 'open', sealed: true, verified: true, stepAt: [50], openTx: '0xb' },
      { status: 'closed', verified: false },
      { status: 'opening', sealed: true, verified: false, stepAt: [100, 120] },
    ]
    expect(texts({ crates })).toEqual(['Crate #3: sealed, drawing with FHE.randEuint8', 'Crate #1: decrypted, only you can see it'])
    crates[2] = { ...crates[2], stepAt: [100, 120, 900] }
    expect(texts({ crates })[0]).toBe('Crate #3: decrypting for you only')
  })

  it('never claims a chain result for an offline crate', () => {
    const lines = texts({ mode: 'offline', crates: [{ status: 'open', verified: false, stepAt: [1] }] })
    expect(lines).toEqual(['Offline: chain not connected, nothing is sealed', 'Crate #1: opened offline, not verified'])
  })

  it('reports the reward and the bounty proof', () => {
    expect(texts({ reward: { status: 'done', tx: '0xc' }, end: { status: 'done', verified: true, revealTx: '0xd' } })).toEqual([
      'Match reward: minted as encrypted GULCH',
      'Bounty: revealed, KMS proof verified on-chain',
    ])
    expect(texts({ end: { status: 'done', verified: false } })).toEqual(['Bounty: picked on this device, not verified'])
  })
})
