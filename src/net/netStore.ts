import { useSyncExternalStore } from 'react'
import { api, CHAIN_API } from '../chain/api'
import { waitForServer } from '../chain/connect'
import { toast } from '../chain/chainStore'
import { addPlayer, dropIdlePlayer, matchKill, setTimeLeft } from '../game/matchStore'
import { relayUrl } from './relayUrl'

/**
 * The friends room: one WebSocket to the chain server's relay. Locally you are always 'player'; the room's ids are
 * translated here, at the edge. These matches are practice: the relay cannot check hits, so nothing goes on-chain.
 */
export type PeerState = { p: [number, number, number]; yaw: number; pitch: number; crouch: boolean; prone: boolean; dead: boolean; at: number }
export type Peer = { id: string; name: string }
export type Net = { status: 'idle' | 'connecting' | 'joined' | 'error'; message: string; room: string; you: string; peers: Peer[] }
export type NetEvent = { t: 'hit'; from: string; dmg: number; head: boolean } | { t: 'shot'; from: string }

type Death = { from: string; by: string; head: boolean }
type ServerMsg =
  | { t: 'joined'; room: string; you: string; peers: Peer[]; elapsed: number | null; deaths: Death[] }
  | ({ t: 'peer' } & Peer)
  | { t: 'left'; id: string }
  | { t: 'error'; message: string }
  | { t: 'clock'; elapsed: number }
  | ({ t: 'state'; from: string } & Omit<PeerState, 'at'>)
  | ({ t: 'died' } & Death)
  | NetEvent

const IDLE: Net = { status: 'idle', message: '', room: '', you: '', peers: [] }
let net: Net = IDLE
let socket: WebSocket | null = null
let duration = 0
/** bumped by every join and leave, so a slow connect that was abandoned does nothing */
let attempt = 0
const listeners = new Set<() => void>()
const eventListeners = new Set<(e: NetEvent) => void>()
/** Latest position of each friend, read every frame (not React state: it changes 15 times a second). */
export const peerStates = new Map<string, PeerState>()

const set = (patch: Partial<Net>) => {
  net = { ...net, ...patch }
  listeners.forEach((l) => l())
}

export const getNet = () => net
export function useNet<T>(select: (n: Net) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(net),
  )
}

export function onNetEvent(fn: (e: NetEvent) => void): () => void {
  eventListeners.add(fn)
  return () => eventListeners.delete(fn)
}

export function sendNet(msg: Record<string, unknown>): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg))
}

const mine = (id: string) => (id === net.you ? 'player' : id)

function receive(m: ServerMsg): void {
  if (m.t === 'joined') {
    for (const p of m.peers) addPlayer(p)
    set({ status: 'joined', message: '', room: m.room, you: m.you, peers: m.peers })
    for (const d of m.deaths) matchKill(mine(d.by), mine(d.from), d.head)
    if (m.elapsed !== null) setTimeLeft(duration - m.elapsed)
  } else if (m.t === 'peer') {
    addPlayer({ id: m.id, name: m.name })
    set({ peers: [...net.peers.filter((p) => p.id !== m.id), { id: m.id, name: m.name }] })
  } else if (m.t === 'left') {
    peerStates.delete(m.id)
    dropIdlePlayer(m.id)
    set({ peers: net.peers.filter((p) => p.id !== m.id) })
  } else if (m.t === 'error') {
    leaveRoom()
    set({ status: 'error', message: m.message })
  } else if (m.t === 'clock') setTimeLeft(duration - m.elapsed)
  else if (m.t === 'state') peerStates.set(m.from, { p: m.p, yaw: m.yaw, pitch: m.pitch, crouch: m.crouch, prone: m.prone, dead: m.dead, at: performance.now() })
  else if (m.t === 'died') matchKill(mine(m.by), mine(m.from), m.head)
  else eventListeners.forEach((fn) => fn(m))
}

export function leaveRoom(): void {
  attempt += 1
  peerStates.clear()
  const s = socket
  socket = null
  s?.close()
  net = IDLE
  listeners.forEach((l) => l())
}

/** Open a new room (no code) or join a friend's. Waits for a sleeping server first. */
export async function joinRoom(code: string, name: string, map: string, durationSec: number): Promise<void> {
  leaveRoom()
  const mineAttempt = attempt
  duration = durationSec
  set({ status: 'connecting', message: 'Connecting' })
  const health = await waitForServer(
    api.health,
    () => set({ message: 'Waking the server, this can take a minute' }),
    () => mineAttempt === attempt,
  )
  if (mineAttempt !== attempt) return
  if (!health) return set({ status: 'error', message: 'The game server is not answering. Try again in a minute' })
  const ws = new WebSocket(relayUrl(CHAIN_API))
  socket = ws
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', room: code, name, map }))
  ws.onmessage = (e) => {
    if (socket !== ws) return
    try {
      receive(JSON.parse(String(e.data)) as ServerMsg)
    } catch {
      // not ours: ignore it
    }
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = null
    peerStates.clear()
    set({ status: 'error', message: 'Lost the connection to the room', peers: [] })
    toast('Lost the connection to your friends', '#ffb35a')
  }
}
