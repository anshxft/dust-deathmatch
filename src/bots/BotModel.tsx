import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { armRig, botGunUrl, holdGun, holdInHand, makeBotGun, handOffset, type BotGunKind, type HoldState } from './rifleHold'
import { addDrop } from '../game/droppedGuns'
import { GUNS } from '../weapons/loadout'
import { LOW_QUALITY } from '../map/materials'
import { wearMask, type MaskKind } from './soldierMasks'
import { winterMaterial, wearWinter } from './winterGear'
import { SNOW } from '../map/theme'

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
  /** display soldier only: how far the head is turned about the vertical (rad) */
  headYaw?: number
}

/** The plate carrier is this thick: how far out a gun held low must be carried to clear it (m). */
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
/** Height incl. helmet the soldier is scaled to, metres (body ~1.82 m; head hitbox centre at 1.75). */
const TARGET_HEIGHT = 2.0
/** Ground speed (m/s at TARGET_HEIGHT) at which each clip's feet don't slide. */
const CLIP_SPEED: Record<string, number> = { walk: 1.5, run: 3.9, sprint: 5.2, crouchWalk: 1.2 }
/** Upper-body layers made from these clips, lower-body (legs) layers from these. */
const UPPER_CLIPS = ['rifleAim', 'rifleAimUp', 'rifleAimDown', 'rifleLow', 'hitChest', 'hitHead', 'rifleIdle', 'rifleLook', 'rifleAdjust', 'rifleCheck']
/** Display soldier: a looping idle, and every 8-15 s one of these plays over it once. */
const EXTRAS = ['rifleLook', 'rifleAdjust', 'rifleCheck']
const EXTRA_MIN_SEC = 8
const EXTRA_SPREAD_SEC = 7
const EXTRA_FADE_SEC = 0.3
const LOWER_CLIPS = ['rifleIdle', 'idle', 'shoot', 'walk', 'run', 'sprint', 'crouchIdle', 'crouchWalk']
/** Multiplied into the cloth colour maps: greyer and warmer, like dust on old fabric. */
/** Multiplied into the cloth colour maps on the sand map: greyer and warmer, like dust on old fabric. */
const WORN_TINT = new THREE.Color('#bdb5a2')
const noRay = () => {}

// off-screen bots are not drawn (their skinned meshes can't be culled by three itself); belt and vest only up close
const BODY_RADIUS = 2 // covers the body, the gun and a fallen body
const viewFrustum = new THREE.Frustum()
const viewMatrix = new THREE.Matrix4()
const bodySphere = new THREE.Sphere(new THREE.Vector3(), BODY_RADIUS)

