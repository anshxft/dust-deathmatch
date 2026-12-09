import { Fragment, type ReactNode } from 'react'
import { addressUrl } from '../chain/api'
import { BOT_COUNTS, lobbyFrom, MODES, type ModeId } from '../game/lobbyConfig'
import { OUTFITS, PRIMARIES, setPref, usePref } from '../game/loadoutPref'
import { useWorldReady } from '../game/worldReady'
import { isIosBrowserTab, isTouchDevice } from '../input/touch'
import { setEditingLayout } from '../input/touchLayout'
import { GUNS, type GunId } from '../weapons/loadout'

const LEVELS = ['easy', 'normal', 'pro'] as const

const CONTROLS: Array<[string, string]> = [
  ['W A S D', 'Move'],
  ['Shift', 'Sprint'],
  ['Alt', 'Walk quietly'],
  ['C or Ctrl', 'Crouch (toggle or hold)'],
  ['Z', 'Lie prone'],
  ['Space', 'Jump, climb through a window'],
  ['Q / E', 'Lean to peek'],
  ['Mouse 1 / 2', 'Shoot / aim'],
  ['R', 'Reload'],
  ['1 to 5, wheel', 'Guns, grenades, knife'],
  ['G', 'Next grenade'],
  ['6 / 7 / 8', 'Medkit, bandage, inhaler'],
  ['F', 'Pick up gun or scope, open crate or door'],
  ['X', 'Drop gun'],
  ['Tab', 'Scoreboard'],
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

function setParam(key: string, value: string) {
  const params = new URLSearchParams(window.location.search)
  params.set(key, value)
  window.location.search = params.toString()
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mb-1.5 text-base font-semibold uppercase tracking-[0.14em] text-ink/90">{children}</h3>
}

function Segment<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly T[]; value: T; onPick: (v: T) => void }) {
  return (
    <div>
      <Heading>{label}</Heading>
      <div className="flex gap-1 rounded-md bg-black/40 p-1">
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            aria-pressed={o === value}
            onClick={() => onPick(o)}
            className={`flex-1 rounded px-2 py-1 text-base font-semibold uppercase tracking-wider transition-colors ${o === value ? 'bg-accent text-[#1b120a]' : 'text-ink/80 hover:bg-white/10'}`}
          >
            {String(o)}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PlayPanel({ onStart, hint }: { onStart: () => void; hint: ReactNode }) {
  const level = (new URLSearchParams(window.location.search).get('bots') ?? 'normal') as (typeof LEVELS)[number]
  const lobby = lobbyFrom(window.location.search, isTouchDevice() ? 5 : 9)
  const worldReady = useWorldReady()
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Heading>Mode</Heading>
        {(Object.keys(MODES) as ModeId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === lobby.mode}
            onClick={() => setParam('mode', id)}
            className={`flex items-baseline justify-between rounded-md border-l-4 px-3 py-2 text-left transition-colors ${id === lobby.mode ? 'border-accent bg-accent/20' : 'border-transparent bg-black/35 hover:bg-white/10'}`}
          >
            <span className="text-xl font-bold uppercase tracking-wide">{MODES[id].label}</span>
            <span className="text-base text-ink/85">
              {MODES[id].sec / 60} min, first to {MODES[id].kills}
            </span>
          </button>
        ))}
      </div>
      <Segment label="Bot skill" options={LEVELS} value={level} onPick={(v) => setParam('bots', v)} />
      <Segment label="Bots" options={BOT_COUNTS} value={lobby.bots as (typeof BOT_COUNTS)[number]} onPick={(v) => setParam('count', String(v))} />
      <div>
        <button type="button" onClick={onStart} disabled={!worldReady} className="btn-primary w-full py-3 text-2xl tracking-[0.2em]">
          {worldReady ? 'Start match' : 'Loading'}
        </button>
        {isTouchDevice() && (
          <button type="button" onClick={() => setEditingLayout(true)} className="btn-quiet mt-2 w-full px-3 py-2 text-base">
            Edit controls
          </button>
        )}
        {hint}
      </div>
      {isIosBrowserTab() && (
        <div className="rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-sm text-[#f1d6a6]">
          <b>iPhone full screen:</b> tap <b>Share</b>, then <b>Add to Home Screen</b>, and open Dust Deathmatch from the new icon.
        </div>
      )}
    </div>
  )
}

