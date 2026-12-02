import { useSyncExternalStore } from 'react'

export type QualitySetting = 'auto' | 'high' | 'medium' | 'low'

export type Settings = {
  /** multiplier on the base mouse sensitivity */
  sensitivity: number
  master: number
  sfx: number
  quality: QualitySetting
  crosshairColor: string
  crosshairSize: number
}

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1,
  master: 0.8,
  sfx: 1,
  quality: 'auto',
  crosshairColor: '#f4ead8',
  crosshairSize: 8,
}

export const STORAGE_KEY = 'dust-settings-v1'

const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

/** Accepts anything (e.g. parsed localStorage) and returns valid settings. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Settings, unknown>>
  const d = DEFAULT_SETTINGS
  return {
    sensitivity: clamp(r.sensitivity, 0.2, 3, d.sensitivity),
    master: clamp(r.master, 0, 1, d.master),
    sfx: clamp(r.sfx, 0, 1, d.sfx),
    quality: r.quality === 'high' || r.quality === 'medium' || r.quality === 'low' || r.quality === 'auto' ? r.quality : d.quality,
    crosshairColor: typeof r.crosshairColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.crosshairColor) ? r.crosshairColor : d.crosshairColor,
    crosshairSize: clamp(r.crosshairSize, 4, 20, d.crosshairSize),
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const storage = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function loadSettings(store: Store | null = storage()): Settings {
  try {
    const text = store?.getItem(STORAGE_KEY)
    return sanitize(text ? JSON.parse(text) : null)
  } catch {
    return DEFAULT_SETTINGS
  }
}

let state = loadSettings()
const listeners = new Set<() => void>()

export function updateSettings(patch: Partial<Settings>, store: Store | null = storage()): Settings {
  state = sanitize({ ...state, ...patch })
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // private mode / quota: settings still apply for this session
  }
  listeners.forEach((l) => l())
  return state
}

export function getSettings(): Settings {
  return state
}

export function useSettings<T>(select: (s: Settings) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state),
  )
}
