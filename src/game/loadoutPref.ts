import { useSyncExternalStore } from 'react'
import type { BotGunKind } from '../bots/rifleHold'
import type { MaskKind } from '../bots/soldierMasks'
import { DEFAULT_GUNS, GUN_SLOT, type GunId } from '../weapons/loadout'

/**
 * What the player picked in the lobby: the primary gun they start each match with and the face covering their
 * soldier wears on the lobby stage. Saved in this browser (key dust-loadout-v1: { gun, mask }).
 */
export type LoadoutPref = { gun: BotGunKind; mask: MaskKind | null }

/** Guns for slot 0: the ones the lobby soldier can hold. */
export const PRIMARIES: readonly BotGunKind[] = ['rifle', 'm4', 'smg', 'tommy', 'lmg', 'shotgun', 'lever', 'double']
export const OUTFITS: ReadonlyArray<{ id: MaskKind | null; label: string }> = [
  { id: null, label: 'Bare face' },
  { id: 'bandana', label: 'Bandana' },
  { id: 'balaclava', label: 'Balaclava' },
  { id: 'shemagh', label: 'Shemagh' },
  { id: 'skull', label: 'Skull mask' },
  { id: 'gas', label: 'Gas mask' },
]

const KEY = 'dust-loadout-v1'
const DEFAULT_PREF: LoadoutPref = { gun: 'rifle', mask: 'bandana' }

export function sanitizePref(raw: unknown): LoadoutPref {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const gun = PRIMARIES.find((g) => g === r.gun) ?? DEFAULT_PREF.gun
  const mask = r.mask === null ? null : (OUTFITS.find((o) => o.id === r.mask)?.id ?? DEFAULT_PREF.mask)
  return { gun, mask }
}

function load(): LoadoutPref {
  try {
    const text = localStorage.getItem(KEY)
    return sanitizePref(text ? JSON.parse(text) : null)
  } catch {
    return DEFAULT_PREF
  }
}

let state = load()
const listeners = new Set<() => void>()

export const getPref = () => state

export function setPref(patch: Partial<LoadoutPref>): void {
  state = sanitizePref({ ...state, ...patch })
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // private mode: the choice still applies this session
  }
  listeners.forEach((l) => l())
}

export function usePref(): LoadoutPref {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/** The three weapon slots a match starts with: the chosen primary in slot 0, the usual pistol and sniper after it. */
export function startingGuns(pref: LoadoutPref = state): Array<GunId | null> {
  const guns: Array<GunId | null> = [...DEFAULT_GUNS]
  guns[GUN_SLOT[pref.gun as GunId]] = pref.gun as GunId
  return guns
}
