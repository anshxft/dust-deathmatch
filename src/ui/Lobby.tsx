import { useEffect, useState, type ReactNode } from 'react'
import { LobbyHero } from '../scene/LobbyHero'
import { updateSettings, useSettings } from './settings'
import { ChevronIcon, ExitFullscreenIcon, FullscreenIcon, HomeIcon, SettingsIcon, ShieldIcon, SoundOffIcon, SoundOnIcon } from './icons'
import { LeftCards, NameCard } from './LobbyCards'
import { ControlsPanel, LoadoutPanel, PlayPanel, ZamaPanel } from './LobbyPanels'
import { uiSound } from './uiSound'
import { VaultPanel } from './VaultPanel'

type Tab = 'loadout' | 'play' | 'zama' | 'controls'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'loadout', label: 'Loadout' },
  { id: 'play', label: 'Play' },
  { id: 'zama', label: 'Zama' },
  { id: 'controls', label: 'Controls' },
]
const TITLES: Record<Tab, string> = { loadout: 'Loadout', play: 'Play', zama: 'Zama', controls: 'Controls' }
/** The match options live in the URL (changing one reloads the page), so a reload lands back on the Play panel. */
const hasMatchParams = () => ['mode', 'bots', 'count'].some((k) => new URLSearchParams(window.location.search).has(k))
const DEFAULT_VOLUME = 0.8

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid w-11 place-items-center text-ink/70 transition-colors hover:bg-white/10 hover:text-white">
      {children}
    </button>
  )
}

function useFullscreen() {
  const [on, setOn] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {})
  return { on, toggle }
}

function TopBar({ tab, onTab, onSettings }: { tab: Tab | null; onTab: (t: Tab | null) => void; onSettings: () => void }) {
  const fullscreen = useFullscreen()
  const muted = useSettings((s) => s.master) === 0
  return (
    <header className="absolute inset-x-0 top-0 z-20 grid h-11 grid-cols-[1fr_auto_1fr] border-b border-white/10 bg-black/40 backdrop-blur-md">
      <div className="flex items-stretch">
        <IconButton label="Home" onClick={() => onTab(null)}>
          <HomeIcon />
        </IconButton>
        <IconButton label="Settings" onClick={onSettings}>
          <SettingsIcon />
        </IconButton>
        <IconButton label={fullscreen.on ? 'Exit full screen' : 'Full screen'} onClick={fullscreen.toggle}>
          {fullscreen.on ? <ExitFullscreenIcon /> : <FullscreenIcon />}
        </IconButton>
        <IconButton label={muted ? 'Sound on' : 'Sound off'} onClick={() => updateSettings({ master: muted ? DEFAULT_VOLUME : 0 })}>
          {muted ? <SoundOffIcon /> : <SoundOnIcon />}
        </IconButton>
      </div>
      <nav className="flex items-stretch gap-0.5" aria-label="Menu">
        {TABS.map(({ id, label }) =>
          id === 'play' && (tab === null || tab === 'play') ? (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => onTab(tab === id ? null : id)}
              className="btn-primary relative -mb-2 mx-1 animate-[play-pulse_2.6s_ease-in-out_infinite] self-start rounded-t-none px-6 pb-2 pt-[0.55rem] text-2xl leading-none sm:px-10"
            >
              {label}
            </button>
          ) : (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => onTab(tab === id ? null : id)}
              className={`border-b-2 px-2 text-base font-bold uppercase tracking-[0.14em] transition-colors sm:px-4 sm:text-lg ${tab === id ? 'border-accent text-white' : 'border-transparent text-ink/60 hover:text-white'}`}
            >
              {label}
            </button>
          ),
        )}
      </nav>
      <div className="flex items-center justify-end pr-4 font-display text-lg text-[#f1d6a6] max-lg:hidden">Dust Deathmatch</div>
    </header>
  )
}

/** Zama vault and wallet: a one-line card that opens in place, so it never covers the soldier. */
function VaultCard() {
  const [open, setOpen] = useState(false)
  return (
    <section className={`glass shrink-0 self-end overflow-hidden ${open ? 'w-full' : ''}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-base font-bold uppercase tracking-wide hover:bg-white/5">
        <ShieldIcon size={18} className="text-accent" />
        <span className="flex-1 pr-2">Zama vault</span>
        <ChevronIcon open={open} size={18} className="text-white/60" />
      </button>
      {open && (
        <div className="max-h-[48vh] overflow-y-auto px-2 pb-2">
          <VaultPanel />
        </div>
      )}
    </section>
  )
}

/**
 * Start-up lobby: the soldier on stage in the middle (scene/LobbyHero.tsx) over the blurred town (App.tsx), a thin
 * top bar, news and missions on the left, the vault and the open menu panel on the right.
 */
export function Lobby({ onStart, onSettings, hint }: { onStart: () => void; onSettings: () => void; hint: ReactNode }) {
  const [tab, setTab] = useState<Tab | null>(() => (hasMatchParams() ? 'play' : null))
  // the town behind drifts against the mouse (App.tsx reads these)
  useEffect(() => {
    const root = document.documentElement
    const move = (e: PointerEvent) => {
      root.style.setProperty('--mx', String((e.clientX / window.innerWidth) * 2 - 1))
      root.style.setProperty('--my', String((e.clientY / window.innerHeight) * 2 - 1))
    }
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('pointermove', move)
      root.style.removeProperty('--mx')
      root.style.removeProperty('--my')
    }
  }, [])
  return (
    <div {...uiSound} className="absolute inset-0 overflow-hidden font-ui text-ink [scrollbar-color:#ffffff33_transparent] [scrollbar-width:thin]">
      <LobbyHero />
      <TopBar tab={tab} onTab={setTab} onSettings={onSettings} />
      <div className="absolute inset-x-0 bottom-0 top-11 grid grid-rows-[minmax(0,1fr)] gap-3 p-3 md:grid-cols-[minmax(220px,280px)_1fr_minmax(240px,300px)] lg:p-5">
        <div className="hidden md:contents">
          <LeftCards onOpenLoadout={() => setTab('loadout')} />
        </div>
        <aside className="flex min-h-0 flex-col gap-2.5 max-md:absolute max-md:inset-x-2 max-md:bottom-2 max-md:max-h-[62%] md:col-start-3 md:row-start-1">
          <VaultCard />
          {tab && (
            <section key={tab} className="glass min-h-0 animate-[lobby-drift_0.25s_ease-out_both] overflow-y-auto p-3">
              <h2 className="mb-3 text-2xl font-bold uppercase tracking-wide">{TITLES[tab]}</h2>
              {tab === 'play' && <PlayPanel onStart={onStart} hint={hint} />}
              {tab === 'loadout' && <LoadoutPanel />}
              {tab === 'zama' && <ZamaPanel />}
              {tab === 'controls' && <ControlsPanel />}
            </section>
          )}
        </aside>
      </div>
      <div className={`absolute bottom-2 left-1/2 -translate-x-1/2 ${tab ? 'max-lg:hidden' : ''}`}>
        <NameCard />
      </div>
    </div>
  )
}
