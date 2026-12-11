import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { hasStarted, matchTick, useMatch } from '../game/matchStore'
import { ranking, type MatchState } from '../game/match'
import { SettingsMenu } from './SettingsMenu'
import { isPlaying, isTouchDevice, setTouchPlaying } from '../input/touch'
import { setEditingLayout, useTouchLayout } from '../input/touchLayout'
import { Lobby } from './Lobby'
import { ChainResult } from './ChainHud'
import { recordMatch } from '../game/profile'
import { MAP, MAPS } from '../map/theme'

const PLAYER_ID = 'player'
const FEED_SHOW_MS = 6000
const panel = 'pointer-events-none select-none font-mono text-[#eef0f2] [text-shadow:0_1px_3px_#000]'

/** Runs the match clock from inside the Canvas. */
export function MatchClock() {
  useFrame((_, dt) => matchTick(Math.min(dt, 0.25)))
  return null
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

function Stat({ label, value, hot = false }: { label: string; value: string | number; hot?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5 px-3">
      <span className={`text-xl font-extrabold tabular-nums leading-tight ${hot ? 'text-accent' : 'text-white'}`}>{value}</span>
      <span className="text-[11px] font-semibold uppercase tracking-widest text-ink/60">{label}</span>
    </div>
  )
}

export function TopBar() {
  const timeLeft = useMatch((m) => Math.ceil(m.timeLeft))
  const kills = useMatch((m) => m.scores[PLAYER_ID]?.kills ?? 0)
  const deaths = useMatch((m) => m.scores[PLAYER_ID]?.deaths ?? 0)
  const leaderKills = useMatch((m) => ranking(m)[0]?.kills ?? 0)
  const limit = useMatch((m) => m.killLimit)
  return (
    <div data-hud="topbar" className="pointer-events-none absolute left-1/2 top-10 flex -translate-x-1/2 select-none items-center divide-x divide-white/15 bg-black/55 py-0.5 font-ui text-ink">
      <Stat label="left" value={fmt(timeLeft)} hot={timeLeft <= 30} />
      <Stat label="kills" value={kills} hot />
      <Stat label="deaths" value={deaths} />
      <Stat label={`lead of ${limit}`} value={leaderKills} />
    </div>
  )
}

/** Live top-five standings in the top-right corner; your own row is added below when you are outside the top five. */
export function LiveBoard() {
  const m = useMatch((s) => s)
  const rows = ranking(m)
  const top = rows.slice(0, 5)
  const meIndex = rows.findIndex((r) => r.id === PLAYER_ID)
  const shown = meIndex >= 5 ? [...top, rows[meIndex]] : top
  return (
    <div data-hud="board" className="pointer-events-none absolute right-3 top-3 flex w-48 select-none flex-col gap-px font-ui text-ink">
      {shown.map((r) => {
        const rank = rows.indexOf(r) + 1
        const me = r.id === PLAYER_ID
        return (
          <div key={r.id} className={`flex items-center gap-2 bg-gradient-to-l py-0.5 pr-2 text-[15px] font-semibold ${me ? 'from-accent/85 to-accent/35 text-white' : 'from-black/65 to-black/25'} ${rank > 5 ? 'mt-1' : ''}`}>
            <span className={`grid h-5 w-6 place-items-center text-xs font-extrabold ${rank === 1 ? 'bg-[#ffd34d] text-[#0b0d10]' : 'bg-black/45 text-ink/80'}`}>{rank}</span>
            <span className="flex-1 truncate uppercase tracking-wide">{r.name}</span>
            <span className="text-base font-extrabold tabular-nums">{r.kills}</span>
          </div>
        )
      })}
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
    <div data-hud="feed" className="pointer-events-none absolute right-3 top-44 flex select-none flex-col items-end gap-0.5 font-ui text-sm font-semibold uppercase tracking-wide text-ink">
      {feed
        .filter((f) => Math.max(now, f.at) - f.at < FEED_SHOW_MS)
        .map((f) => {
          const mine = f.killer === PLAYER_ID || f.victim === PLAYER_ID
          return (
            <div key={`${f.at}-${f.victim}`} className={`flex items-center gap-2 px-2 py-0.5 ${mine ? 'border-r-[3px] border-accent bg-black/75' : 'bg-black/45'}`}>
              <span className={f.killer === PLAYER_ID ? 'text-accent' : ''}>{name(f.killer)}</span>
              <span className={f.headshot ? 'text-[#ff5a4a]' : 'text-ink/50'}>{f.headshot ? 'headshot' : 'killed'}</span>
              <span className={f.victim === PLAYER_ID ? 'text-accent' : ''}>{name(f.victim)}</span>
            </div>
          )
        })}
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
  // the finished match goes into the saved career once (kills, deaths, win)
  const saved = useRef(false)
  useEffect(() => {
    if (!m.over || saved.current) return
    saved.current = true
    const me = m.scores[PLAYER_ID]
    recordMatch({ kills: me?.kills ?? 0, deaths: me?.deaths ?? 0, won: m.winner === PLAYER_ID })
  }, [m])
  if (!m.over) return null
  const place = ranking(m).findIndex((r) => r.id === PLAYER_ID) + 1
  const winner = m.winner ? m.scores[m.winner]?.name : 'Nobody'
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#140c06]/75 font-mono text-[#eef0f2] [text-shadow:0_2px_6px_#000]">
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

const LOCK_RETRY_MS = 1200
let lockFailed: ((failed: boolean) => void) | null = null

/**
 * Phones: take the whole screen and hold landscape. Must run inside the tap that starts play.
 * iPhone Safari has no element fullscreen; there the home-screen app (manifest) gives the full screen.
 */
function goFullscreen() {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
  if (document.fullscreenElement) return
  const req = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el)
  if (!req) return
  Promise.resolve(req({ navigationUI: 'hide' } as FullscreenOptions))
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {}) // refused (e.g. no gesture): keep playing in the browser frame
}

/** Grab the mouse on the game canvas. Chrome refuses for ~1 s after Esc, so retry once, then ask for another click. */
function lockPointer() {
  // phones have no pointer lock: the on-screen controls take over instead
  if (isTouchDevice()) {
    goFullscreen()
    setTouchPlaying(true)
    return
  }
  const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-engine], canvas')
  if (!canvas) return
  lockFailed?.(false)
  const attempt = () => Promise.resolve(canvas.requestPointerLock())
  attempt().catch(() => {
    setTimeout(() => {
      attempt().catch(() => lockFailed?.(true))
    }, LOCK_RETRY_MS)
  })
}

