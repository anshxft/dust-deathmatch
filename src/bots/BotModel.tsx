import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

export type BotAnim = 'idle' | 'walk' | 'run' | 'shoot' | 'death'
/** speed in m/s drives walk/run playback rate; turn (rad) rotates the body relative to the hitbox yaw. */
export type BotLook = { anim: BotAnim; flash: number; muzzle: number; speed: number; turn: number }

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
  // stable per-bot variety (shirt shade, bandana colour) from the team colour
  const seed = useMemo(() => [...color].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [color])
  const { root, mixer, actions, mats, flash } = useMemo(() => {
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
        dressMaterial(c, color, seed)
        mats.push(c)
        return c
      })
      m.material = Array.isArray(m.material) ? list : list[0]
    })
    const head = root.getObjectByName('Head')
    if (head) head.add(makeHat(color), makeBandana(seed))
    const pelvis = root.getObjectByName('pelvis')
    if (pelvis) pelvis.add(makeGunBelt())
    const chest = root.getObjectByName('spine_03')
    if (chest) chest.add(makeBandolier())
    const hand = root.getObjectByName('hand_r')
    const gun = makeGun(revolver.scene)
    if (hand) hand.add(gun)
    const flash = gun.getObjectByName('muzzleFlash') as THREE.Sprite | undefined
    const mixer = new THREE.AnimationMixer(root)
    const actions = Object.fromEntries(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)])) as Record<string, THREE.AnimationAction>
    const death = actions.death
    if (death) {
      death.setLoop(THREE.LoopOnce, 1)
      death.clampWhenFinished = true
    }
    return { root, mixer, actions, mats, flash }
  }, [gltf, revolver, color, seed])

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
    if (flash) {
      flash.visible = l.muzzle > 0
      if (flash.visible) {
        flash.material.rotation = Math.random() * Math.PI
        flash.scale.setScalar(0.18 + Math.random() * 0.08)
      }
    }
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

const SHIRTS = ['#8a7a62', '#6f6a5a', '#7d5d45', '#5e6b74', '#8c6f52', '#6b5d4a']
const BANDANAS = ['#7a2420', '#2f3e5c', '#5a4a2a', '#3a3a3a']

/** Woven-cloth look from a tiny canvas: fine threads plus soft wear, so clothes stop reading as flat plastic. */
const FABRIC = (() => {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 64; i += 2) {
    g.fillStyle = `rgba(0,0,0,${0.06 + Math.random() * 0.05})`
    g.fillRect(i, 0, 1, 64)
    g.fillRect(0, i, 64, 1)
  }
  for (let i = 0; i < 40; i += 1) {
    g.fillStyle = `rgba(60,40,20,${Math.random() * 0.12})`
    g.beginPath()
    g.arc(Math.random() * 64, Math.random() * 64, 2 + Math.random() * 6, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(6, 6)
  t.colorSpace = THREE.SRGBColorSpace
  return t
})()

/** Western working clothes: dusty shirt per bot, team-coloured vest, worn denim, leather boots. */
function dressMaterial(m: THREE.MeshStandardMaterial, team: string, seed: number): void {
  switch (m.name) {
    case 'Shirt':
      m.color.set(SHIRTS[seed % SHIRTS.length])
      m.map = FABRIC
      m.roughness = 0.95
      break
    case 'Vest':
      m.color.set(team).multiplyScalar(0.8)
      m.map = FABRIC
      m.roughness = 0.8
      break
    case 'Pants':
      m.color.set('#3c4a5e')
      m.map = FABRIC
      m.roughness = 0.9
      break
    case 'Boots':
      m.color.set('#3b2616')
      m.roughness = 0.55
      m.metalness = 0.05
      break
    case 'Skin':
      m.roughness = 0.7
      break
  }
  m.needsUpdate = true
}

const leather = new THREE.MeshStandardMaterial({ color: '#3a2717', roughness: 0.6 })
const brass = new THREE.MeshStandardMaterial({ color: '#b48a3c', roughness: 0.35, metalness: 0.8 })

/** Cloth over nose and mouth, outlaw style (head bone space, tuned like the hat). */
function makeBandana(seed: number): THREE.Object3D {
  const cloth = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.12, 10, 1, true, -Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ color: BANDANAS[seed % BANDANAS.length], roughness: 0.95, side: THREE.DoubleSide, map: FABRIC }),
  )
  cloth.rotation.x = Math.PI
  cloth.position.set(0, 0.02, 0.02)
  cloth.raycast = noRay
  return cloth
}

/** Leather gun belt with a brass buckle and a holster round the hips (pelvis bone space). */
function makeGunBelt(): THREE.Object3D {
  const g = new THREE.Group()
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 18), leather)
  belt.rotation.x = Math.PI / 2
  belt.scale.set(1, 0.8, 1)
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), brass)
  buckle.position.set(0, 0, 0.14)
  const holster = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.08), leather)
  holster.position.set(0.17, -0.08, 0)
  g.add(belt, buckle, holster)
  g.traverse((o) => ((o as THREE.Mesh).raycast = noRay))
  return g
}

/** Ammo bandolier slung across the chest (upper spine bone space). */
function makeBandolier(): THREE.Object3D {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.02), leather))
  for (let i = -4; i <= 4; i += 1) {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.035, 6), brass)
    shell.position.set(0, i * 0.05, 0.015)
    shell.rotation.z = Math.PI / 2
    g.add(shell)
  }
  g.rotation.z = 0.7
  g.position.set(0, 0.02, 0.13)
  g.traverse((o) => ((o as THREE.Mesh).raycast = noRay))
  return g
}

const FLASH_TEX = (() => {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (!g) return null
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,250,220,1)')
  grad.addColorStop(0.35, 'rgba(255,180,80,0.85)')
  grad.addColorStop(1, 'rgba(255,120,30,0)')
  g.fillStyle = grad
  g.beginPath()
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 ? 10 : 32
    const a = (i / 8) * Math.PI * 2
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r)
  }
  g.fill()
  return new THREE.CanvasTexture(c)
})()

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
  // muzzle flash at the barrel tip; Bot drives it through look.muzzle
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLASH_TEX, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  flash.name = 'muzzleFlash'
  flash.visible = false
  flash.position.set(0, 0.05, 0.25)
  flash.raycast = noRay
  holder.add(flash)
  return holder
}

useGLTF.preload('/models/cowboy.glb')
useGLTF.preload('/models/revolver.glb')
