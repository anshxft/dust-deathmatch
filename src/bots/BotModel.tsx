import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { armRig, botGunUrl, holdGun, makeBotGun, type BotGunKind, type HoldState } from './rifleHold'
import { addDrop } from '../game/droppedGuns'
import { GUNS } from '../weapons/loadout'
import { LOW_QUALITY } from '../map/materials'

export type BotAnim = 'idle' | 'walk' | 'run' | 'shoot' | 'death'
/**
 * speed (m/s) drives walk/run playback rate; turn (rad) points the legs relative to the hitbox yaw; twist (rad)
 * turns the torso back from the legs (so the gun stays on target while strafing); reverse plays the walk backwards;
 * upperAim keeps the gun raised in the shooting pose over a walking or running lower body.
 */
export type BotLook = {
  anim: BotAnim
  flash: number
  muzzle: number
  speed: number
  turn: number
  twist: number
  reverse: boolean
  upperAim: boolean
  /** gun pitch (rad, + up): blends the aim-up / aim-down poses */
  aimPitch: number
  /** crouched: crouch idle / crouch walk legs */
  crouch: boolean
  /** mid-reload: the reload clip plays on the upper body */
  reloading: boolean
  /** clock time of the last hit taken and whether it was to the head (drives a short flinch) */
  hitAt: number
  hitHead: boolean
}

/** The soldier's plate carrier stands this far proud of where the old body ended (m). */
const VEST_CLEAR = 0.12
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

/** How quickly clip weights move toward their targets (per second): blends instead of pops. */
const BLEND_RATE = 10
const HIT_SEC = 0.4
/** Starting guess; the real scale is measured from the posed mesh on the first frames. */
const MODEL_SCALE = 0.67
/** Height incl. hat the cowboy is scaled to, metres (body ~1.82 m; head hitbox centre at 1.75). */
const TARGET_HEIGHT = 2.0
/** Ground speed (m/s at TARGET_HEIGHT) at which each clip's feet don't slide. */
const CLIP_SPEED: Record<string, number> = { walk: 1.5, run: 3.9, sprint: 5.2, crouchWalk: 1.2 }
/** Upper-body layers made from these clips, lower-body (legs) layers from these. */
const UPPER_CLIPS = ['rifleAim', 'rifleAimUp', 'rifleAimDown', 'rifleLow', 'hitChest', 'hitHead']
const LOWER_CLIPS = ['idle', 'shoot', 'walk', 'run', 'sprint', 'crouchIdle', 'crouchWalk']
const noRay = () => {}

// off-screen bots are not drawn (their skinned meshes can't be culled by three itself); belt and vest only up close
const BODY_RADIUS = 2 // covers the body, the gun and a fallen body
const GEAR_DIST = 25
const viewFrustum = new THREE.Frustum()
const viewMatrix = new THREE.Matrix4()
const bodySphere = new THREE.Sphere(new THREE.Vector3(), BODY_RADIUS)

