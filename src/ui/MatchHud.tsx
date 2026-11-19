import { useEffect, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { matchTick, useMatch } from '../game/matchStore'
import { ranking, type MatchState } from '../game/match'
import { SettingsMenu } from './SettingsMenu'
import { ChainResult } from './ChainHud'

const PLAYER_ID = 'player'
const FEED_SHOW_MS = 6000
const panel = 'pointer-events-none select-none font-mono text-[#f4ead8] [text-shadow:0_1px_3px_#000]'

/** Runs the match clock from inside the Canvas. */
export function MatchClock() {
  useFrame((_, dt) => matchTick(Math.min(dt, 0.25)))
  return null
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

export function TopBar() {
  const timeLeft = useMatch((m) => Math.ceil(m.timeLeft))
  const kills = useMatch((m) => m.scores[PLAYER_ID]?.kills ?? 0)
  const deaths = useMatch((m) => m.scores[PLAYER_ID]?.deaths ?? 0)
  const leaderKills = useMatch((m) => ranking(m)[0]?.kills ?? 0)
  const limit = useMatch((m) => m.killLimit)
  return (
    <div className={`${panel} absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-4 rounded bg-black/45 px-4 py-1 text-sm`}>
      <span className="text-lg font-bold">{fmt(timeLeft)}</span>
      <span>
        K {kills} · D {deaths}
      </span>
      <span className="opacity-70">
        Lead {leaderKills}/{limit}
      </span>
    </div>
  )
}

export function KillFeed() {
  const feed = useMatch((m) => m.feed)
  const scores = useMatch((m) => m.scores)
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const name = (id: string) => scores[id]?.name ?? id
  return (
    <div className={`${panel} absolute right-3 top-12 flex flex-col items-end gap-1 text-xs`}>
      {feed
        .filter((f) => Math.max(now, f.at) - f.at < FEED_SHOW_MS)
        .map((f) => (
          <div
            key={`${f.at}-${f.victim}`}
            className={`rounded px-2 py-0.5 ${f.killer === PLAYER_ID || f.victim === PLAYER_ID ? 'bg-[#c98a3e]/70 text-black' : 'bg-black/50'}`}
          >
            {name(f.killer)} <span className="opacity-70">{f.headshot ? '⊕' : '→'}</span> {name(f.victim)}
          </div>
        ))}
    </div>
  )
}

function Table({ m }: { m: MatchState }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="opacity-70">
        <tr>
          <th className="py-1">#</th>
          <th>Name</th>
          <th className="text-right">K</th>
          <th className="text-right">D</th>
        </tr>
      </thead>
      <tbody>
        {ranking(m).map((r, i) => (
          <tr key={r.id} className={r.id === PLAYER_ID ? 'text-[#ffcf7a]' : ''}>
            <td className="py-0.5">{i + 1}</td>
            <td>{r.name}</td>
            <td className="text-right">{r.kills}</td>
            <td className="text-right">{r.deaths}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Hold Tab to see everyone's score. */
export function Scoreboard() {
  const [isOpen, setIsOpen] = useState(false)
  const m = useMatch((s) => s)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Tab') return
      e.preventDefault()
      setIsOpen(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setIsOpen(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])
  if (!isOpen) return null
  return (
    <div className={`${panel} absolute left-1/2 top-1/2 w-80 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-[#1d140c]/85 p-4`}>
      <div className="mb-2 text-center text-lg font-bold uppercase tracking-widest">Scoreboard</div>
      <Table m={m} />
    </div>
  )
}

export function MatchOver() {
  const m = useMatch((s) => s)
  useEffect(() => {
    if (m.over) document.exitPointerLock()
  }, [m.over])
  if (!m.over) return null
  const place = ranking(m).findIndex((r) => r.id === PLAYER_ID) + 1
  const winner = m.winner ? m.scores[m.winner]?.name : 'Nobody'
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#140c06]/75 font-mono text-[#f4ead8] [text-shadow:0_2px_6px_#000]">
      <div className="w-96 rounded-lg bg-[#2a1d12]/90 p-6 text-center">
        <div className="text-sm uppercase tracking-[0.3em] opacity-70">Match over</div>
        <div className="mt-2 text-4xl font-bold">{winner} wins</div>
        <div className="mt-1 text-lg">You finished #{place}</div>
        <div className="mt-4">
          <Table m={m} />
        </div>
        <ChainResult />
        <button
          type="button"
          className="mt-5 rounded bg-[#c98a3e] px-5 py-2 font-bold uppercase tracking-wider text-black hover:bg-[#e0a052]"
          onClick={() => window.location.reload()}
        >
          Play again
        </button>
      </div>
    </div>
  )
}

const LEVELS = ['easy', 'normal', 'pro'] as const

/** Title screen; clicking anywhere except the difficulty buttons starts or resumes play. */
export function StartMenu() {
  const [isLocked, setIsLocked] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const over = useMatch((m) => m.over)
  const current = new URLSearchParams(window.location.search).get('bots') ?? 'normal'
  useEffect(() => {
    const onChange = () => setIsLocked(document.pointerLockElement !== null)
    document.addEventListener('pointerlockchange', onChange)
    return () => document.removeEventListener('pointerlockchange', onChange)
  }, [])
  if (isLocked || over) return null
  const play = () => {
    const canvas = document.querySelector('canvas')
    if (canvas) void Promise.resolve(canvas.requestPointerLock()).catch(() => undefined)
  }
  const setLevel = (level: string) => {
    const params = new URLSearchParams(window.location.search)
    params.set('bots', level)
    window.location.search = params.toString()
  }
  if (showSettings)
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/55">
        <SettingsMenu onClose={() => setShowSettings(false)} />
      </div>
    )
  return (
    <div className="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/45" onClick={play}>
      <div className="text-center text-[#f4ead8] [text-shadow:0_2px_8px_#000]">
        <div className="text-6xl font-black uppercase tracking-[0.15em]">Dust Deathmatch</div>
        <div className="mt-2 text-sm uppercase tracking-[0.4em] opacity-80">10 minutes · first to 30</div>
        <div className="mt-8 flex justify-center gap-2" onClick={(e) => e.stopPropagation()}>
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLevel(l)}
              className={`rounded px-4 py-1.5 font-mono text-sm uppercase tracking-wider ${l === current ? 'bg-[#c98a3e] text-black' : 'bg-black/50 hover:bg-black/70'}`}
            >
              {l}
            </button>
          ))}
          <button type="button" onClick={() => setShowSettings(true)} className="rounded bg-black/50 px-4 py-1.5 font-mono text-sm uppercase tracking-wider hover:bg-black/70">
            ⚙ settings
          </button>
        </div>
        <div className="mt-8 text-3xl font-bold">Click to play</div>
        <div className="mx-auto mt-3 max-w-2xl text-xs opacity-80">
          WASD move · Mouse aim · Click shoot · F open crate · Q/E lean · Space at a window to climb through · Right-click zoom · 1/2/3 guns · 4 grenades (G cycles, click throws) · 5 knife (click slash, right-click stab) · wheel switch · R reload · Space jump · Shift sprint · Ctrl crouch · C walk · Tab scores · Esc pause
        </div>
      </div>
    </div>
  )
}
