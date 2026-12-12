import { Fragment, type ReactNode } from 'react'
import { useChain } from '../chain/chainStore'
import { ChainStatus } from './ChainStatus'
import { MissionList } from './Missions'
import { FriendsPanel } from './FriendsPanel'
import { useNet } from '../net/netStore'
import { addressUrl } from '../chain/api'
import { setLobby, useLobby } from '../game/boot'
import { BOT_COUNTS, BOT_LEVELS, MODES, type ModeId } from '../game/lobbyConfig'
import { OUTFITS, PRIMARIES, setPref, usePref } from '../game/loadoutPref'
import { useWorldReady } from '../game/worldReady'
import { isIosBrowserTab, isTouchDevice } from '../input/touch'
import { setEditingLayout } from '../input/touchLayout'
import { GUNS, type GunId } from '../weapons/loadout'
import { ChevronIcon, LockIcon, UnlockIcon } from './icons'
import { loadPickedMap, MAP, MAPS, pickMap, usePickedMap, type MapId } from '../map/theme'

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
  ['DustArena (sealed crates, rewards)', '0x014da3D94f7ea8f0CeA52eb8F4F432D413Cf408F'],
  ['DustCoin (ERC-7984 reward coin)', '0xB677b2847563E5B79dF8025B3712E86aCc5191eC'],
  ['BlackMarket (sealed offers)', '0x2a7Fd86D0b92d3201756E943d5CC3B2387fd7456'],
]

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mb-1 text-base font-semibold uppercase tracking-[0.14em] text-ink/90">{children}</h3>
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
            className={`tap flex-1 rounded px-2 py-1 text-base font-semibold uppercase tracking-wider transition-colors ${o === value ? 'bg-accent text-on-accent' : 'text-ink/80 hover:bg-white/10'}`}
          >
            {String(o)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The two maps as picture cards. Picking one reloads nothing: the other map loads when the match is started. */
function MapPicker() {
  const picked = usePickedMap()
  return (
    <div>
      <Heading>Map</Heading>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(MAPS) as MapId[]).map((id) => {
          const on = id === picked
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => pickMap(id)}
              className={`group relative aspect-[16/10] short:aspect-[2/1] overflow-hidden rounded-[3px] border-2 text-left transition-colors ${on ? 'border-accent' : 'border-white/10 hover:border-white/50'}`}
            >
              <img src={MAPS[id].image} alt="" className={`absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-110 ${on ? '' : 'brightness-[0.6] group-hover:brightness-90'}`} />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pb-1 pt-5 text-lg font-bold uppercase leading-tight tracking-wide text-white short:text-sm">{MAPS[id].name}</span>
              {on && <span className="absolute left-0 top-0 bg-accent px-1.5 text-sm font-bold uppercase tracking-wider text-on-accent">Selected</span>}
            </button>
          )
        })}
      </div>
      <p className="mt-1 text-base text-ink/75 short:hidden">{MAPS[picked].blurb}</p>
      {picked !== MAP && <p className="mt-0.5 text-sm text-accent">Loads when you start the match</p>}
    </div>
  )
}

