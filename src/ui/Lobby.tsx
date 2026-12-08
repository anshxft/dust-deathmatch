import { Fragment, useState, type ReactNode } from 'react'
import { addressUrl } from '../chain/api'
import { BOT_COUNTS, lobbyFrom, MODES, type ModeId } from '../game/lobbyConfig'
import { useWorldReady } from '../game/worldReady'
import { isIosBrowserTab, isTouchDevice } from '../input/touch'
import { setEditingLayout } from '../input/touchLayout'
import { VaultPanel } from './VaultPanel'

const LEVELS = ['easy', 'normal', 'pro'] as const
const TABS = ['play', 'zama', 'controls'] as const
type Tab = (typeof TABS)[number]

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

// as published in README.md and enforced by DustLoot.sol (roll r uniform in [0, 128))
const CRATE_ODDS: Array<[string, string]> = [
  ['Common', '50%'],
  ['Armor', '25%'],
  ['Rare', '18.75%'],
  ['Legendary', '6.25%'],
]
const CONTRACTS: Array<[string, string]> = [
  ['DustLoot (match crates, bounty)', '0x1ab0c71FcA20A7a12b75e31576Af99A615f7A219'],
  ['DustVault v2 (coins, vault crates)', '0x2E3CE9a96d38E46304E817A4aF5f27960Af12a17'],
]

const card = 'rounded-lg border border-white/10 bg-[#140e09]/85 p-4'
const quietButton = 'rounded-md border border-white/15 px-3 py-2 text-base font-semibold uppercase tracking-wider hover:bg-white/10'

function setParam(key: string, value: string) {
  const params = new URLSearchParams(window.location.search)
  params.set(key, value)
  window.location.search = params.toString()
}

function Segment<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly T[]; value: T; onPick: (v: T) => void }) {
  return (
    <div>
      <div className="mb-1 text-sm text-[#c9b48f]">{label}</div>
      <div className="flex gap-1 rounded-md bg-black/40 p-1">
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            aria-pressed={o === value}
            onClick={() => onPick(o)}
            className={`flex-1 rounded px-2 py-1 text-base font-semibold uppercase tracking-wider transition-colors ${o === value ? 'bg-[#d4913f] text-[#1b120a]' : 'text-[#f4ead8]/80 hover:bg-white/10'}`}
          >
            {String(o)}
          </button>
        ))}
      </div>
    </div>
  )
}

