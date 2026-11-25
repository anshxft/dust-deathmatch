import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

export type BotAnim = 'idle' | 'walk' | 'run' | 'shoot' | 'death'
/**
 * speed (m/s) drives walk/run playback rate; turn (rad) points the legs relative to the hitbox yaw; twist (rad)
 * turns the torso back from the legs (so the gun stays on target while strafing); reverse plays the walk backwards;
 * upperAim keeps the gun raised in the shooting pose over a walking or running lower body.
 */
export type BotLook = { anim: BotAnim; flash: number; muzzle: number; speed: number; turn: number; twist: number; reverse: boolean; upperAim: boolean }

/** Bones driven by the upper-body layer (aiming pose) when a bot shoots on the move. */
const UPPER = /^(spine_0[23]|clavicle|upperarm|lowerarm|hand|neck|head|thumb|index|middle|ring|pinky)/i
const UP = new THREE.Vector3(0, 1, 0)
const qa = new THREE.Quaternion()
const qb = new THREE.Quaternion()
const qc = new THREE.Quaternion()

/** Copy of a clip with only the upper-body tracks (or only the rest). */
function split(clip: THREE.AnimationClip, upper: boolean, name: string): THREE.AnimationClip {
  const c = clip.clone()
  c.name = name
  c.tracks = c.tracks.filter((t) => UPPER.test(t.name.split('.')[0]) === upper)
  return c
}

/** Turn a bone about the world vertical, after the animation has posed it. */
function twistBone(bone: THREE.Object3D | undefined, angle: number) {
  if (!bone?.parent || angle === 0) return
  bone.updateWorldMatrix(true, false)
  const world = bone.getWorldQuaternion(qa).premultiply(qc.setFromAxisAngle(UP, angle))
  bone.quaternion.copy(bone.parent.getWorldQuaternion(qb).invert().multiply(world))
}

const FADE = 0.2
/** Starting guess; the real scale is measured from the posed mesh on the first frames. */
const MODEL_SCALE = 0.67
/** Height incl. hat the cowboy is scaled to, metres (body ~1.82 m; head hitbox centre at 1.75). */
const TARGET_HEIGHT = 2.0
/** Ground speed (m/s at TARGET_HEIGHT) at which each clip's feet don't slide. */
const CLIP_SPEED: Record<string, number> = { walk: 1.5, run: 3.9, walkLower: 1.5, runLower: 3.9 }
const noRay = () => {}

