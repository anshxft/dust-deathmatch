import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { markWorldReady } from './worldReady'

// by this frame the static shadow map is baked and DrawDistance has built its low-detail copies
const FULL_DRAW_FRAME = 40
const READY_FRAME = FULL_DRAW_FRAME + 5

/**
 * Draws every object once, hidden or behind the camera included, so its geometry and textures reach the GPU behind the
 * loading screen. Otherwise they upload as the match starts and first look around, at a few frames a second.
 */
function drawEverything(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const undo: Array<() => void> = []
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) return // a different light count would compile every shader again
    const { visible, frustumCulled } = o
    undo.push(() => Object.assign(o, { visible, frustumCulled }))
    o.visible = true
    o.frustumCulled = false
  })
  const mask = camera.layers.mask
  camera.layers.enableAll()
  gl.render(scene, camera)
  camera.layers.mask = mask
  undo.forEach((f) => f())
}

/** Lives inside the Suspense boundary: mounts only when every model and texture has loaded. */
export function WorldWarmup() {
  const { gl, scene, camera } = useThree()
  const frames = useRef(-1)
  useEffect(() => {
    // compile every material now, instead of hitching on the first frames of play
    // with the renderer's own tone mapping even where the post chain switches it off: the scope draws that way
    const toneMapping = gl.toneMapping
    gl.toneMapping = THREE.CustomToneMapping
    gl.compile(scene, camera)
    gl.toneMapping = toneMapping
    frames.current = 0
  }, [gl, scene, camera])
  useFrame(() => {
    if (frames.current < 0) return
    frames.current += 1
    if (frames.current === FULL_DRAW_FRAME) drawEverything(gl, scene, camera)
    if (frames.current === READY_FRAME) markWorldReady()
  })
  return null
}
