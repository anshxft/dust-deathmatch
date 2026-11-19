import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

export type BotAnim = 'idle' | 'walk' | 'run' | 'shoot' | 'death'
/** speed in m/s drives walk/run playback rate; turn (rad) rotates the body relative to the hitbox yaw. */
export type BotLook = { anim: BotAnim; flash: number; speed: number; turn: number }

const FADE = 0.2
/** Starting guess; the real scale is measured from the posed mesh on the first frames. */
const MODEL_SCALE = 0.67
/** Height incl. hat the cowboy is scaled to, metres (body ~1.82 m; head hitbox centre at 1.75). */
const TARGET_HEIGHT = 2.0
/** Ground speed (m/s at TARGET_HEIGHT) at which each clip's feet don't slide. */
const CLIP_SPEED: Partial<Record<BotAnim, number>> = { walk: 1.5, run: 3.9 }
const noRay = () => {}

/** Animated cowboy for one bot. Purely cosmetic: never raycast, the hitbox meshes in Bot stay the truth. */
export function BotModel({ look, color }: { look: RefObject<BotLook>; color: string }) {
  const gltf = useGLTF('/models/cowboy.glb')
  const revolver = useGLTF('/models/revolver.glb')
  const { root, mixer, actions, mats } = useMemo(() => {
    const root = cloneSkinned(gltf.scene)
    root.scale.setScalar(MODEL_SCALE)
    const mats: THREE.MeshStandardMaterial[] = []
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.raycast = noRay
      m.castShadow = true
      m.frustumCulled = false
      const list = (Array.isArray(m.material) ? m.material : [m.material]).map((src) => {
        const c = (src as THREE.MeshStandardMaterial).clone()
        if (c.name === 'Vest') c.color.set(color)
        mats.push(c)
        return c
      })
      m.material = Array.isArray(m.material) ? list : list[0]
    })
    const head = root.getObjectByName('Head')
    if (head) head.add(makeHat(color))
    const hand = root.getObjectByName('hand_r')
    if (hand) hand.add(makeGun(revolver.scene))
    const mixer = new THREE.AnimationMixer(root)
    const actions = Object.fromEntries(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)])) as Record<string, THREE.AnimationAction>
    const death = actions.death
    if (death) {
      death.setLoop(THREE.LoopOnce, 1)
      death.clampWhenFinished = true
    }
    return { root, mixer, actions, mats }
  }, [gltf, revolver, color])

  const current = useRef<BotAnim | null>(null)
  const measured = useRef(0)
  const holder = useRef<THREE.Group>(null)
  useEffect(
    () => () => {
      mixer.stopAllAction()
      current.current = null // so a remount (StrictMode) starts the clip again
    },
    [mixer],
  )

  useFrame((_, dt) => {
    const l = look.current
    if (!l) return
    if (l.anim !== current.current) {
      const next = actions[l.anim]
      const prev = current.current ? actions[current.current] : null
      if (next) {
        next.reset().fadeIn(FADE).play()
        prev?.fadeOut(FADE)
      }
      current.current = l.anim
    }
    const native = CLIP_SPEED[l.anim]
    const action = actions[l.anim]
    if (action) action.timeScale = native ? THREE.MathUtils.clamp(l.speed / native, 0.6, 1.6) : 1
    const e = l.flash > 0 ? 0.6 : 0
    for (const m of mats) m.emissive.setRGB(e, 0, 0)
    mixer.update(Math.min(dt, 0.1))
    const h = holder.current
    if (h) h.rotation.y += (Math.PI + l.turn - h.rotation.y) * Math.min(1, dt * 10)
    // measure the posed character once and scale it to a real person's height
    if (measured.current < 3) {
      measured.current += 1
      if (measured.current === 3) {
        root.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(root, true)
        const height = box.max.y - box.min.y
        if (height > 0.3) root.scale.multiplyScalar(THREE.MathUtils.clamp(TARGET_HEIGHT / height, 0.7, 1.6))
      }
    }
  })

  return (
    <group ref={holder} rotation-y={Math.PI}>
      <primitive object={root} />
    </group>
  )
}

function makeHat(color: string): THREE.Group {
  const hat = new THREE.Group()
  const felt = new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.9 })
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 16), felt)
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.13, 12), felt)
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.121, 0.121, 0.03, 12), new THREE.MeshStandardMaterial({ color }))
  crown.position.y = 0.07
  band.position.y = 0.02
  hat.add(brim, crown, band)
  // bone space is in centimetres-ish on this rig; tuned visually
  hat.position.set(0, 0.17, 0.01)
  hat.traverse((o) => {
    ;(o as THREE.Mesh).raycast = noRay
    o.castShadow = true
  })
  return hat
}

function makeGun(src: THREE.Object3D): THREE.Object3D {
  const g = src.clone()
  const box = new THREE.Box3().setFromObject(g)
  const size = box.getSize(new THREE.Vector3())
  g.scale.setScalar(0.4 / Math.max(size.x, size.y, size.z))
  g.traverse((o) => ((o as THREE.Mesh).raycast = noRay))
  const holder = new THREE.Group()
  holder.add(g)
  holder.position.set(0, 0.08, 0.03)
  return holder
}

useGLTF.preload('/models/cowboy.glb')
useGLTF.preload('/models/revolver.glb')
