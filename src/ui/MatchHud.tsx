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
import { BOMB_GOAL } from '../game/bombSquad'
import { getBombs } from '../game/bombStore'
import { getLobby } from '../game/boot'
import { NO_KILL_LIMIT } from '../game/lobbyConfig'
import { MAP, MAPS } from '../map/theme'

const PLAYER_ID = 'player'
const FEED_SHOW_MS = 6000
const panel = 'pointer-events-none select-none font-ui text-ink'

/** Runs the match clock from inside the Canvas. */
export function MatchClock() {
  useFrame((_, dt) => matchTick(Math.min(dt, 0.25)))
  return null
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

function Count({ label, value, hot = false }: { label: string; value: number; hot?: boolean }) {
  return (
    <div className="flex w-14 flex-col items-center leading-none touch:w-11">
      <span className={`text-2xl font-extrabold tabular-nums touch:text-xl ${hot ? 'text-accent-hi' : 'text-white'}`}>{value}</span>
      <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-ink/55 touch:text-[9px]">{label}</span>
    </div>
  )
}

/**
 * Top centre: your kills and deaths either side of the clock, and under them a race bar to the kill limit
 * (gold: you, white tick: the leader), so "am I winning" reads without a number.
 */
export function TopBar() {
  const timeLeft = useMatch((m) => Math.ceil(m.timeLeft))
  const kills = useMatch((m) => m.scores[PLAYER_ID]?.kills ?? 0)
  const deaths = useMatch((m) => m.scores[PLAYER_ID]?.deaths ?? 0)
  const leaderKills = useMatch((m) => ranking(m)[0]?.kills ?? 0)
  const limit = useMatch((m) => m.killLimit)
  const pct = (n: number) => Math.min(100, (n / Math.max(1, limit)) * 100) + '%'
  const late = timeLeft <= 30
  return (
    <div data-hud="topbar" className="pointer-events-none absolute left-1/2 top-10 flex -translate-x-1/2 select-none flex-col items-center font-ui text-ink">
      <div className="plate flex items-center gap-1 px-2 py-1 touch:py-0.5">
        <Count label="Kills" value={kills} hot />
        <div className={`border-x border-white/12 px-3 text-[28px] font-extrabold tabular-nums leading-none touch:px-2.5 touch:text-[22px] ${late ? 'text-danger' : 'text-white'}`}>{fmt(timeLeft)}</div>
        <Count label="Deaths" value={deaths} />
      </div>
      <div className={`mt-1 flex w-full items-center gap-1.5 px-0.5 ${limit >= NO_KILL_LIMIT ? 'hidden' : ''}`}>
        <div className="relative h-[3px] flex-1 bg-black/45">
          <div className="absolute inset-y-0 left-0 bg-accent" style={{ width: pct(kills) }} />
          <div className="absolute -top-[2px] h-[7px] w-[2px] -translate-x-1/2 bg-white" style={{ left: pct(leaderKills) }} />
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider tabular-nums text-ink/75 [text-shadow:0_1px_2px_#000]">
          {leaderKills}/{limit}
        </span>
      </div>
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
    <div data-hud="board" className="plate pointer-events-none absolute right-3 top-3 flex w-48 select-none flex-col py-1 font-ui text-ink touch:w-[9.5rem]">
      {shown.map((r) => {
        const rank = rows.indexOf(r) + 1
        const me = r.id === PLAYER_ID
        return (
          <div key={r.id} className={`flex items-center gap-2 border-l-[3px] py-[3px] pl-1.5 pr-2.5 text-[15px] font-semibold leading-none touch:py-[2px] touch:text-[13px] ${me ? 'border-accent bg-accent/30 text-white' : 'border-transparent'} ${rank > 5 ? 'mt-1 border-t border-t-white/10' : ''}`}>
            <span className={`w-4 text-center text-xs font-extrabold tabular-nums touch:text-[11px] ${rank === 1 ? 'text-gold' : 'text-ink/50'}`}>{rank}</span>
            <span className="flex-1 truncate uppercase tracking-wide">{r.name}</span>
            <span className="font-extrabold tabular-nums">{r.kills}</span>
          </div>
        )
      })}
    </div>
  )
}

const SKULL = (
  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
    <path d="M8 1C4.1 1 1.5 3.6 1.5 7c0 2 .9 3.4 2.3 4.2V14h2v-1.5h1.2V14h2v-1.5h1.2V14h2v-2.8C13.6 10.4 14.5 9 14.5 7 14.5 3.6 11.9 1 8 1zM5.3 9.6a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2zm5.4 0a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2z" />
  </svg>
)
const HEADSHOT = (
  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
    <circle cx="8" cy="8" r="5.5" />
    <circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" />
    <path d="M8 0v3M8 13v3M0 8h3M13 8h3" />
  </svg>
)

/** Under the standings (phones: top left, beside the minimap, clear of the jump button): killer, an icon (skull, or a red target for a headshot), victim. Your own lines are edged in orange. */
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
    <div data-hud="feed" className="pointer-events-none absolute right-3 top-[11.5rem] flex select-none flex-col items-end gap-0.5 font-ui text-sm font-bold uppercase tracking-wide text-ink touch:text-xs">
      {feed
        .filter((f) => Math.max(now, f.at) - f.at < FEED_SHOW_MS)
        .slice(isTouchDevice() ? -3 : -5)
        .map((f, i) => {
          const mine = f.killer === PLAYER_ID || f.victim === PLAYER_ID
          return (
            <div key={`${f.at}-${f.killer}-${f.victim}-${i}`} className={`plate-sm flex items-center gap-1.5 py-[3px] pl-2 pr-2 leading-none ${mine ? 'border-r-[3px] border-accent' : ''}`}>
              <span className={f.killer === PLAYER_ID ? 'text-accent-hi' : ''}>{name(f.killer)}</span>
              <span className={f.headshot ? 'text-danger' : 'text-ink/55'}>{f.headshot ? HEADSHOT : SKULL}</span>
              <span className={f.victim === PLAYER_ID ? 'text-accent-hi' : 'text-ink/85'}>{name(f.victim)}</span>
            </div>
          )
        })}
    </div>
  )
}

