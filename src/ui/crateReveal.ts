import type { CrateState } from '../chain/chainStore'

export type RevealRow = { label: string; state: 'done' | 'active' | 'todo' | 'skipped'; ms?: number; tx?: string }

export const REVEAL_LABELS = ['Encrypted', 'Opening on-chain', 'Decrypting (Zama relayer)', 'Verified'] as const
/** A sealed crate is decrypted by the player's browser alone; its proof is published after the match. */
export const SEALED_LABELS = ['Sealed crate', 'Drawing on-chain with FHE.randEuint8', 'Decrypting only for you', 'Loot revealed, only you can see it'] as const

/** Turns a crate's step timestamps into the four-row reveal sequence. Offline crates skip the chain steps. */
export function revealRows(c: CrateState, now: number): RevealRow[] {
  const at = c.stepAt ?? []
  const finished = c.status === 'open'
  const offline = finished && !c.verified
  const txs = [undefined, c.openTx, c.revealTx, c.revealTx]
  const labels: readonly string[] = c.sealed ? SEALED_LABELS : REVEAL_LABELS
  return labels.map((label, n) => {
    if (offline && n > 0) return { label: n === 3 ? 'Opened offline (not verified)' : label, state: n === 3 ? 'done' : 'skipped' }
    const start = at[n]
    if (start === undefined) return { label, state: 'todo' }
    const end = at[n + 1] ?? (finished ? at[3] : undefined)
    if (n === 3) return { label, state: 'done', tx: txs[n] }
    if (end !== undefined || finished) return { label, state: 'done', ms: Math.round((end ?? start) - start), tx: txs[n] }
    return { label, state: 'active', ms: Math.round(now - start), tx: txs[n] }
  })
}