function LockHint() {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    lockFailed = setFailed
    return () => {
      lockFailed = null
    }
  }, [])
  if (!failed) return null
  return <div className="mt-3 text-base text-[#ffb27a]">Couldn't grab the mouse. Click Start again.</div>
}

const menuItem = 'flex w-full items-center border-l-4 px-5 py-3 text-left text-2xl font-bold uppercase tracking-[0.14em] transition-colors [@media(max-height:520px)]:py-1.5 [@media(max-height:520px)]:text-lg'
const menuQuiet = `${menuItem} border-transparent bg-white/5 text-ink/85 hover:border-white/60 hover:bg-white/10 hover:text-white`

/** Full-screen pause: the menu down the left, the match standings on the right. */
function PauseMenu({ onSettings }: { onSettings: () => void }) {
  const m = useMatch((s) => s)
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[linear-gradient(90deg,rgba(7,8,10,0.96),rgba(7,8,10,0.82)_45%,rgba(7,8,10,0.55))] font-ui text-ink backdrop-blur-sm">
      <div className="flex min-h-full items-center justify-between gap-8 px-[6vw] py-4">
        <div className="w-full max-w-sm">
          <div className="text-sm font-semibold uppercase tracking-[0.4em] text-accent">{MAPS[MAP].name}</div>
          <h2 className="mb-6 text-7xl font-extrabold uppercase leading-none tracking-wide text-white [@media(max-height:520px)]:mb-2 [@media(max-height:520px)]:text-4xl">Paused</h2>
          <div className="flex flex-col gap-1.5">
            <button type="button" onClick={lockPointer} className={`${menuItem} border-white bg-accent text-[#0b0d10] hover:bg-accent-hi`}>
              Resume
            </button>
            <button type="button" onClick={onSettings} className={menuQuiet}>
              Settings
            </button>
            {isTouchDevice() && (
              <button type="button" onClick={() => setEditingLayout(true)} className={menuQuiet}>
                Edit controls
              </button>
            )}
            <button type="button" onClick={() => window.location.reload()} className={menuQuiet}>
              Leave to lobby
            </button>
          </div>
          <LockHint />
        </div>
        <section className="glass hidden w-full max-w-md p-5 md:block">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="text-2xl font-bold uppercase tracking-wider">Standings</h3>
            <span className="text-lg tabular-nums text-ink/70">
              {fmt(Math.ceil(m.timeLeft))} left, first to {m.killLimit}
            </span>
          </div>
          <div className="max-h-[55vh] overflow-y-auto text-lg">
            <Table m={m} />
          </div>
        </section>
      </div>
    </div>
  )
}

/** Start-up lobby (pick mode, bot skill and count, then start). Once the match has begun, Esc shows a pause menu instead. */
export function StartMenu() {
  const [isLocked, setIsLocked] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const over = useMatch((m) => m.over)
  const editingControls = useTouchLayout().editing
  useEffect(() => {
    const onChange = () => setIsLocked(isPlaying())
    document.addEventListener('pointerlockchange', onChange)
    return () => document.removeEventListener('pointerlockchange', onChange)
  }, [])
  // the control editor needs the whole screen; the menu comes back when it is closed
  if (isLocked || over || editingControls) return null
  if (showSettings)
    return (
      <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-black/60 py-3 backdrop-blur-sm">
        <SettingsMenu onClose={() => setShowSettings(false)} />
      </div>
    )
  if (hasStarted()) return <PauseMenu onSettings={() => setShowSettings(true)} />
  return <Lobby onStart={lockPointer} onSettings={() => setShowSettings(true)} hint={<LockHint />} />
}