export function PlayPanel({ onStart, hint }: { onStart: () => void; hint: ReactNode }) {
  // mode, skill and count apply in place (game/boot.ts); only another map needs a load, done once on Start
  const lobby = useLobby()
  const picked = usePickedMap()
  const worldReady = useWorldReady()
  // a match started before the server answers is never recorded, so the button says so
  const live = useChain((s) => s.mode === 'online')
  const inRoom = useNet((n) => n.status === 'joined')
  return (
    <div className="stagger grid gap-2.5 short:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] short:items-start short:gap-x-3 short:gap-y-2">
      <MapPicker />
      <div className="grid grid-cols-2 gap-1.5 short:grid-cols-3 short:gap-1">
        <div className="col-span-2 short:col-span-3">
          <Heading>Mode</Heading>
        </div>
        {(Object.keys(MODES) as ModeId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === lobby.mode}
            onClick={() => setLobby({ mode: id })}
            className={`tap flex flex-col justify-center rounded-[3px] border px-2.5 py-1.5 text-left transition-colors short:items-center short:px-1 short:py-1 short:text-center ${id === lobby.mode ? 'border-accent bg-accent/20' : 'border-transparent bg-black/35 hover:bg-white/10'}`}
          >
            <span className="text-lg font-bold uppercase leading-tight tracking-wide short:text-base short:tracking-normal">{MODES[id].label}</span>
            <span className="text-sm leading-tight text-ink/75 short:text-xs">
              {MODES[id].blurb}
            </span>
          </button>
        ))}
      </div>
      {lobby.mode === 'friends' ? (
        <div className="short:col-span-2">
          <FriendsPanel />
        </div>
      ) : (
        <div className="grid gap-3 short:contents">
          <Segment label="Bot skill" options={BOT_LEVELS} value={lobby.level} onPick={(v) => setLobby({ level: v })} />
          <Segment label="Bots" options={BOT_COUNTS} value={lobby.bots as (typeof BOT_COUNTS)[number]} onPick={(v) => setLobby({ bots: v })} />
        </div>
      )}
      <div className="short:col-span-2">
        <MissionList />
      </div>
      <div className="sticky -bottom-3 z-10 -mx-3 -mb-3 border-t border-white/10 bg-on-accent p-3 short:col-span-2 short:-bottom-2 short:-mx-2 short:-mb-2 short:flex short:flex-wrap short:gap-2 short:p-2 shadow-[0_-10px_16px_-6px_rgba(0,0,0,0.7)]">
        {lobby.mode !== 'friends' && <ChainStatus />}
        <button type="button" onClick={() => loadPickedMap() || onStart()} disabled={!worldReady || (lobby.mode === 'friends' && picked === MAP && !inRoom)} className="btn-primary w-full py-3 text-2xl tracking-[0.2em] short:w-auto short:flex-1 short:py-2 short:text-xl">
          {!worldReady ? 'Loading' : picked !== MAP ? `Load ${MAPS[picked].name}` : lobby.mode === 'friends' ? (inRoom ? 'Start match' : 'Join a room first') : live ? 'Start match' : 'Start practice'}
        </button>
        {isTouchDevice() && (
          <button type="button" onClick={() => setEditingLayout(true)} className="btn-quiet mt-2 w-full px-3 py-2 text-base short:mt-0 short:w-auto">
            Edit controls
          </button>
        )}
        {hint}
      </div>
      {isIosBrowserTab() && (
        <div className="rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-sm text-ink">
          <b>iPhone full screen:</b> tap <b>Share</b>, then <b>Add to Home Screen</b>, and open Cipher Gulch from the new icon.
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
        <div className="stagger grid gap-1.5">
          {PRIMARIES.map((g) => {
            const spec = specOf(g)
            return (
              <button
                key={g}
                type="button"
                aria-pressed={pref.gun === g}
                onClick={() => setPref({ gun: g })}
                className={`rounded-[3px] border px-3 py-2 text-left transition-colors ${pref.gun === g ? 'border-accent bg-accent/20' : 'border-transparent bg-black/35 hover:bg-white/10'}`}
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
              className={`tap rounded-[3px] px-3 py-2 text-left text-base font-semibold uppercase tracking-wide transition-colors ${pref.mask === o.id ? 'bg-accent text-on-accent' : 'bg-black/35 hover:bg-white/10'}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** One collapsible block of the Zama panel (native details: keyboard and screen reader friendly). */
function Fold({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-t border-white/10 py-1.5 first:border-t-0">
      <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-base font-semibold text-ink marker:hidden [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronIcon open={false} size={16} className="text-white/50 transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-1 text-base text-ink/75">{children}</div>
    </details>
  )
}

const FLOW = [
  { title: 'Locked', body: 'Numbers are drawn or sent already encrypted' },
  { title: 'Used locked', body: 'Contracts add and compare them without opening' },
  { title: 'Yours', body: 'Only the allowed key can open the result' },
]

/** The whole idea in one picture: three stops, filled in order when the panel opens. */
function ZamaFlow() {
  return (
    <ol className="mb-3 grid grid-cols-3 text-center">
      {FLOW.map((s, i) => (
        <li key={s.title} className="relative animate-[rise_0.4s_var(--ease-out)_backwards] px-1" style={{ animationDelay: `${i * 220}ms` }}>
          {i > 0 && (
            <span aria-hidden className="absolute right-[calc(50%+1.25rem)] top-[1.1rem] h-0.5 w-[calc(100%-2.5rem)] origin-left animate-[fill_0.3s_ease-out_backwards] bg-fhe" style={{ animationDelay: `${i * 220}ms` }} />
          )}
          <span className="mx-auto grid h-9 w-9 place-items-center rounded-full border border-fhe/60 bg-fhe/10 text-fhe">{i === 2 ? <UnlockIcon size={18} /> : <LockIcon size={18} />}</span>
          <span className="mt-1 block text-sm font-bold uppercase leading-tight tracking-wide text-ink">{s.title}</span>
          <span className="block text-xs leading-snug text-white/60">{s.body}</span>
        </li>
      ))}
    </ol>
  )
}

export function ZamaPanel() {
  return (
    <div className="text-base">
      <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-fhe">Built with Zama FHEVM</p>
      <ZamaFlow />
      <p className="text-lg font-bold text-ink">Why is everything locked?</p>
      <ul className="mt-1 space-y-1 text-ink/80">
        <li>Without encryption, every player could see what is inside a crate before opening it.</li>
        <li>Without encryption, everyone would know who the bounty is and hunt them at once.</li>
        <li>Without encryption, anyone could read how many coins you have.</li>
      </ul>
      <div className="mt-2">
        <Fold title="Crates">Drawn with Zama's on-chain randomness. Only you can open the result during the match, and anyone can verify it afterwards.</Fold>
        <Fold title="Bounty">One player is marked each round, revealed after the match. Each kill you made on the mark pays 10 to 25 sealed GULCH.</Fold>
        <Fold title="Coins">Only your own key can decrypt your balance. The leaderboard shows kills, never coins.</Fold>
        <Fold title="Black market">Your offer is encrypted before it leaves your browser. The contract compares it with a locked price; only sold or not sold goes public.</Fold>
        <Fold title="Odds">
          <dl className="grid grid-cols-[1fr_auto] gap-y-0.5 tabular-nums">
            {CRATE_ODDS.map(([tier, chance]) => (
              <Fragment key={tier}>
                <dt>{tier}</dt>
                <dd>{chance}</dd>
              </Fragment>
            ))}
          </dl>
        </Fold>
        <Fold title="Contracts">
          <ul className="space-y-1">
            {CONTRACTS.map(([name, address]) => (
              <li key={address}>
                <a href={addressUrl(address)} target="_blank" rel="noopener noreferrer" className="text-fhe underline">
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </Fold>
      </div>
    </div>
  )
}

export function ControlsPanel() {
  return (
    <div>
      <dl className="stagger grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-base">
        {CONTROLS.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="font-semibold text-ink">{k}</dt>
            <dd className="text-ink/80">{v}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="mt-4 border-t border-white/10 pt-3 text-sm text-white/55">Medkits, bandages and inhalers go in your backpack (you start with 2 medkits and 2 inhalers). Armor and helmets apply on pickup.</p>
    </div>
  )
}
