import type { MouseEvent, PointerEvent } from 'react'
import { sfx } from '../audio/sfx'

/**
 * Hover and click sounds for every button inside a menu: spread `uiSound` on the menu's root element and each
 * <button> under it ticks on hover and clicks on press. Silent until the player has touched the page (browsers keep
 * audio locked before that).
 */
let armed = false
let lastHover: Element | null = null
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => (armed = true), { once: true, capture: true })

const buttonOf = (e: { target: EventTarget }) => (e.target as Element).closest?.('button:not(:disabled)') ?? null

export const uiSound = {
  onPointerOver(e: PointerEvent) {
    const b = buttonOf(e)
    if (b === lastHover) return
    lastHover = b
    if (b && armed) sfx.play('ui_hover')
  },
  onClick(e: MouseEvent) {
    if (buttonOf(e) && armed) sfx.play('ui_click')
  },
}
