/**
 * Touch-screen play: on phones there is no pointer lock, so "playing" is a flag the on-screen controls own.
 * Changes are announced as a `pointerlockchange` event so every existing listener re-checks `isPlaying()`.
 */
export type TouchButtons = {
  forward: number
  right: number
  fire: boolean
  aim: boolean
  jump: boolean
  crouch: boolean
  reload: boolean
  interact: boolean
  drop: boolean
  slot: number | null
  cycleNade: boolean
  crouchToggle: boolean
  prone: boolean
  sprint: boolean
  lean: number
  useItem: 'medkit' | 'bandage' | 'inhaler' | null
}

export const NO_TOUCH: TouchButtons = { forward: 0, right: 0, fire: false, aim: false, jump: false, crouch: false, reload: false, interact: false, drop: false, slot: null, cycleNade: false, crouchToggle: false, prone: false, sprint: false, lean: 0, useItem: null }

let playing = false
let buttons: TouchButtons = NO_TOUCH
const changeListeners = new Set<() => void>()
const lookListeners = new Set<(dx: number, dy: number) => void>()

export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
}

/** iPhone / iPad (iPadOS reports itself as a Mac with touch). */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

/** iOS in the Safari tab (not launched from the home screen): no fullscreen API there, so we point at Add to Home Screen. */
export function isIosBrowserTab(): boolean {
  if (!isIos()) return false
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches
  return !standalone
}

export function isTouchPlaying(): boolean {
  return playing
}

/** Mouse-locked on desktop, or the touch controls are live on a phone. */
export function isPlaying(): boolean {
  // `!= null`: iPhone Safari has no pointer lock, so pointerLockElement is undefined there, not null
  return playing || (typeof document !== 'undefined' && document.pointerLockElement != null)
}

export function setTouchPlaying(on: boolean): void {
  if (playing === on) return
  playing = on
  if (!on) setTouchButtons(NO_TOUCH)
  document.dispatchEvent(new Event('pointerlockchange'))
}

export function getTouchButtons(): TouchButtons {
  return buttons
}

export function setTouchButtons(patch: Partial<TouchButtons>): void {
  buttons = { ...buttons, ...patch }
  changeListeners.forEach((l) => l())
}

export function onTouchChange(fn: () => void): () => void {
  changeListeners.add(fn)
  return () => changeListeners.delete(fn)
}

/** Finger-drag look deltas, in mouse-pixel units. */
export function addTouchLook(dx: number, dy: number): void {
  lookListeners.forEach((l) => l(dx, dy))
}

export function onTouchLook(fn: (dx: number, dy: number) => void): () => void {
  lookListeners.add(fn)
  return () => lookListeners.delete(fn)
}

/** Keyboard/mouse input merged with the on-screen controls (either can drive each action). */
export function mergeTouch<T extends TouchButtons & { lean: number; sprint: boolean }>(base: T, t: TouchButtons): T {
  return {
    ...base,
    forward: Math.max(-1, Math.min(1, base.forward + t.forward)),
    right: Math.max(-1, Math.min(1, base.right + t.right)),
    fire: base.fire || t.fire,
    aim: base.aim || t.aim,
    jump: base.jump || t.jump,
    crouch: base.crouch || t.crouch,
    reload: base.reload || t.reload,
    interact: base.interact || t.interact,
    drop: base.drop || t.drop,
    slot: t.slot ?? base.slot,
    cycleNade: base.cycleNade || t.cycleNade,
    crouchToggle: base.crouchToggle || t.crouchToggle,
    prone: base.prone || t.prone,
    sprint: base.sprint || t.sprint,
    lean: t.lean || base.lean,
    useItem: t.useItem ?? base.useItem,
  }
}