/** One labelled stat: name, a bar filled against the best gun, and the real number. */
function Bar({ label, value, max, unit = '' }: { label: string; value: number; max: number; unit?: string }) {
  return (
    <div className="flex items-center gap-2 text-base text-ink/90">
      <span className="w-20">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded bg-white/10">
        <div className="h-full rounded bg-accent" style={{ width: `${Math.max(6, (value / max) * 100)}%` }} />
      </div>
      <span className="w-16 text-right font-semibold tabular-nums text-ink">
        {value}
        {unit}
      </span>
    </div>
  )
}

const specOf = (id: string) => GUNS[id as GunId].spec
const damageOf = (id: string) => specOf(id).baseDamage
const MAX = {
  dmg: Math.max(...PRIMARIES.map(damageOf)),
  rpm: Math.max(...PRIMARIES.map((g) => specOf(g).rpm)),
  mag: Math.max(...PRIMARIES.map((g) => specOf(g).magSize)),
}

export function LoadoutPanel() {
  const pref = usePref()
  return (
    <div className="grid gap-4">
      <div>
        <Heading>Primary weapon</Heading>
        <div className="grid gap-1.5">
          {PRIMARIES.map((g) => {
            const spec = specOf(g)
            return (
              <button
                key={g}
                type="button"
                aria-pressed={pref.gun === g}
                onClick={() => setPref({ gun: g })}
                className={`rounded-md border-l-4 px-3 py-2 text-left transition-colors ${pref.gun === g ? 'border-accent bg-accent/20' : 'border-transparent bg-black/35 hover:bg-white/10'}`}
              >
                <div className="text-lg font-bold uppercase leading-tight tracking-wide">{GUNS[g as GunId].name}</div>
                <div className="mt-1 grid gap-0.5">
                  <Bar label="Damage" value={spec.baseDamage} max={MAX.dmg} />
                  <Bar label="Rate" value={spec.rpm} max={MAX.rpm} unit="/min" />
                  <Bar label="Magazine" value={spec.magSize} max={MAX.mag} />
                </div>
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-sm text-white/50">You still carry the pistol and sniper. Guns you pick up in the match replace this one.</p>
      </div>
      <div>
        <Heading>Outfit</Heading>
        <div className="grid grid-cols-2 gap-1.5">
          {OUTFITS.map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={pref.mask === o.id}
              onClick={() => setPref({ mask: o.id })}
              className={`rounded-md px-3 py-2 text-left text-base font-semibold uppercase tracking-wide transition-colors ${pref.mask === o.id ? 'bg-accent text-[#1b120a]' : 'bg-black/35 hover:bg-white/10'}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ZamaPanel() {
  return (
    <div className="text-base">
      <h2 className="text-xl font-bold text-[#ffd208]">Sealed with Zama FHE</h2>
      <p className="mt-1 text-ink/80">Crate contents and the bounty target are drawn on Sepolia with FHE randomness and stay encrypted while you play. Nobody can read them, not even the game server.</p>
      <dl className="mt-3 space-y-2">
        <div>
          <dt className="font-semibold text-[#e7c38f]">Mystery crates</dt>
          <dd className="text-ink/70">A crate's roll can be decrypted only once it is opened.</dd>
        </div>
        <div>
          <dt className="font-semibold text-[#e7c38f]">Secret bounty</dt>
          <dd className="text-ink/70">One player is marked each round. Revealed after the match.</dd>
        </div>
        <div>
          <dt className="font-semibold text-[#e7c38f]">Vault coins</dt>
          <dd className="text-ink/70">Only your own key can decrypt your balance.</dd>
        </div>
      </dl>
      <h3 className="mt-4 font-semibold text-[#e7c38f]">Match crate odds</h3>
      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-y-0.5 tabular-nums">
        {CRATE_ODDS.map(([tier, chance]) => (
          <Fragment key={tier}>
            <dt className="text-ink/80">{tier}</dt>
            <dd>{chance}</dd>
          </Fragment>
        ))}
      </dl>
      <h3 className="mt-4 font-semibold text-[#e7c38f]">Check it yourself</h3>
      <ul className="mt-1 space-y-1">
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

export function ControlsPanel() {
  return (
    <div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-base">
        {CONTROLS.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="font-semibold text-[#e7c38f]">{k}</dt>
            <dd className="text-ink/80">{v}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="mt-4 border-t border-white/10 pt-3 text-sm text-white/55">Medkits, bandages and inhalers go in your backpack (you start with 2 medkits and 2 inhalers). Armor and helmets apply on pickup.</p>
    </div>
  )
}