function Table({ m, arrive = false }: { m: MatchState; arrive?: boolean }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs uppercase tracking-[0.18em] text-ink/55">
        <tr>
          <th className="py-1 pl-1.5">#</th>
          <th>Name</th>
          <th className="text-right">K</th>
          <th className="pr-1.5 text-right">D</th>
        </tr>
      </thead>
      <tbody className={arrive ? 'stagger' : undefined}>
        {ranking(m).map((r, i) => (
          <tr key={r.id} className={`border-t border-white/5 text-base tabular-nums ${r.id === PLAYER_ID ? 'bg-accent/20 text-white' : ''}`}>
            <td className="py-0.5 pl-1.5">{i + 1}</td>
            <td>{r.name}</td>
            <td className="text-right">{r.kills}</td>
            <td className="pr-1.5 text-right">{r.deaths}</td>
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
    <div className={`${panel} glass absolute left-1/2 top-1/2 w-80 -translate-x-1/2 -translate-y-1/2 p-4 text-base font-semibold`}>
      <div className="mb-2 text-center text-xl font-extrabold uppercase tracking-widest">Scoreboard</div>
      <Table m={m} />
    </div>
  )
}

export function MatchOver() {
  const m = useMatch((s) => s)
  useEffect(() => {
    if (!m.over) return
    document.exitPointerLock?.() // iPhone Safari has no pointer lock at all
    setTouchPlaying(false) // or the phone controls stay on top of the result and Play again
  }, [m.over])
  // the finished match goes into the saved career once (kills, deaths, win)
  const saved = useRef(false)
  useEffect(() => {
    if (!m.over || saved.current) return
    saved.current = true
    const me = m.scores[PLAYER_ID]
    const won = getLobby().mode === 'bomb' ? getBombs().result === 'won' : m.winner === PLAYER_ID
    recordMatch({ kills: me?.kills ?? 0, deaths: me?.deaths ?? 0, won })
  }, [m])
  if (!m.over) return null
  const place = ranking(m).findIndex((r) => r.id === PLAYER_ID) + 1
  const winner = m.winner ? m.scores[m.winner]?.name : 'Nobody'
  const bomb = getLobby().mode === 'bomb'
  const won = bomb ? getBombs().result === 'won' : m.winner === PLAYER_ID
  const title = bomb ? (won ? 'Town saved' : 'Town lost') : won ? 'Victory' : `${winner} wins`
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/70 pb-[max(0.75rem,var(--sab))] pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] pt-[max(0.75rem,var(--sat))] font-ui text-ink backdrop-blur-sm">
      <div className="glass grid max-h-full w-full max-w-sm animate-[card-in_0.45s_var(--ease-out)_both] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 p-5 text-center font-semibold short:max-w-3xl short:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] short:grid-rows-[minmax(0,1fr)_auto] short:gap-x-4 short:gap-y-2 short:p-3">
        <header className="stagger short:self-center">
          <h2 className={`text-6xl font-extrabold uppercase leading-none short:text-4xl ${won ? 'text-accent' : 'text-white'}`}>{title}</h2>
          <p className="mt-1 text-lg uppercase tracking-[0.14em] text-ink/70">{bomb ? `${getBombs().defused} of ${BOMB_GOAL} bombs defused` : `You finished #${place}`}</p>
        </header>
        <div className="min-h-0 overflow-y-auto pr-1 short:col-start-2 short:row-span-2 short:row-start-1">
          <Table m={m} arrive />
          <ChainResult />
        </div>
        <button type="button" className="btn-primary w-full py-3 text-xl short:py-2 short:text-lg" onClick={() => window.location.reload()}>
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
  return <div className="mt-3 text-base text-warn">Couldn't grab the mouse. Click Start again.</div>
}

const menuItem = 'tap flex w-full items-center rounded-[3px] border px-5 py-3 text-left text-2xl font-bold uppercase tracking-[0.14em] transition-colors short:py-1.5 short:text-lg'
const menuQuiet = `${menuItem} border-transparent bg-white/5 text-ink/85 hover:border-white/40 hover:bg-white/10 hover:text-white`

/** Full-screen pause: the menu down the left, the match standings on the right. */
function PauseMenu({ onSettings }: { onSettings: () => void }) {
  const m = useMatch((s) => s)
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[linear-gradient(90deg,rgba(7,8,10,0.96),rgba(7,8,10,0.82)_45%,rgba(7,8,10,0.55))] font-ui text-ink backdrop-blur-sm">
      <div className="flex min-h-full items-center justify-between gap-8 pb-[max(1rem,var(--sab))] pl-[max(6vw,var(--sal))] pr-[max(6vw,var(--sar))] pt-[max(1rem,var(--sat))] short:gap-4 short:py-2">
        <div className="w-full max-w-sm">
          <div className="text-sm font-semibold uppercase tracking-[0.4em] text-accent">{MAPS[MAP].name}</div>
          <h2 className="mb-6 text-7xl font-extrabold uppercase leading-none tracking-wide text-white short:mb-2 short:text-4xl">Paused</h2>
          <div className="stagger flex flex-col gap-1.5">
            <button type="button" onClick={lockPointer} className={`${menuItem} border-transparent bg-accent text-on-accent hover:bg-accent-hi`}>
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
        <section className="glass hidden w-full max-w-md animate-[rise_0.35s_var(--ease-out)_backwards] p-5 md:block">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="text-2xl font-bold uppercase tracking-wider">Standings</h3>
            <span className="text-lg tabular-nums text-ink/70">
              {fmt(Math.ceil(m.timeLeft))} left{m.killLimit < NO_KILL_LIMIT && `, first to ${m.killLimit}`}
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
      <div className="absolute inset-0 flex overflow-y-auto bg-black/60 py-3 backdrop-blur-sm">
        <SettingsMenu onClose={() => setShowSettings(false)} />
      </div>
    )
  if (hasStarted()) return <PauseMenu onSettings={() => setShowSettings(true)} />
  return <Lobby onStart={lockPointer} onSettings={() => setShowSettings(true)} hint={<LockHint />} />
}
