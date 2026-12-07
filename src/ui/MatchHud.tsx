import { Fragment, useEffect, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { hasStarted, matchTick, useMatch } from '../game/matchStore'
import { BOT_COUNTS, lobbyFrom, MODES, type ModeId } from '../game/lobbyConfig'
import { ranking, type MatchState } from '../game/match'
import { SettingsMenu } from './SettingsMenu'
import { isIosBrowserTab, isPlaying, isTouchDevice, setTouchPlaying } from '../input/touch'
import { setEditingLayout, useTouchLayout } from '../input/touchLayout'
import { useWorldReady } from '../game/worldReady'
import { VaultPanel } from './VaultPanel'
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
    <div data-hud="topbar" className={`${panel} absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-4 rounded bg-black/45 px-4 py-1 text-sm`}>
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

/** Live top-five standings in the top-right corner; your own row is added below when you are outside the top five. */
export function LiveBoard() {
  const m = useMatch((s) => s)
  const rows = ranking(m)
  const top = rows.slice(0, 5)
  const meIndex = rows.findIndex((r) => r.id === PLAYER_ID)
  const shown = meIndex >= 5 ? [...top, rows[meIndex]] : top
  return (
    <div data-hud="board" className="pointer-events-none absolute right-3 top-3 w-48 select-none overflow-hidden rounded-md border border-white/10 bg-black/45 font-ui text-[#f4ead8] backdrop-blur-sm">
      <div className="flex justify-between bg-white/5 px-2.5 py-1 text-[11px] uppercase tracking-[0.25em] text-[#c9b48f]">
        <span>Leaderboard</span>
        <span>K</span>
      </div>
      {shown.map((r) => {
        const rank = rows.indexOf(r) + 1
        const me = r.id === PLAYER_ID
        return (
          <div key={r.id} className={`flex items-center gap-2 px-2.5 py-0.5 text-sm ${me ? 'bg-[#d4913f]/25 font-semibold text-[#f1d6a6]' : ''} ${rank > 5 ? 'border-t border-white/10' : ''}`}>
            <span className="w-4 text-right text-[#f4ead8]/50">{rank}</span>
            <span className="flex-1 truncate">{r.name}</span>
            <span className="tabular-nums">{r.kills}</span>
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
    <div data-hud="feed" className={`${panel} absolute right-3 top-48 flex flex-col items-end gap-1 text-xs`}>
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

const CONTROLS: Array<[string, string]> = [
  ['WASD', 'Move'],
  ['Shift / Alt', 'Sprint / walk'],
  ['C · Ctrl', 'Crouch (toggle · hold)'],
  ['Z', 'Lie prone (toggle)'],
  ['6 / 7 / 8', 'Medkit / bandage / inhaler'],
  ['Space', 'Jump · climb through a window'],
  ['Q / E', 'Lean to peek'],
  ['Mouse 1 / 2', 'Shoot / aim'],
  ['R', 'Reload'],
  ['1-5 · wheel', 'Guns, grenades, knife'],
  ['G', 'Next grenade'],
  ['F', 'Pick up gun or scope · open crate or door'],
  ['X', 'Drop gun'],
  ['Tab', 'Scores'],
  ['Esc', 'Pause'],
]

function setParam(key: string, value: string) {
  const params = new URLSearchParams(window.location.search)
  params.set(key, value)
  window.location.search = params.toString()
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

function Segment<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly T[]; value: T; onPick: (v: T) => void }) {
  return (
    <div>
      <div className="mb-1.5 text-xs uppercase tracking-[0.3em] text-[#c9b48f]">{label}</div>
      <div className="flex gap-1 rounded-md bg-black/40 p-1">
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            onClick={() => onPick(o)}
            className={`flex-1 rounded px-3 py-1.5 text-base font-semibold uppercase tracking-wider transition-colors ${o === value ? 'bg-[#d4913f] text-[#1b120a]' : 'text-[#f4ead8]/80 hover:bg-white/10'}`}
          >
            {String(o)}
          </button>
        ))}
      </div>
    </div>
  )
}

function PauseMenu({ onSettings }: { onSettings: () => void }) {
  return (
    // landscape phones are short: the menu goes two-across and scrolls rather than losing its bottom buttons
    <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-black/55 py-3 font-ui text-[#f4ead8] backdrop-blur-sm">
      <div className="m-auto w-72 rounded-lg border border-white/10 bg-[#1b140e]/90 p-6 shadow-2xl [@media(max-height:520px)]:w-[26rem] [@media(max-height:520px)]:p-4">
        <div className="mb-5 text-center font-display text-3xl text-[#e7c38f] [@media(max-height:520px)]:mb-3 [@media(max-height:520px)]:text-2xl">Paused</div>
        <div className="grid grid-cols-1 gap-2 [@media(max-height:520px)]:grid-cols-2">
          <button type="button" onClick={lockPointer} className="rounded bg-[#d4913f] py-2.5 text-lg [@media(max-height:520px)]:col-span-2 font-bold uppercase tracking-widest text-[#1b120a] hover:bg-[#e6a453]">
            Resume
          </button>
          <button type="button" onClick={onSettings} className="rounded bg-white/10 py-2 text-base font-semibold uppercase tracking-widest hover:bg-white/15">
            Settings
          </button>
          {isTouchDevice() && (
            <button type="button" onClick={() => setEditingLayout(true)} className="rounded bg-white/10 py-2 text-base font-semibold uppercase tracking-widest hover:bg-white/15">
              Edit controls
            </button>
          )}
          <button type="button" onClick={() => window.location.reload()} className="rounded border border-white/15 py-2 text-base font-semibold uppercase tracking-widest text-[#f4ead8]/80 hover:bg-white/10 hover:text-[#f4ead8]">
            Leave to lobby
          </button>
        </div>
        <LockHint />
      </div>
    </div>
  )
}

/** Start-up lobby (pick mode, bot skill and count, then start). Once the match has begun, Esc shows a pause menu instead. */
export function StartMenu() {
  const [isLocked, setIsLocked] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const over = useMatch((m) => m.over)
  const level = (new URLSearchParams(window.location.search).get('bots') ?? 'normal') as (typeof LEVELS)[number]
  const lobby = lobbyFrom(window.location.search, isTouchDevice() ? 5 : 9)
  const worldReady = useWorldReady()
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
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[radial-gradient(ellipse_at_30%_40%,rgba(40,24,12,0.55),rgba(8,5,3,0.92))] font-ui text-[#f4ead8] backdrop-blur-[3px]">
      <div className="mx-auto grid min-h-full max-w-6xl items-center gap-10 px-6 py-10 md:grid-cols-[1.15fr_0.85fr] md:px-12">
        <div>
          <div className="text-sm uppercase tracking-[0.5em] text-[#d4913f]">Bots · on-chain loot</div>
          <h1 className="mt-2 font-display text-4xl leading-none sm:text-5xl text-[#f1d6a6] [text-shadow:0_4px_24px_rgba(0,0,0,0.6)] md:text-7xl">Dust Deathmatch</h1>
          <p className="mt-3 max-w-md text-lg text-[#f4ead8]/75">A dusty frontier town, hired guns on every corner and a sealed loot crate in every square. Most kills at sundown wins.</p>
          <div className="mt-8 text-xs uppercase tracking-[0.3em] text-[#c9b48f]">Mode</div>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {(Object.keys(MODES) as ModeId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setParam('mode', id)}
                className={`rounded-md border p-3 text-left transition-colors ${id === lobby.mode ? 'border-[#d4913f] bg-[#d4913f]/15' : 'border-white/10 bg-black/35 hover:border-white/30'}`}
              >
                <div className="text-xl font-bold uppercase tracking-wide">{MODES[id].label}</div>
                <div className="text-sm text-[#f4ead8]/65">{MODES[id].blurb}</div>
              </button>
            ))}
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Segment label="Bot skill" options={LEVELS} value={level} onPick={(v) => setParam('bots', v)} />
            <Segment label="Bots" options={BOT_COUNTS} value={lobby.bots as (typeof BOT_COUNTS)[number]} onPick={(v) => setParam('count', String(v))} />
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={lockPointer}
              disabled={!worldReady}
              className="rounded-md bg-[#d4913f] px-10 disabled:cursor-wait disabled:opacity-60 py-3.5 text-2xl font-bold uppercase tracking-[0.2em] text-[#1b120a] shadow-[0_8px_30px_rgba(212,145,63,0.35)] transition-transform hover:-translate-y-0.5 hover:bg-[#e6a453] active:translate-y-0"
            >
              {worldReady ? 'Start match' : 'Loading…'}
            </button>
            <button type="button" onClick={() => setShowSettings(true)} className="rounded-md border border-white/15 px-5 py-3.5 text-lg font-semibold uppercase tracking-widest hover:bg-white/10">
              Settings
            </button>
            {isTouchDevice() && (
              <button type="button" onClick={() => setEditingLayout(true)} className="rounded-md border border-white/15 px-5 py-3.5 text-lg font-semibold uppercase tracking-widest hover:bg-white/10">
                Edit controls
              </button>
            )}
          </div>
          <LockHint />
          {isIosBrowserTab() && (
            <div className="mt-4 rounded-md border border-[#d4913f]/40 bg-[#d4913f]/10 px-4 py-3 text-base text-[#f1d6a6]">
              <b>iPhone full screen:</b> Safari can't hide its bars for web games. Tap <b>Share</b> (the square with the arrow), then{' '}
              <b>Add to Home Screen</b>, and open Dust Deathmatch from the new icon — it runs full screen in landscape.
            </div>
          )}
        </div>
        <div>
          <VaultPanel />
        <div className="rounded-lg border border-white/10 bg-black/45 p-5">
          <div className="mb-3 text-xs uppercase tracking-[0.3em] text-[#c9b48f]">Controls</div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-base">
            {CONTROLS.map(([k, v]) => (
              <Fragment key={k}>
                <dt className="font-semibold text-[#e7c38f]">{k}</dt>
                <dd className="text-[#f4ead8]/80">{v}</dd>
              </Fragment>
            ))}
          </dl>
          <div className="mt-5 border-t border-white/10 pt-3 text-sm text-[#f4ead8]/60">Medkits, bandages and inhalers go in your backpack (you start with 2 medkits and 2 inhalers); armor and helmets apply on pickup.</div>
        </div>
        </div>
      </div>
    </div>
  )
}
