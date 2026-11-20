import { useEffect, useRef } from 'react'
import { inputFromState, type MoveInput } from './input'
import { getTouchButtons, isPlaying, mergeTouch, onTouchChange, onTouchLook } from './touch'

export type LookDelta = { dx: number; dy: number }

/** Keyboard + mouse state for the FPS player. Clears everything when focus or pointer lock is lost. */
export function useInput(target: HTMLElement | null) {
  const keys = useRef(new Set<string>())
  const mouseDown = useRef(false)
  const aimDown = useRef(false)
  const input = useRef<MoveInput>(inputFromState(keys.current, false))
  const look = useRef<LookDelta>({ dx: 0, dy: 0 })
  const wheel = useRef(0)

  useEffect(() => {
    if (!target) return
    const sync = () => {
      input.current = mergeTouch(inputFromState(keys.current, mouseDown.current, aimDown.current), getTouchButtons())
    }
    const clear = () => {
      keys.current.clear()
      mouseDown.current = false
      aimDown.current = false
      look.current = { dx: 0, dy: 0 }
      sync()
    }
    const locked = () => document.pointerLockElement === target || isPlaying()

    const onKeyDown = (e: KeyboardEvent) => {
      if (!locked()) return
      if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Control')) e.preventDefault()
      keys.current.add(e.code)
      sync()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      keys.current.delete(e.code)
      sync()
    }
    const onMouseDown = (e: MouseEvent) => {
      if (document.pointerLockElement !== target && !isPlaying()) {
        // raw mouse input (no OS acceleration) where supported, plain lock otherwise
        Promise.resolve(target.requestPointerLock({ unadjustedMovement: true } as PointerLockOptions)).catch(() => {
          void Promise.resolve(target.requestPointerLock()).catch(() => undefined)
        })
        return
      }
      if (e.button === 0) mouseDown.current = true
      if (e.button === 2) aimDown.current = true
      sync()
    }
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseDown.current = false
      if (e.button === 2) aimDown.current = false
      sync()
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!locked()) return
      look.current = { dx: look.current.dx + e.movementX, dy: look.current.dy + e.movementY }
    }
    const onWheel = (e: WheelEvent) => {
      if (locked()) wheel.current += Math.sign(e.deltaY)
    }
    const onContextMenu = (e: MouseEvent) => e.preventDefault()
    const onLockChange = () => {
      if (!locked()) clear()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    target.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('blur', clear)
    target.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('wheel', onWheel, { passive: true })
    document.addEventListener('pointerlockchange', onLockChange)
    const offTouch = onTouchChange(sync)
    const offTouchLook = onTouchLook((dx, dy) => {
      look.current = { dx: look.current.dx + dx, dy: look.current.dy + dy }
    })
    return () => {
      offTouch()
      offTouchLook()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      target.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('blur', clear)
      target.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('wheel', onWheel)
      document.removeEventListener('pointerlockchange', onLockChange)
    }
  }, [target])

  return { input, look, wheel }
}
