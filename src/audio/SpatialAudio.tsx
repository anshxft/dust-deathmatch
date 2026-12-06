import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { livingActors, shotsSince } from '../bots/actors'
import { sfx } from './sfx'
import { listenerPose, trackStep, type StepTracker } from './spatial'

const fwd = new THREE.Vector3()
/** Far-off town life (a horse, a hawk, a dog) every so often, from a random direction well outside the street. */
const ANIMAL_GAP: [min: number, max: number] = [14, 34]
const ANIMAL_RANGE: [min: number, max: number] = [40, 85]

/** Keeps the audio listener on the camera and plays bot gunshots/footsteps from where they happen. */
export function SpatialAudio() {
  const lastShot = useRef(performance.now() / 1000)
  const steps = useRef<StepTracker>(new Map())
  const nextAnimal = useRef(performance.now() / 1000 + 8)
  useFrame(({ camera }) => {
    camera.getWorldDirection(fwd)
    const flat = Math.hypot(fwd.x, fwd.z) || 1
    Object.assign(listenerPose, { x: camera.position.x, y: camera.position.y, z: camera.position.z, fx: fwd.x / flat, fz: fwd.z / flat })
    sfx.setListener(camera.position.toArray() as [number, number, number], fwd.toArray() as [number, number, number])
    for (const s of shotsSince(lastShot.current)) {
      lastShot.current = s.at
      if (s.shooter !== 'player') {
        sfx.playAt('shot', s.pos, 0.9)
        sfx.playAt('tail', s.pos, 1.4)
      }
    }
    const now = performance.now() / 1000
    if (now >= nextAnimal.current) {
      nextAnimal.current = now + ANIMAL_GAP[0] + Math.random() * (ANIMAL_GAP[1] - ANIMAL_GAP[0])
      const ang = Math.random() * Math.PI * 2
      const r = ANIMAL_RANGE[0] + Math.random() * (ANIMAL_RANGE[1] - ANIMAL_RANGE[0])
      sfx.playAt('animal', [camera.position.x + Math.cos(ang) * r, camera.position.y, camera.position.z + Math.sin(ang) * r], 1.6)
    }
    for (const a of livingActors()) {
      if (a.kind !== 'bot') continue
      const f = a.feet()
      if (trackStep(steps.current, a.id, f.x, f.z)) sfx.playAt('step', [f.x, f.y, f.z], 0.8)
    }
  })
  return null
}