/** Animated soldier for one bot. Purely cosmetic: never raycast, the hitbox meshes in Bot stay the truth. */
export function BotModel({ look, color, mask, gun, display = false }: { look: RefObject<BotLook>; color: string; mask?: MaskKind | null; gun?: BotGunKind; display?: boolean }) {
  // soldier.glb: scripts/blender/soldier.py, the same skeleton and clips under a modelled uniform and kit
  const gltf = useGLTF('/models/soldier.glb')
  // extra clips from the CC0 Quaternius animation library (same skeleton): reload, flinches, aim poses, crouch, sprint
  const extra = useGLTF('/models/bot_anims.glb')
  // rifle stances authored in Blender (scripts/blender/rifle_anims.py): bladed torso, cheek on the stock, low ready
  const rifle = useGLTF('/models/bot_rifle.glb')
  // looping low-ready idle (breathing, weight shift) and the look / adjust / check extras: scripts/blender/rifle_anims.py --idle
  const idleClips = useGLTF('/models/bot_idle.glb')
  // which gun this bot carries, stable per bot (from its colour)
  const seed = useMemo(() => [...color].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [color])
  // most bots carry the assault rifle, every third an SMG (both automatic, matching how bots fire)
  const gunKind: BotGunKind = gun ?? (seed % 3 === 0 ? 'smg' : 'rifle')
  const gunModel = useGLTF(botGunUrl(gunKind))
  const { root, mixer, actions, mats, botGun, arms, spine, neckBone, headBone, breath } = useMemo(() => {
    const root = cloneSkinned(gltf.scene)
    root.scale.setScalar(MODEL_SCALE)
    if (mask) wearMask(root, mask)
    if (SNOW) wearWinter(root, !display) // goggles, parka collar, red armband on the enemy
    const mats: THREE.MeshStandardMaterial[] = []
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.raycast = noRay
      m.castShadow = !m.userData.mask // the head under it already casts the shadow
      // a bot out of view is not drawn. Its sphere is the unposed model's, doubled for crouching, lunging and lying
      // dead. Not SkinnedMesh.computeBoundingSphere: that poses every vertex, and for all bots it took ~40 s to load
      const skinned = m as THREE.SkinnedMesh
      if (skinned.isSkinnedMesh) {
        if (!skinned.geometry.boundingSphere) skinned.geometry.computeBoundingSphere()
        skinned.boundingSphere = skinned.geometry.boundingSphere!.clone()
        skinned.boundingSphere.radius *= 2
      }
      const list = (Array.isArray(m.material) ? m.material : [m.material]).map((src) => {
        const c = (src as THREE.MeshStandardMaterial).clone()
        if (LOW_QUALITY && !m.userData.mask) {
          // weak GPUs read one texture a pixel, as the town does
          c.normalMap = c.roughnessMap = c.metalnessMap = null
          c.roughness = 0.9
          c.metalness = 0
        }
        // worn, dusty cloth: less saturated and a little darker than the clean generated textures, no sheen
        if (c.name === 'uniform' || c.name === 'vest' || c.name === 'helmet') c.roughness = Math.max(c.roughness, 0.95)
        if (SNOW) winterMaterial(c) // snow camouflage, white helmet cover, frosted boots
        else if (c.name === 'uniform' || c.name === 'vest' || c.name === 'helmet') c.color.multiply(WORN_TINT)
        mats.push(c)
        return c
      })
      m.material = Array.isArray(m.material) ? list : list[0]
    })
    const botGun = makeBotGun(gunModel.scene, gunKind, FLASH_TEX)
    const right = armRig(root, 'r')
    const left = armRig(root, 'l')
    const arms = right && left ? { right, left } : null
    const mixer = new THREE.AnimationMixer(root)
    const base = [...gltf.animations, ...extra.animations, ...rifle.animations, ...idleClips.animations]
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
    for (const n of ['death', 'hitChestUpper', 'hitHeadUpper', ...EXTRAS.map((e) => `${e}Upper`)]) {
      const a = actions[n]
      if (!a) continue
      a.setLoop(THREE.LoopOnce, 1)
      a.clampWhenFinished = true
    }
    for (const n of ['hitChestUpper', 'hitHeadUpper']) if (actions[n]) actions[n].timeScale = 1.4
    const spine = [root.getObjectByName('spine_02') ?? undefined, root.getObjectByName('spine_03') ?? undefined]
    const neckBone = root.getObjectByName('neck_01') ?? undefined
    const headBone = root.getObjectByName('Head') ?? undefined
    const breath = new THREE.Sprite(new THREE.SpriteMaterial({ map: BREATH_TEX, color: '#e8f0f8', transparent: true, opacity: 0, depthWrite: false }))
    breath.raycast = noRay // sprites throw when raycast without a camera, and the puff is never a target
    headBone?.add(breath)
    return { root, mixer, actions, mats, botGun, arms, spine, neckBone, headBone, breath }
  }, [gltf, extra, rifle, idleClips, gunModel, gunKind, mask])

  /** current blend weight of every action that is fading in, playing or fading out */
  const weights = useRef(new Map<string, number>())
  const lastHit = useRef(0)
  /** model-clock time the current flinch started (the bot only signals that a new hit happened) */
  const hitStart = useRef(-Infinity)
  const wasDead = useRef(false)
  const clock = useRef(0)
  const twist = useRef(0)
  // per soldier (a new gun makes a new one): frames since it appeared, the gun's place in the hand, the extra now playing
  const head = useRef(0)
  const session = useMemo(() => ({ n: 0, offset: handOffset(), extra: null as string | null, extraAt: 0, nextAt: EXTRA_MIN_SEC + Math.random() * EXTRA_SPREAD_SEC }), [root])
  const phase = useMemo(() => (seed % 34) / 10, [seed]) // each bot breathes out of step with the others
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
      // the lobby soldier stands in the authored shooting stance (hips, legs and feet from the idle clip), bots use the locomotion legs
      add(display ? 'rifleIdleLower' : `${legs}Lower`, 1)
      if (display) {
        // a real idle clip, with an extra laid over it now and then
        let ew = 0
        const now = clock.current
        if (session.extra) {
          const dur = actions[`${session.extra}Upper`].getClip().duration
          const since = now - session.extraAt
          if (since >= dur) {
            session.extra = null
            session.nextAt = now + EXTRA_MIN_SEC + Math.random() * EXTRA_SPREAD_SEC
          } else ew = Math.min(1, since / EXTRA_FADE_SEC, (dur - since) / EXTRA_FADE_SEC)
        } else if (now >= session.nextAt) {
          session.extra = EXTRAS[Math.floor(Math.random() * EXTRAS.length)]
          session.extraAt = now
          actions[`${session.extra}Upper`].reset().play()
        }
        add('rifleIdleUpper', 1 - ew)
        if (session.extra) add(`${session.extra}Upper`, ew)
      } else if (l.upperAim && !l.reloading) {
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
      if (!a.isRunning() && !a.getClip().name.startsWith('hit') && name !== 'death' && !EXTRAS.some((e) => name.startsWith(e))) a.play()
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
    // breath: a pale puff in front of the mouth every few seconds, drifting up and out on the wind
    const age = (clock.current + phase) % BREATH_EVERY
    const life = Math.min(1, age / BREATH_LIFE)
    breath.visible = SNOW && !dead && age < BREATH_LIFE
    breath.material.opacity = 0.35 * Math.sin(life * Math.PI)
    breath.position.set(0.02 + life * 0.1, 0.01 + life * 0.1, 0.13 + life * 0.22)
    breath.scale.setScalar(0.05 + life * 0.2)
    // turn the chest back toward the target (or the noise being checked) after the clip has posed it
    twist.current += (l.twist - twist.current) * Math.min(1, dt * 8)
    if (Math.abs(twist.current) > 0.01) for (const bone of spine) twistBone(bone, twist.current / spine.length)
    if (display) {
      // head (and a share of the neck) turned toward the viewer or the mouse, over whatever the clip did
      head.current += ((l.headYaw ?? 0) - head.current) * Math.min(1, dt * 6)
      twistBone(neckBone, head.current * 0.35)
      twistBone(headBone, head.current * 0.65)
    }
    const h = holder.current
    if (h) h.rotation.y += (Math.PI + l.turn - h.rotation.y) * Math.min(1, dt * 10)
    // the clips hold a pistol: put the long gun at the shoulder and both hands on it
    if (h && arms) {
      if (!dead) {
        h.updateMatrixWorld(true)
        const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion())).applyAxisAngle(UP, twist.current)
        // display: gun in the right hand's space, left hand solved onto it (until the hand's offset is measured, the shoulder hold stands in)
        if (display) holdInHand(botGun, arms.right, arms.left, session.offset)
        else holdGun(botGun, arms.right, arms.left, facing, l.upperAim || l.anim === 'shoot', l.aimPitch, l.reloading, dt, hold.current, VEST_CLEAR)
      }
    }
    // measure the posed character once and scale it to a real person's height
    session.n += 1
    if (session.n === 3) {
      root.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(root, true)
      const height = box.max.y - box.min.y
      if (height > 0.3) root.scale.multiplyScalar(THREE.MathUtils.clamp(TARGET_HEIGHT / height, 0.7, 1.6))
      if (display) {
        // boots flat on the ground plane: not floating, not sinking
        root.updateMatrixWorld(true)
        root.position.y -= new THREE.Box3().setFromObject(root, true).min.y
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


const BREATH_EVERY = 3.4 // seconds between breaths
const BREATH_LIFE = 1.6 // seconds a puff lasts
const BREATH_TEX = (() => {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')
  if (!g) return null
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(c)
})()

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


useGLTF.preload('/models/soldier.glb')
useGLTF.preload('/models/bot_rifle.glb')
useGLTF.preload(botGunUrl('rifle'))
useGLTF.preload(botGunUrl('smg'))