/** Animated cowboy for one bot. Purely cosmetic: never raycast, the hitbox meshes in Bot stay the truth. */
export function BotModel({ look, color }: { look: RefObject<BotLook>; color: string }) {
  const gltf = useGLTF('/models/cowboy.glb')
  const revolver = useGLTF('/models/revolver.glb')
  // stable per-bot variety (shirt shade, bandana colour) from the team colour
  const seed = useMemo(() => [...color].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [color])
  const { root, mixer, actions, mats, flash, spine } = useMemo(() => {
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
    if (head) head.add(makeHelmet(color))
    const pelvis = root.getObjectByName('pelvis')
    if (pelvis) pelvis.add(makeGunBelt())
    const chest = root.getObjectByName('spine_03')
    if (chest) chest.add(makePlateCarrier())
    const arm = root.getObjectByName('upperarm_l')
    if (arm) arm.add(makeArmband(color))
    const hand = root.getObjectByName('hand_r')
    const gun = makeGun(revolver.scene)
    if (hand) hand.add(gun)
    const flash = gun.getObjectByName('muzzleFlash') as THREE.Sprite | undefined
    const mixer = new THREE.AnimationMixer(root)
    const clips = [...gltf.animations]
    const byName = (n: string) => gltf.animations.find((c) => c.name === n)
    // layered clips for shooting on the move: legs from walk/run, arms and chest from the shooting pose
    const shoot = byName('shoot')
    const walk = byName('walk')
    const run = byName('run')
    if (shoot) clips.push(split(shoot, true, 'shootUpper'))
    if (walk) clips.push(split(walk, false, 'walkLower'))
    if (run) clips.push(split(run, false, 'runLower'))
    const actions = Object.fromEntries(clips.map((clip) => [clip.name, mixer.clipAction(clip)])) as Record<string, THREE.AnimationAction>
    const death = actions.death
    if (death) {
      death.setLoop(THREE.LoopOnce, 1)
      death.clampWhenFinished = true
    }
    const spine = [root.getObjectByName('spine_02') ?? undefined, root.getObjectByName('spine_03') ?? undefined]
    return { root, mixer, actions, mats, flash, spine }
  }, [gltf, revolver, color, seed])

  /** actions playing now (a single clip, or legs + upper-body layer) */
  const active = useRef(new Set<string>())
  const twist = useRef(0)
  const measured = useRef(0)
  const holder = useRef<THREE.Group>(null)
  useEffect(
    () => () => {
      mixer.stopAllAction()
      active.current.clear() // so a remount (StrictMode) starts the clips again
    },
    [mixer],
  )

  useFrame((_, dt) => {
    const l = look.current
    if (!l) return
    // which clips should be playing: moving with the gun up layers the shooting pose over the legs
    const legsMoving = l.anim === 'walk' || l.anim === 'run'
    const want = legsMoving && l.upperAim && actions.shootUpper ? [`${l.anim}Lower`, 'shootUpper'] : [l.anim]
    for (const name of want) {
      if (active.current.has(name) || !actions[name]) continue
      actions[name].reset().fadeIn(FADE).play()
      active.current.add(name)
    }
    for (const name of [...active.current]) {
      if (want.includes(name)) continue
      actions[name].fadeOut(FADE)
      active.current.delete(name)
    }
    for (const name of active.current) {
      const native = CLIP_SPEED[name]
      // legs keep pace with the ground, and run backwards when retreating
      if (native) actions[name].timeScale = THREE.MathUtils.clamp(l.speed / native, 0.6, 1.6) * (l.reverse ? -1 : 1)
    }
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
    // turn the chest back toward the target (or the noise being checked) after the clip has posed it
    twist.current += (l.twist - twist.current) * Math.min(1, dt * 8)
    if (Math.abs(twist.current) > 0.01) for (const bone of spine) twistBone(bone, twist.current / spine.length)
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
/** Army kit, fully covered: camo shirt and trousers, balaclava and gloves over every bit of skin, black boots. */
function dressMaterial(m: THREE.MeshStandardMaterial, _team: string, seed: number): void {
  switch (m.name) {
    case 'Shirt':
      m.color.set(seed % 2 ? '#c9c2a8' : '#bdb79c')
      m.map = CAMO
      m.roughness = 0.95
      break
    case 'Pants':
      m.color.set('#b8b29a')
      m.map = CAMO
      m.roughness = 0.95
      break
    case 'Vest':
      m.color.set('#4a5034')
      m.map = FABRIC
      m.roughness = 0.85
      break
    case 'Boots':
      m.color.set('#1c1a17')
      m.roughness = 0.5
      break
    case 'Skin':
      // balaclava and gloves: no bare skin anywhere
      m.color.set('#2c2f24')
      m.map = FABRIC
      m.roughness = 0.95
      break
  }
  m.needsUpdate = true
}

/** Woodland-desert camouflage blotches on a tileable canvas. */
export const CAMO = (() => {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#7d7652'
  g.fillRect(0, 0, 128, 128)
  const blot = (col: string, n: number, r: number) => {
    g.fillStyle = col
    for (let i = 0; i < n; i += 1) {
      const x = Math.random() * 128
      const y = Math.random() * 128
      for (const [dx, dy] of [[0, 0], [128, 0], [-128, 0], [0, 128], [0, -128]]) {
        g.beginPath()
        g.ellipse(x + dx, y + dy, r * (0.6 + Math.random()), r * (0.4 + Math.random() * 0.6), Math.random() * Math.PI, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  blot('#5b5a3a', 14, 12)
  blot('#9b8f66', 12, 10)
  blot('#3e3a2a', 10, 7)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(3, 3)
  t.colorSpace = THREE.SRGBColorSpace
  return t
})()

const olive = new THREE.MeshStandardMaterial({ color: '#4a5034', roughness: 0.75 })

/** Combat helmet with a team-coloured band (head bone space, tuned like the old hat). */
function makeHelmet(team: string): THREE.Object3D {
  const g = new THREE.Group()
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), olive)
  shell.scale.set(1, 0.85, 1.1)
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.137, 0.137, 0.02, 16, 1, true), new THREE.MeshStandardMaterial({ color: team, side: THREE.DoubleSide }))
  band.position.y = 0.015
  g.add(shell, band)
  g.position.set(0, 0.09, 0)
  g.traverse((o) => {
    ;(o as THREE.Mesh).raycast = noRay
    o.castShadow = true
  })
  return g
}

/** Plate carrier with mag pouches over the chest (upper spine bone space). */
function makePlateCarrier(): THREE.Object3D {
  const g = new THREE.Group()
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.06), olive)
  plate.position.set(0, -0.05, 0.12)
  g.add(plate)
  for (const x of [-0.09, 0, 0.09]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.05), olive)
    pouch.position.set(x, -0.14, 0.16)
    g.add(pouch)
  }
  g.traverse((o) => ((o as THREE.Mesh).raycast = noRay))
  return g
}

/** Team-coloured armband so squads stay readable under the camo. */
function makeArmband(team: string): THREE.Object3D {
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10, 1, true), new THREE.MeshStandardMaterial({ color: team, side: THREE.DoubleSide }))
  band.rotation.z = Math.PI / 2
  band.position.set(0.12, 0, 0)
  band.raycast = noRay
  return band
}

const leather = new THREE.MeshStandardMaterial({ color: '#3a3d2a', roughness: 0.7 })
const brass = new THREE.MeshStandardMaterial({ color: '#b48a3c', roughness: 0.35, metalness: 0.8 })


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
