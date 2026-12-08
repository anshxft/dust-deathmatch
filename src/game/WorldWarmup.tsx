import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { markWorldReady } from './worldReady'

const WARM_FRAMES = 3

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
    if (frames.current === WARM_FRAMES) markWorldReady()
  })
  return null
}