/** Animated cowboy for one bot. Purely cosmetic: never raycast, the hitbox meshes in Bot stay the truth. */
export function BotModel({ look, color, soldier = false }: { look: RefObject<BotLook>; color: string; soldier?: boolean }) {
  // soldier.glb: scripts/blender/soldier.py, the same skeleton and clips under a modelled uniform and kit
  const gltf = useGLTF(soldier ? '/models/soldier.glb' : '/models/cowboy.glb')
  // extra clips from the CC0 Quaternius animation library (same skeleton): reload, flinches, aim poses, crouch, sprint
  const extra = useGLTF('/models/bot_anims.glb')
  // rifle stances authored in Blender (scripts/blender/rifle_anims.py): bladed torso, cheek on the stock, low ready
  const rifle = useGLTF('/models/bot_rifle.glb')
  // stable per-bot variety (shirt shade, which gun) from the team colour
  const seed = useMemo(() => [...color].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [color])
  // most bots carry the assault rifle, every third an SMG (both automatic, matching how bots fire)
  const gunKind: BotGunKind = seed % 3 === 0 ? 'smg' : 'rifle'
  const gunModel = useGLTF(botGunUrl(gunKind))
  const { root, mixer, actions, mats, botGun, arms, spine, gear } = useMemo(() => {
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
        if (!soldier) dressMaterial(c, color, seed)
        else if (LOW_QUALITY) {
          // weak GPUs read one texture a pixel, as the town does
          c.normalMap = c.roughnessMap = c.metalnessMap = null
          c.roughness = 0.9
          c.metalness = 0
        }
        mats.push(c)
        return c
      })
      m.material = Array.isArray(m.material) ? list : list[0]
    })
    // the old body wears add-on gear; the soldier mesh has its own
    const head = soldier ? undefined : root.getObjectByName('Head')
    if (head) head.add(makeHelmet(color))
    const pelvis = soldier ? undefined : root.getObjectByName('pelvis')
    const gear: THREE.Object3D[] = [] // small bits nobody can make out from far away
    if (pelvis) gear.push(makeGunBelt()), pelvis.add(gear[gear.length - 1])
    const chest = soldier ? undefined : root.getObjectByName('spine_03')
    if (chest) gear.push(makePlateCarrier()), chest.add(gear[gear.length - 1])
    const arm = soldier ? undefined : root.getObjectByName('upperarm_l')
    if (arm) arm.add(makeArmband(color))
    const botGun = makeBotGun(gunModel.scene, gunKind, FLASH_TEX)
    const right = armRig(root, 'r')
    const left = armRig(root, 'l')
    const arms = right && left ? { right, left } : null
    const mixer = new THREE.AnimationMixer(root)
    const base = [...gltf.animations, ...extra.animations, ...rifle.animations]
    const byName = (n: string) => base.find((c) => c.name === n)
    const clips = [...base]
    // layers: legs from a locomotion clip, chest and arms from an aim / reload / flinch clip
    for (const n of UPPER_CLIPS) {
      const c = byName(n)
      if (c) clips.push(split(c, true, `${n}Upper`))
    }
    for (const n of LOWER_CLIPS) {
      const c = byName(n)
      if (c) clips.push(split(c, false, `${n}Lower`))
    }
    const actions = Object.fromEntries(clips.map((clip) => [clip.name, mixer.clipAction(clip)])) as Record<string, THREE.AnimationAction>
    for (const n of ['death', 'hitChestUpper', 'hitHeadUpper']) {
      const a = actions[n]
      if (!a) continue
      a.setLoop(THREE.LoopOnce, 1)
      a.clampWhenFinished = true
    }
    for (const n of ['hitChestUpper', 'hitHeadUpper']) if (actions[n]) actions[n].timeScale = 1.4
    const spine = [root.getObjectByName('spine_02') ?? undefined, root.getObjectByName('spine_03') ?? undefined]
    return { root, mixer, actions, mats, botGun, arms, spine, gear }
  }, [gltf, extra, rifle, gunModel, gunKind, color, seed, soldier])

  /** current blend weight of every action that is fading in, playing or fading out */
  const weights = useRef(new Map<string, number>())
  const lastHit = useRef(0)
  /** model-clock time the current flinch started (the bot only signals that a new hit happened) */
  const hitStart = useRef(-Infinity)
  const wasDead = useRef(false)
  const clock = useRef(0)
  const twist = useRef(0)
  const measured = useRef(0)
  const holder = useRef<THREE.Group>(null)
  const hold = useRef<HoldState>({ pitch: -0.55, reloadT: 0 })
  useEffect(
    () => () => {
      mixer.stopAllAction()
      weights.current.clear() // so a remount (StrictMode) starts the clips again
    },
    [mixer],
  )

  useFrame(({ camera }, dt) => {
    const l = look.current
    if (!l) return
    const body = holder.current
    if (body) {
      // bullets use the separate hitboxes and bones still update while hidden, so this only skips drawing
      body.getWorldPosition(bodySphere.center).y += 0.9
      viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      body.visible = viewFrustum.intersectsSphere(bodySphere)
      const near = camera.position.distanceTo(bodySphere.center) < GEAR_DIST
      for (const g of gear) g.visible = near
    }
    clock.current += dt
    // what should be playing, as target weights: legs + an upper-body layer while aiming or reloading,
    // a short flinch on top when hit; every weight then eases toward its target so nothing pops
    const target = new Map<string, number>()
    const add = (n: string, w: number) => {
      if (actions[n] && w > 0) target.set(n, (target.get(n) ?? 0) + w)
    }
    const dead = l.anim === 'death'
    if (dead) {
      if (!wasDead.current) actions.death?.reset().play()
      add('death', 1)
    } else {
      const moving = l.anim === 'walk' || l.anim === 'run'
      const legs = moving
        ? l.crouch && actions.crouchWalk ? 'crouchWalk' : l.anim === 'run' && l.speed > 4.3 && actions.sprint ? 'sprint' : l.anim
        : l.crouch && actions.crouchIdle ? 'crouchIdle' : l.anim === 'shoot' ? 'shoot' : 'idle'
      // legs from the locomotion clip; chest, head and arms always from a rifle stance (the base clips hold a pistol)
      add(`${legs}Lower`, 1)
      if (l.upperAim && !l.reloading) {
        // shouldered, cheek on the stock; the stance follows the gun's pitch
        const k = THREE.MathUtils.clamp(l.aimPitch / 0.6, -1, 1)
        add('rifleAimUpper', 1 - Math.abs(k))
        add(k > 0 ? 'rifleAimUpUpper' : 'rifleAimDownUpper', Math.abs(k))
      } else add('rifleLowUpper', 1) // low ready (rifleHold moves the left hand to the magazine while reloading)
      // flinch: restart the hit clip on each new hit and let it fade out
      if (l.hitAt !== lastHit.current) {
        lastHit.current = l.hitAt
        hitStart.current = clock.current
        actions[l.hitHead ? 'hitHeadUpper' : 'hitChestUpper']?.reset().play()
      }
      const since = clock.current - hitStart.current
      if (since < HIT_SEC) add(l.hitHead ? 'hitHeadUpper' : 'hitChestUpper', 1.5 * (1 - since / HIT_SEC))
    }
    // the gun leaves the bot's hands for the ground, where it can be picked up
    if (dead && !wasDead.current && body) {
      const at = body.getWorldPosition(new THREE.Vector3())
      addDrop(gunKind, GUNS[gunKind].spec.magSize, [at.x + 0.5, at.y, at.z + 0.3])
    }
    botGun.gun.visible = !dead
    wasDead.current = dead
    const rate = Math.min(1, dt * BLEND_RATE)
    for (const name of new Set([...weights.current.keys(), ...target.keys()])) {
      const a = actions[name]
      const w = (weights.current.get(name) ?? 0) + ((target.get(name) ?? 0) - (weights.current.get(name) ?? 0)) * (name === 'death' ? 1 : rate)
      if (w < 0.002 && !target.has(name)) {
        a.stop()
        weights.current.delete(name)
        continue
      }
      if (!a.isRunning() && !a.getClip().name.startsWith('hit') && name !== 'death') a.play()
      a.setEffectiveWeight(w)
      weights.current.set(name, w)
      const native = CLIP_SPEED[name.replace(/Lower$/, '')]
      // legs keep pace with the ground, and run backwards when retreating
      if (native) a.timeScale = THREE.MathUtils.clamp(l.speed / native, 0.6, 1.6) * (l.reverse ? -1 : 1)
    }
    const e = l.flash > 0 ? 0.6 : 0
    for (const m of mats) m.emissive.setRGB(e, 0, 0)
    const flash = botGun.flash
    flash.visible = l.muzzle > 0
    if (flash.visible) {
      flash.material.rotation = Math.random() * Math.PI
      flash.scale.setScalar(0.22 + Math.random() * 0.1)
    }
    mixer.update(Math.min(dt, 0.1))
    // turn the chest back toward the target (or the noise being checked) after the clip has posed it
    twist.current += (l.twist - twist.current) * Math.min(1, dt * 8)
    if (Math.abs(twist.current) > 0.01) for (const bone of spine) twistBone(bone, twist.current / spine.length)
    const h = holder.current
    if (h) h.rotation.y += (Math.PI + l.turn - h.rotation.y) * Math.min(1, dt * 10)
    // the clips hold a pistol: put the long gun at the shoulder and both hands on it
    if (h && arms) {
      if (!dead) {
        h.updateMatrixWorld(true)
        const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion())).applyAxisAngle(UP, twist.current)
        holdGun(botGun, arms.right, arms.left, facing, l.upperAim || l.anim === 'shoot', l.aimPitch, l.reloading, dt, hold.current, soldier ? VEST_CLEAR : 0)
      }
    }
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
      <primitive object={botGun.gun} />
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


useGLTF.preload('/models/cowboy.glb')
useGLTF.preload('/models/soldier.glb')
useGLTF.preload('/models/bot_rifle.glb')
useGLTF.preload(botGunUrl('rifle'))
useGLTF.preload(botGunUrl('smg'))
