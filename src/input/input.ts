export type MoveInput = {
  forward: number
  right: number
  jump: boolean
  crouch: boolean
  walk: boolean
  sprint: boolean
  fire: boolean
  aim: boolean
  reload: boolean
  interact: boolean
  /** X: drop the gun in hand */
  drop: boolean
  /** -1 lean left (Q), +1 lean right (E), 0 none */
  lean: number
  /** 0-based weapon slot from number keys, or null */
  slot: number | null
  /** G: next grenade type */
  cycleNade: boolean
  /** C: crouch on/off (Ctrl still crouches while held) */
  crouchToggle: boolean
  /** Z: lie prone on/off */
  prone: boolean
  /** 6/7/8: use a medkit, bandage or inhaler from the backpack */
  useItem: 'medkit' | 'bandage' | 'inhaler' | null
}

const SLOT_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5']

const axis = (keys: ReadonlySet<string>, plus: string[], minus: string[]): number =>
  (plus.some((c) => keys.has(c)) ? 1 : 0) - (minus.some((c) => keys.has(c)) ? 1 : 0)

export function inputFromState(keys: ReadonlySet<string>, mouseDown: boolean, aimDown = false): MoveInput {
  return {
    forward: axis(keys, ['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
    right: axis(keys, ['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']),
    jump: keys.has('Space'),
    crouch: keys.has('ControlLeft') || keys.has('ControlRight'),
    walk: keys.has('AltLeft') || keys.has('AltRight'),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    fire: mouseDown,
    aim: aimDown,
    reload: keys.has('KeyR'),
    interact: keys.has('KeyF'),
    drop: keys.has('KeyX'),
    lean: axis(keys, ['KeyE'], ['KeyQ']),
    slot: SLOT_KEYS.findIndex((k) => keys.has(k)) >= 0 ? SLOT_KEYS.findIndex((k) => keys.has(k)) : null,
    cycleNade: keys.has('KeyG'),
    crouchToggle: keys.has('KeyC'),
    prone: keys.has('KeyZ'),
    useItem: keys.has('Digit6') ? 'medkit' : keys.has('Digit7') ? 'bandage' : keys.has('Digit8') ? 'inhaler' : null,
  }
}
