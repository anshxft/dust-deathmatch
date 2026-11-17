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
  /** 0-based weapon slot from number keys, or null */
  slot: number | null
}

const axis = (keys: ReadonlySet<string>, plus: string[], minus: string[]): number =>
  (plus.some((c) => keys.has(c)) ? 1 : 0) - (minus.some((c) => keys.has(c)) ? 1 : 0)

export function inputFromState(keys: ReadonlySet<string>, mouseDown: boolean, aimDown = false): MoveInput {
  return {
    forward: axis(keys, ['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
    right: axis(keys, ['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']),
    jump: keys.has('Space'),
    crouch: keys.has('ControlLeft') || keys.has('ControlRight'),
    walk: keys.has('KeyC'),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    fire: mouseDown,
    aim: aimDown,
    reload: keys.has('KeyR'),
    interact: keys.has('KeyE'),
    slot: keys.has('Digit1') ? 0 : keys.has('Digit2') ? 1 : keys.has('Digit3') ? 2 : null,
  }
}
