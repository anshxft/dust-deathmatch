import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getHud, useHud } from '../ui/hudStore'
import { lensRadius, scopePose, scopeView } from '../weapons/scopeView'

/**
 * Moves the scope art every frame, for every optic: it swings in with the pose, then only the housing breathes, trails
 * behind a turn and jumps on a shot, so the reticle stays on the aim point.
 */
function Art() {
  const camera = useThree((s) => s.camera)
  const lag = useMemo(() => ({ turn: new THREE.Euler(0, 0, 0, 'YXZ'), yaw: 0, pitch: 0, x: 0, y: 0 }), [])

  useEffect(() => {
    const html = document.documentElement
    html.classList.add('scoped')
    scopeView.kick = 0
    lag.turn.setFromQuaternion(camera.quaternion)
    lag.yaw = lag.turn.y
    lag.pitch = lag.turn.x
    return () => html.classList.remove('scoped')
  }, [lag, camera])

  useFrame(({ size, clock }, delta) => {
    const optic = getHud().scoped
    if (!optic) return
    const r = lensRadius(size.width, size.height, optic)
    document.documentElement.style.setProperty('--scope-r', `${r}px`)
    if (scopeView.root) scopeView.root.style.transform = scopePose(scopeView.t, r).css

    const dt = Math.min(delta, 0.05)
    lag.turn.setFromQuaternion(camera.quaternion)
    const dYaw = Math.atan2(Math.sin(lag.turn.y - lag.yaw), Math.cos(lag.turn.y - lag.yaw))
    const dPitch = lag.turn.x - lag.pitch
    lag.yaw = lag.turn.y
    lag.pitch = lag.turn.x
    const trail = (v: number) => THREE.MathUtils.clamp(v, -0.09, 0.09)
    const ease = Math.min(1, dt * 11)
    lag.x += (trail((dYaw / Math.max(dt, 0.001)) * 0.035) - lag.x) * ease
    lag.y += (trail((dPitch / Math.max(dt, 0.001)) * 0.035) - lag.y) * ease
    const kick = scopeView.kick
    scopeView.kick = Math.max(0, kick - dt * 7)
    const t = clock.elapsedTime
    const x = lag.x * r + Math.sin(t * 1.3) * 1.8
    const y = (lag.y + 0.09 * kick * kick) * r + Math.sin(t * 2.1) * 1.3
    if (scopeView.body) scopeView.body.style.transform = `translate(${x}px, ${y}px) scale(${1 + 0.05 * kick * kick})`
  })
  return null
}

/** The magnification itself is the main camera's field of view (Player), so only the art is handled here. */
export function ScopePass() {
  const optic = useHud((s) => s.scoped)
  return optic ? <Art /> : null
}
