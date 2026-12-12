/** Thin client for contracts/scripts/server.ts (the operator key never reaches the browser). */

export const CHAIN_API: string = ((import.meta.env.VITE_CHAIN_API as string | undefined) ?? 'http://127.0.0.1:8787').replace(/\/$/, '')
export const EXPLORER = 'https://sepolia.etherscan.io'

export type Health = {
  ok: boolean
  network: string
  contract: string
  operator: string
  balanceEth?: number | null
  chainId?: number
  /** DustArena and its ERC-7984 coin; absent on a server that predates them */
  arena?: string | null
  coin?: string | null
  /** BlackMarket; absent on a server that predates it */
  market?: string | null
}
export type CrateJob = { status: 'pending' | 'done' | 'error' | 'unknown'; roll?: string; tier?: number; openTx?: string; revealTx?: string; error?: string }
export type EndJob = { status: 'pending' | 'done' | 'error' | 'unknown'; players?: number[]; endTx?: string; revealTx?: string; bountyTx?: string; error?: string }

export async function call<T>(path: string, init?: RequestInit, timeoutMs = 15000): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${CHAIN_API}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json' },
    })
    const body = (await res.json()) as T & { error?: string }
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    return body
  } finally {
    clearTimeout(timer)
  }
}

export const post = <T>(path: string, body: unknown, timeoutMs?: number) => call<T>(path, { method: 'POST', body: JSON.stringify(body) }, timeoutMs)

export const api = {
  health: () => call<Health>('/health', undefined, 20000),
  startMatch: (crates: number, players: number, rounds: number) =>
    post<{ matchId: string; tx: string }>('/match/start', { crates, players, rounds }, 90000),
  openCrate: (matchId: string, index: number) => post<CrateJob>('/crate/open', { matchId: Number(matchId), index }),
  crate: (matchId: string, index: number) => call<CrateJob>(`/crate/${matchId}/${index}`),
  endMatch: (matchId: string) => post<EndJob>('/match/end', { matchId: Number(matchId) }),
  result: (matchId: string) => call<EndJob>(`/match/${matchId}/result`),
}

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`
export const addressUrl = (addr: string) => `${EXPLORER}/address/${addr}`
