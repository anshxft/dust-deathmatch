import { useSyncExternalStore } from 'react'

/** On-screen control ids the player can move and resize. */
export const CONTROL_IDS = ['stick', 'leftFire', 'fire', 'aim', 'jump', 'crouch', 'reload', 'use', 'pause', 'hotbar', 'prone', 'sprint', 'leanL', 'leanR', 'bag', 'drop'] as const
export type ControlId = (typeof CONTROL_IDS)[number]

/** Centre of each control in % of the screen, plus a size multiplier. */
export type ControlPlace = { x: number; y: number; s: number }
export type TouchLayout = Record<ControlId, ControlPlace>

/**
 * Thumb-zone layout: the move stick and its helpers (sprint, lean, left fire, backpack) under the left thumb;
 * fire in the bottom-right with aim, jump, reload, crouch and prone in an arc around it; weapons and vitals
 * bottom centre between the thumbs. Checked for overlaps on common phones in touchLayout.test.ts.
 */
export const DEFAULT_LAYOUT: TouchLayout = {
  stick: { x: 15, y: 74, s: 1 },
  leftFire: { x: 7, y: 51, s: 1 },
  fire: { x: 88, y: 71, s: 1 },
  aim: { x: 77.5, y: 52, s: 1 },
  jump: { x: 93, y: 44, s: 1 },
  crouch: { x: 81, y: 91, s: 1 },
  reload: { x: 75.5, y: 74, s: 1 },
  use: { x: 64, y: 52, s: 1 },
  pause: { x: 70, y: 17, s: 1 },
  hotbar: { x: 44, y: 87, s: 1 },
  prone: { x: 94, y: 91, s: 1 },
  sprint: { x: 25, y: 52, s: 1 },
  leanL: { x: 7, y: 34, s: 1 },
  leanR: { x: 15.5, y: 34, s: 1 },
  bag: { x: 17, y: 51, s: 1 },
  drop: { x: 69, y: 91, s: 1 },
}

/** Each control's box in CSS pixels at size 1 (the hotbar includes the health and ammo strip above it). */
export const CONTROL_PX: Record<ControlId, { w: number; h: number }> = {
  stick: { w: 100, h: 100 },
  leftFire: { w: 56, h: 56 },
  fire: { w: 78, h: 78 },
  aim: { w: 50, h: 50 },
  jump: { w: 50, h: 50 },
  crouch: { w: 48, h: 48 },
  reload: { w: 48, h: 48 },
  use: { w: 56, h: 56 },
  pause: { w: 40, h: 40 },
  hotbar: { w: 266, h: 80 },
  prone: { w: 48, h: 48 },
  sprint: { w: 48, h: 48 },
  leanL: { w: 44, h: 44 },
  leanR: { w: 44, h: 44 },
  bag: { w: 44, h: 44 },
  drop: { w: 42, h: 42 },
}

export const SIZE_RANGE: [number, number] = [0.6, 1.8]
/**
 * Highest a control may sit (% from the top). On iPhone in landscape, Safari takes any tap in the top strip
 * to bring its address bar back and never passes it to the page, so a pause button up there never fires.
 */
export const TOP_SAFE = 14
/** v2: the thumb-zone layout replaced the first one, so layouts saved for the old buttons start fresh */
const KEY = 'dust-touch-layout-v2'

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
