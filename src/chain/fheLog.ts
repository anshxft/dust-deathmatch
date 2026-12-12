import type { ChainState, CrateState } from './chainStore'

export type LogSource = Pick<ChainState, 'mode' | 'matchId' | 'startTx' | 'crates' | 'end' | 'reward'>
export type LogTone = 'active' | 'done' | 'warn'
export type LogLine = { id: string; text: string; tone: LogTone; tx?: string }

function crateLine(c: CrateState, i: number): LogLine {
  const line = (text: string, tone: LogTone, tx?: string): LogLine => ({ id: `crate-${i}`, text: `Crate #${i + 1}: ${text}`, tone, tx })
  if (c.status === 'opening') {
    if (c.stepAt?.[2] !== undefined) return line(c.sealed ? 'decrypting for you only' : 'waiting for the reveal', 'active', c.openTx)
    return line(c.sealed ? 'sealed, drawing with FHE.randEuint8' : 'opening', 'active', c.openTx)
  }
  if (!c.verified) return line('opened offline, not verified', 'warn')
  if (c.sealed) return line('decrypted, only you can see it', 'done', c.openTx)
  return line('revealed and verified on-chain', 'done', c.revealTx)
}

/** What the chain has really done in this match, newest crate first. Built from the match state, never from timers. */
export function fheLog(s: LogSource): LogLine[] {
  const lines: LogLine[] = []
  if (s.mode === 'offline') lines.push({ id: 'offline', text: 'Offline: chain not connected, nothing is sealed', tone: 'warn' })
  if (s.matchId) lines.push({ id: 'start', text: `Match #${s.matchId}: crate rolls and bounty drawn, encrypted`, tone: 'done', tx: s.startTx })

  const { reward, end } = s
  if (reward.status === 'pending') lines.push({ id: 'reward', text: 'Match reward: sealing on-chain', tone: 'active' })
  if (reward.status === 'done') lines.push({ id: 'reward', text: 'Match reward: minted as encrypted GULCH', tone: 'done', tx: reward.tx })
  if (reward.status === 'error') lines.push({ id: 'reward', text: 'Match reward: not recorded yet', tone: 'warn' })
  if (end.status === 'pending') lines.push({ id: 'bounty', text: 'Bounty: revealing', tone: 'active' })
  if (end.status === 'done') {
    lines.push(
      end.verified
        ? { id: 'bounty', text: 'Bounty: revealed, KMS proof verified on-chain', tone: 'done', tx: end.revealTx }
        : { id: 'bounty', text: 'Bounty: picked on this device, not verified', tone: 'warn' },
    )
  }

  const opened = s.crates
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.status !== 'closed')
    .sort((a, b) => (b.c.stepAt?.[0] ?? 0) - (a.c.stepAt?.[0] ?? 0))
  lines.push(...opened.map(({ c, i }) => crateLine(c, i)))
  return lines
}
