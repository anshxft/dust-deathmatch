import { describe, expect, it } from 'vitest'
import { inputFromState } from './input'

const k = (...codes: string[]) => new Set(codes)

describe('inputFromState', () => {
  it('maps forward/back and cancels opposites', () => {
    expect(inputFromState(k('KeyW'), false).forward).toBe(1)
    expect(inputFromState(k('KeyS'), false).forward).toBe(-1)
    expect(inputFromState(k('KeyW', 'KeyS'), false).forward).toBe(0)
  })
  it('maps strafe left as -1', () => {
    expect(inputFromState(k('KeyA'), false).right).toBe(-1)
    expect(inputFromState(k('KeyD'), false).right).toBe(1)
  })
  it('maps actions', () => {
    expect(inputFromState(k('Space'), false).jump).toBe(true)
    expect(inputFromState(k('ControlLeft'), false).crouch).toBe(true)
    expect(inputFromState(k('ShiftLeft'), false).sprint).toBe(true)
    expect(inputFromState(k('ShiftLeft'), false).walk).toBe(false)
    expect(inputFromState(k('AltLeft'), false).walk).toBe(true)
    expect(inputFromState(k('KeyC'), false).crouchToggle).toBe(true)
    expect(inputFromState(k('KeyZ'), false).prone).toBe(true)
    expect(inputFromState(k('Digit6'), false).useItem).toBe('medkit')
    expect(inputFromState(k('AltLeft'), false).crouch).toBe(false)
    expect(inputFromState(k('KeyR'), false).reload).toBe(true)
    expect(inputFromState(k(), true).fire).toBe(true)
    expect(inputFromState(k(), false).fire).toBe(false)
    expect(inputFromState(k(), false, true).aim).toBe(true)
    expect(inputFromState(k(), false).aim).toBe(false)
    expect(inputFromState(k('Digit1'), false).slot).toBe(0)
    expect(inputFromState(k('Digit3'), false).slot).toBe(2)
    expect(inputFromState(k(), false).slot).toBeNull()
    expect(inputFromState(k('KeyF'), false).interact).toBe(true)
    expect(inputFromState(k('KeyQ'), false).lean).toBe(-1)
    expect(inputFromState(k('KeyE'), false).lean).toBe(1)
  })
})