function PlayPanel({ onStart, hint }: { onStart: () => void; hint: ReactNode }) {
  const level = (new URLSearchParams(window.location.search).get('bots') ?? 'normal') as (typeof LEVELS)[number]
  const lobby = lobbyFrom(window.location.search, isTouchDevice() ? 5 : 9)
  const worldReady = useWorldReady()
  return (
    <div className={card}>
      <div className="grid gap-1.5">
        {(Object.keys(MODES) as ModeId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === lobby.mode}
            onClick={() => setParam('mode', id)}
            className={`rounded-md border-l-4 px-3 py-1.5 text-left transition-colors ${id === lobby.mode ? 'border-[#d4913f] bg-[#d4913f]/20' : 'border-transparent bg-black/35 hover:bg-white/10'}`}
          >
            <div className="text-xl font-bold uppercase leading-tight tracking-wide">{MODES[id].label}</div>
            <div className="text-sm text-[#f4ead8]/65">{MODES[id].blurb}</div>
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-3">
        <Segment label="Bot skill" options={LEVELS} value={level} onPick={(v) => setParam('bots', v)} />
        <Segment label="Bots" options={BOT_COUNTS} value={lobby.bots as (typeof BOT_COUNTS)[number]} onPick={(v) => setParam('count', String(v))} />
      </div>
      {/* stays in view on short (landscape phone) screens while the options above scroll */}
      <div className="sticky bottom-0 -mx-4 -mb-4 mt-3 bg-[#140e09] px-4 pb-4 pt-2">
        <button
          type="button"
          onClick={onStart}
          disabled={!worldReady}
          className="w-full rounded-md bg-[#d4913f] py-3 text-2xl font-bold uppercase tracking-[0.2em] text-[#1b120a] shadow-[0_8px_30px_rgba(212,145,63,0.35)] hover:bg-[#e6a453] disabled:cursor-wait disabled:opacity-60"
        >
          {worldReady ? 'Start match' : 'Loading…'}
        </button>
        {isTouchDevice() && (
          <button type="button" onClick={() => setEditingLayout(true)} className={`${quietButton} mt-2 w-full`}>
            Edit controls
          </button>
        )}
        {hint}
      </div>
      {isIosBrowserTab() && (
        <div className="mt-6 rounded-md border border-[#d4913f]/40 bg-[#d4913f]/10 px-3 py-2 text-sm text-[#f1d6a6]">
          <b>iPhone full screen:</b> tap <b>Share</b>, then <b>Add to Home Screen</b>, and open Dust Deathmatch from the new icon.
        </div>
      )}
    </div>
  )
}

function ZamaPanel() {
  return (
    <div className={card}>
      <h2 className="text-xl font-bold text-[#ffd208]">Sealed with Zama FHE</h2>
      <p className="mt-1 text-base text-[#f4ead8]/80">
        Crate contents and the bounty target are drawn on Sepolia with FHE randomness and stay encrypted while you play. Nobody can read them, not even the game server.
      </p>
      <dl className="mt-3 space-y-2 text-base">
        <div>
          <dt className="font-semibold text-[#e7c38f]">Mystery crates</dt>
          <dd className="text-[#f4ead8]/70">A crate's roll can be decrypted only once it is opened.</dd>
        </div>
        <div>
          <dt className="font-semibold text-[#e7c38f]">Secret bounty</dt>
          <dd className="text-[#f4ead8]/70">One player is marked each round. Revealed after the match.</dd>
        </div>
        <div>
          <dt className="font-semibold text-[#e7c38f]">Vault coins</dt>
          <dd className="text-[#f4ead8]/70">Only your own key can decrypt your balance.</dd>
        </div>
      </dl>
      <h3 className="mt-4 text-base font-semibold text-[#e7c38f]">Match crate odds</h3>
      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-y-0.5 text-base tabular-nums">
        {CRATE_ODDS.map(([tier, chance]) => (
          <Fragment key={tier}>
            <dt className="text-[#f4ead8]/80">{tier}</dt>
            <dd>{chance}</dd>
          </Fragment>
        ))}
      </dl>
      <h3 className="mt-4 text-base font-semibold text-[#e7c38f]">Check it yourself</h3>
      <ul className="mt-1 space-y-1 text-base">
        {CONTRACTS.map(([name, address]) => (
          <li key={address}>
            <a href={addressUrl(address)} target="_blank" rel="noopener noreferrer" className="text-[#ffd208] underline">
              {name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ControlsPanel() {
  return (
    <div className={card}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-base">
        {CONTROLS.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="font-semibold text-[#e7c38f]">{k}</dt>
            <dd className="text-[#f4ead8]/80">{v}</dd>
          </Fragment>
        ))}
      </dl>
      <div className="mt-4 border-t border-white/10 pt-3 text-sm text-[#f4ead8]/60">Medkits, bandages and inhalers go in your backpack (you start with 2 medkits and 2 inhalers); armor and helmets apply on pickup.</div>
    </div>
  )
}

/**
 * Start-up lobby: a top bar, match setup (or Zama / controls) on the left, the player's vault on the right and the
 * middle left clear for the squad standing in town (scene/LobbySquad.tsx).
 */
export function Lobby({ onStart, onSettings, hint }: { onStart: () => void; onSettings: () => void; hint: ReactNode }) {
  const [tab, setTab] = useState<Tab>('play')
  return (
    <div className="absolute inset-0 flex flex-col [scrollbar-color:#ffffff33_transparent] [scrollbar-width:thin] bg-[linear-gradient(90deg,rgba(10,6,3,0.7),transparent_34%,transparent_66%,rgba(10,6,3,0.7))] font-ui text-[#f4ead8]">
      <header className="flex flex-wrap items-center justify-between gap-x-6 border-b border-white/10 bg-[#0d0906]/90 px-4 md:px-6">
        <h1 className="py-2 font-display text-2xl text-[#f1d6a6] md:text-3xl">Dust Deathmatch</h1>
        <nav className="flex items-stretch gap-1">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={`border-b-[3px] px-3 py-3 text-lg font-bold uppercase tracking-[0.15em] transition-colors md:px-5 ${tab === t ? 'border-[#d4913f] text-white' : 'border-transparent text-[#f4ead8]/60 hover:text-white'}`}
            >
              {t}
            </button>
          ))}
          <button type="button" onClick={onSettings} className="border-b-[3px] border-transparent px-3 py-3 text-lg font-bold uppercase tracking-[0.15em] text-[#f4ead8]/60 hover:text-white md:px-5">
            Settings
          </button>
        </nav>
      </header>
      <div className="grid min-h-0 flex-1 auto-rows-max gap-3 overflow-y-auto p-3 md:auto-rows-fr md:grid-cols-[270px_1fr_300px] md:overflow-hidden lg:grid-cols-[320px_1fr_340px] lg:p-5">
        <section className="min-h-0 md:overflow-y-auto">
          {tab === 'play' && <PlayPanel onStart={onStart} hint={hint} />}
          {tab === 'zama' && <ZamaPanel />}
          {tab === 'controls' && <ControlsPanel />}
        </section>
        <div className="hidden md:block" />
        <aside className="min-h-0 md:overflow-y-auto">
          <VaultPanel />
          {tab !== 'zama' && (
            <button type="button" onClick={() => setTab('zama')} className={`${card} block w-full text-left hover:border-[#ffd208]/50`}>
              <span className="block text-lg font-bold text-[#ffd208]">Sealed with Zama FHE</span>
              <span className="block text-sm text-[#f4ead8]/70">See what stays encrypted during a match, the crate odds and the contracts.</span>
            </button>
          )}
        </aside>
      </div>
    </div>
  )
}
