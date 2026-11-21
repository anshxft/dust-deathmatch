import { afterEach, describe, expect, it, vi } from 'vitest'
import { inputFromState } from './input'
import { isPlaying, mergeTouch, NO_TOUCH, setTouchPlaying } from './touch'

describe('mergeTouch', () => {
  it('lets the on-screen stick and buttons drive the same actions as the keyboard', () => {
    const merged = mergeTouch(inputFromState(new Set(), false), { ...NO_TOUCH, forward: 0.7, right: -1, fire: true, slot: 2 })
    expect(merged.forward).toBeCloseTo(0.7)
    expect(merged.right).toBe(-1)
    expect(merged.fire).toBe(true)
    expect(merged.slot).toBe(2)
  })
  it('clamps keyboard + stick to the -1..1 range', () => {
    const merged = mergeTouch(inputFromState(new Set(['KeyW']), false), { ...NO_TOUCH, forward: 1 })
    expect(merged.forward).toBe(1)
  })
})

describe('isPlaying', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is false on iPhone Safari, where pointerLockElement is undefined rather than null', () => {
    vi.stubGlobal('document', { pointerLockElement: undefined, dispatchEvent: () => true })
    expect(isPlaying()).toBe(false)
    setTouchPlaying(true)
    expect(isPlaying()).toBe(true)
    setTouchPlaying(false) // the pause button: the pause menu must be able to show
    expect(isPlaying()).toBe(false)
  })
})
