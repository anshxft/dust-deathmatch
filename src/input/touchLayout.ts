import { useSyncExternalStore } from 'react'

/** On-screen control ids the player can move and resize. */
export const CONTROL_IDS = ['stick', 'leftFire', 'fire', 'aim', 'jump', 'crouch', 'reload', 'use', 'pause', 'hotbar', 'prone', 'sprint', 'leanL', 'leanR', 'bag', 'drop'] as const
export type ControlId = (typeof CONTROL_IDS)[number]

/** Centre of each control in % of the screen, plus a size multiplier. */
export type ControlPlace = { x: number; y: number; s: number }
export type TouchLayout = Record<ControlId, ControlPlace>

export const DEFAULT_LAYOUT: TouchLayout = {
  stick: { x: 13, y: 73, s: 1 },
  leftFire: { x: 6, y: 45, s: 1 },
  fire: { x: 91, y: 81, s: 1 },
  aim: { x: 84, y: 62, s: 1 },
  jump: { x: 94.5, y: 60, s: 1 },
  crouch: { x: 82, y: 87, s: 1 },
  reload: { x: 75.5, y: 76, s: 1 },
  use: { x: 74.5, y: 18, s: 1 },
  pause: { x: 80.5, y: 18, s: 1 },
  hotbar: { x: 50, y: 92, s: 1 },
  prone: { x: 94.5, y: 87, s: 1 },
  sprint: { x: 13, y: 47, s: 1 },
  leanL: { x: 69, y: 45, s: 1 },
  leanR: { x: 76.5, y: 45, s: 1 },
  bag: { x: 6, y: 26, s: 1 },
  drop: { x: 68, y: 76, s: 1 },
}

export const SIZE_RANGE: [number, number] = [0.6, 1.8]
/**
 * Highest a control may sit (% from the top). On iPhone in landscape, Safari takes any tap in the top strip
 * to bring its address bar back and never passes it to the page, so a pause button up there never fires.
 */
export const TOP_SAFE = 14
const KEY = 'dust-touch-layout-v1'

const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

/** Accepts anything (e.g. parsed localStorage) and returns a complete, on-screen layout. */
export function sanitizeLayout(raw: unknown): TouchLayout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<ControlId, Partial<ControlPlace>>>
  const out = {} as TouchLayout
  for (const id of CONTROL_IDS) {
    const d = DEFAULT_LAYOUT[id]
    const p = r[id] ?? {}
    out[id] = { x: clamp(p.x, 2, 98, d.x), y: clamp(p.y, TOP_SAFE, 98, d.y), s: clamp(p.s, SIZE_RANGE[0], SIZE_RANGE[1], d.s) }
  }
  return out
}

function load(): TouchLayout {
  try {
    const text = window.localStorage.getItem(KEY)
    return sanitizeLayout(text ? JSON.parse(text) : null)
  } catch {
    return DEFAULT_LAYOUT
  }
}

let layout: TouchLayout = typeof window === 'undefined' ? DEFAULT_LAYOUT : load()
let editing = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function getLayout(): TouchLayout {
  return layout
}

/** Move or resize one control (kept on screen). Saved immediately. */
export function placeControl(id: ControlId, patch: Partial<ControlPlace>): void {
  layout = sanitizeLayout({ ...layout, [id]: { ...layout[id], ...patch } })
  try {
    window.localStorage.setItem(KEY, JSON.stringify(layout))
  } catch {
    // storage blocked (private mode): the layout still applies for this session
  }
  emit()
}

export function resetLayout(): void {
  layout = DEFAULT_LAYOUT
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // nothing saved to clear
  }
  emit()
}

export function isEditingLayout(): boolean {
  return editing
}

export function setEditingLayout(on: boolean): void {
  editing = on
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useTouchLayout(): { layout: TouchLayout; editing: boolean } {
  const l = useSyncExternalStore(subscribe, () => layout)
  const e = useSyncExternalStore(subscribe, () => editing)
  return { layout: l, editing: e }
}
