import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { markWorldReady } from './worldReady'

const WARM_FRAMES = 3

/** Lives inside the Suspense boundary: mounts only when every model and texture has loaded. */
export function WorldWarmup() {
  const { gl, scene, camera } = useThree()
  const frames = useRef(-1)
  useEffect(() => {
    // compile every material now, instead of hitching on the first frames of play
    gl.compile(scene, camera)
    frames.current = 0
  }, [gl, scene, camera])
  useFrame(() => {
    if (frames.current < 0) return
    frames.current += 1
    if (frames.current === WARM_FRAMES) markWorldReady()
  })
  return null
}
