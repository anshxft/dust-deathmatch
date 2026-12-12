import { describe, expect, it } from 'vitest'
import type { Health } from './api'
import { RETRY_DELAYS_MS, waitForServer } from './connect'

const up = { ok: true } as Health
const noWait = async () => {}
const failing = (times: number) => {
  let calls = 0
  const health = async () => {
    calls += 1
    if (calls <= times) throw new Error('sleeping')
    return up
  }
  return { health, calls: () => calls }
}

describe('waitForServer', () => {
  it('keeps asking a sleeping server until it wakes, and says it is waking', async () => {
    const server = failing(3)
    let woke = 0
    expect(await waitForServer(server.health, () => (woke += 1), () => true, noWait)).toBe(up)
    expect(server.calls()).toBe(4)
    expect(woke).toBe(3)
  })

  it('gives up after the last delay', async () => {
    const server = failing(99)
    expect(await waitForServer(server.health, () => {}, () => true, noWait)).toBeNull()
    expect(server.calls()).toBe(RETRY_DELAYS_MS.length + 1)
  })

  it('stops asking once the answer is no longer wanted', async () => {
    const server = failing(99)
    let wanted = true
    expect(await waitForServer(server.health, () => (wanted = false), () => wanted, noWait)).toBeNull()
    expect(server.calls()).toBe(1)
  })
})
