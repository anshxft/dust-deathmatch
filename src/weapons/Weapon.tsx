import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { MOVE } from '../player/movement'
import { EJECT, moverAngle, RELOAD_CUES, RELOAD_STYLE, reloadPose, type GunParts } from './reloadPose'
import { registerTracer } from './fxBus'
import { casing, impact, impactFor, muzzleSmoke, type Vec3 } from './particles'
import { ViewArms, type ArmsUpdate } from './ViewArms'
import { dressGun } from './gunLook'
import { useGLTF } from '@react-three/drei'
import type { PlayerHandle } from '../player/Player'
import { sfx, type SfxName } from '../audio/sfx'
import { getHud, setHud } from '../ui/hudStore'
import { emitShot, livingActors } from '../bots/actors'
import { isMatchOver } from '../game/matchStore'
import { damageMult, registerRefill } from '../game/effects'
import { canTake, ITEM_NAMES, nearestItem, takeItem } from '../game/crateLoot'
import { damageFor, gunDt, initGun, recoilAt, spreadFor, tickGun, type GunState } from './gun'
import { applySpread, castShot, FX_LAYER, RENDER_LAYERS, VIEWMODEL_LAYER } from './hitscan'
import { DEFAULT_GUNS, DRAW_SEC, grantGun, GRENADE_KINDS, GRENADE_SLOT, GUN_SLOT, GUNS, isEmptySlot, KNIFE_SLOT, restoreGuns, slotAfterDrop, wheelStep, type GunId } from './loadout'
import { addDrop, nearestDrop, removeDrop } from '../game/droppedGuns'
import { handOnLadder, LADDER_YAW } from '../map/ladder'
import { mountScope, useScopeModels } from '../game/scopeMesh'
import { isDoorOpen, nearestDoor, toggleDoor } from '../game/doors'
import { addScopeDrop, nearestScope, removeScopeDrop, SCOPE_FITS, SCOPE_KINDS, SCOPE_NAMES, SCOPE_ZOOM, scopeTarget, zoomFov, type Attached, type Optic, type ScopeKind } from '../game/scopes'
import { HANDOVER, scopeView, stepRaise } from './scopeView'
import { getChain } from '../chain/chainStore'
import { isBackstab, KNIFE, KNIFE_RANGE_M, knifeDamage, type KnifeAttack } from './knife'
import { arsenal, NADE_NAMES, refillGrenades } from './arsenal'
import { damageTarget } from './targets'
import { MAX_PIERCES, WALLBANG_MULT } from './wallbang'

type Props = { player: RefObject<PlayerHandle | null> }

/** Field of view the gun and arms are drawn for, whatever the world camera is doing. */
const VIEWMODEL_FOV = 75
const VM_TAN = Math.tan((VIEWMODEL_FOV * Math.PI) / 360)

const DECALS = 64
const PUFFS = 24
const MUZZLE_SEC = 0.05
/** Hands on the ladder: turned to face the rungs, fingers up and over them. */
const LADDER_GRIP = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.0, LADDER_YAW, 0, 'YXZ'))
/** Camera-space shot origin when no gun is drawn (scoped in): a little below-right of the eye. */
const NO_MUZZLE = new THREE.Vector3(0.12, -0.1, -0.5)
const TRACERS = 12
const TRACER_SEC = 0.06
/** Viewmodel gun lengths (m). back: long guns sit this far toward the eye so the receiver fills the hands. */
export const GUN_MODELS: Record<GunId | 'knife', { url: string; len: number; back: number }> = {
  rifle: { url: '/models/rifle.glb', len: 0.82, back: 0.14 },
  pistol: { url: '/models/revolver.glb', len: 0.34, back: 0 },
  sniper: { url: '/models/sniper.glb', len: 1.12, back: 0.18 },
  smg: { url: '/models/smg.glb', len: 0.64, back: 0.08 },
  shotgun: { url: '/models/shotgun.glb', len: 0.98, back: 0.16 },
  double: { url: '/models/double.glb', len: 0.94, back: 0.15 },
  heavy: { url: '/models/heavypistol.glb', len: 0.33, back: 0 },
  knife: { url: '/models/knife.glb', len: 0.3, back: 0 },
  m4: { url: '/models/m4.glb', len: 0.82, back: 0.13 },
  lever: { url: '/models/lever.glb', len: 0.96, back: 0.16 },
  tommy: { url: '/models/tommy.glb', len: 0.76, back: 0.12 },
  lmg: { url: '/models/lmg.glb', len: 1.02, back: 0.16 },
  mauser: { url: '/models/mauser.glb', len: 0.3, back: 0 },
}
type ModelKey = keyof typeof GUN_MODELS
const SHOT_SFX: Record<GunId, SfxName> = {
  rifle: 'shot', pistol: 'shot_pistol', sniper: 'shot_sniper', smg: 'shot_smg', shotgun: 'shot_shotgun', heavy: 'shot_heavy',
  double: 'shot_shotgun', m4: 'shot', lever: 'shot_sniper', tommy: 'shot_smg', lmg: 'shot_heavy', mauser: 'shot_pistol',
}
/** Gap kept between the eye and the back of the gun while aiming (m). */
const ADS_CLEAR = 0.16
/** How far ahead of the eye the gun sits at the hip (m): far enough that the whole gun reads, not just its stock. */
const HIP_Z = -0.46
const HIP_YAW = 0.12
const HIP_CANT = 0.06
const HIP_PITCH = 0.03
const MODEL_KEYS = Object.keys(GUN_MODELS) as ModelKey[]
const allGuns = () => Object.fromEntries(Object.values(GUNS).map((g) => [g.id, initGun(g.spec)])) as Record<GunId, GunState>

/** Why a scope on the floor cannot be used right now. */
function scopeHint(kind: ScopeKind, carried: ReadonlyArray<GunId | null>, attached: Attached): string {
  if (carried.some((g) => g && attached[g] === kind)) return 'already fitted'
  const takes = (Object.keys(SCOPE_FITS) as GunId[]).filter((g) => SCOPE_FITS[g].includes(kind))
  return `only fits ${takes.map((g) => GUNS[g].name).join(' / ')}`
}

type V3 = [number, number, number]
type GunPoints = { grip: V3; support: V3; muzzle: V3; sight: V3; mag: V3 | null }
/** guns.py's pt_* points (grip, support hand, muzzle, sight line) in each gun group's space, read when the model loads. */
const POINTS: Partial<Record<ModelKey, GunPoints>> = {}
/** The hinged barrel node of break-open guns ('break' in the GLB, origin on the hinge pin). */
const BREAKS: Partial<Record<ModelKey, THREE.Object3D>> = {}
/** Detachable box magazine ('mag' in the GLB) and where it sits when seated. */
const MAGS: Partial<Record<ModelKey, { node: THREE.Object3D; rest: THREE.Vector3 }>> = {}

/**
 * Long guns are drawn shorter than life (len) but the arms longer (ViewArms ARM_SCALE), so at true proportions the
 * gun looks thin in the hands: first person draws it chunkier (width, height) so it holds the screen and fills the grip.
 */
const BULK: Record<ModelKey, [number, number]> = {
  rifle: [1.4, 1.3],
  smg: [1.4, 1.3],
  sniper: [1.4, 1.3],
  shotgun: [1.4, 1.3],
  double: [1.4, 1.3],
  pistol: [1.4, 1.3],
  heavy: [1.4, 1.3],
  knife: [1.4, 1.3],
  m4: [1.4, 1.3],
  lever: [1.4, 1.3],
  tommy: [1.4, 1.3],
  lmg: [1.4, 1.3],
  mauser: [1.4, 1.3],
}

function GunModel({ url, len, modelKey }: { url: string; len: number; modelKey: ModelKey }) {
  const { scene } = useGLTF(url)
  const sights = useScopeModels()
  const { obj, pts } = useMemo(() => {
    const g = scene.clone()
    g.rotation.y = Math.PI / 2 // models point along +X
    const holder = new THREE.Group()
    holder.add(g)
    const box = new THREE.Box3().setFromObject(holder) // meshes only: the pt_* empties have no geometry
    const size = box.getSize(new THREE.Vector3())
    g.position.sub(box.getCenter(new THREE.Vector3()))
    const scale = len / Math.max(size.x, size.y, size.z)
    // every scope this gun takes is clamped on hidden; the frame loop shows the attached one
    if (modelKey !== 'knife') for (const kind of SCOPE_FITS[modelKey]) {
      const att = mountScope(g, modelKey, kind, sights[kind])
      if (att) att.visible = false
    }
    dressGun(g, scale)
    const [bx, by] = BULK[modelKey]
    holder.scale.set(scale * bx, scale * by, scale)
    holder.updateMatrixWorld(true)
    const at = (name: string): V3 => {
      const o = g.getObjectByName(`pt_${name}`)
      return o ? (o.getWorldPosition(new THREE.Vector3()).toArray() as V3) : [0, 0, 0]
    }
    const magNode = g.getObjectByName('mag')
    const mag = magNode ? (new THREE.Box3().setFromObject(magNode).getCenter(new THREE.Vector3()).toArray() as V3) : null
    const p: GunPoints = { grip: at('grip'), support: at('support'), muzzle: at('muzzle'), sight: at('sight'), mag }
    POINTS[modelKey] = p
    holder.traverse((o) => {
      o.layers.set(VIEWMODEL_LAYER)
      ;(o as THREE.Mesh).raycast = () => {}
    })
    return { obj: holder, pts: p }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sights holds the cached GLTF scenes, which never change
  }, [scene, len, modelKey])
  // moving parts are looked up on the model that was actually mounted: dev mode builds the memo twice and drops one
  useEffect(() => {
    BREAKS[modelKey] = obj.getObjectByName('break')
    const mag = obj.getObjectByName('mag')
    if (mag) MAGS[modelKey] = { node: mag, rest: mag.position.clone() }
  }, [obj, modelKey])
  return (
    <>
      <primitive object={obj} />
      <Hands modelKey={modelKey} pts={pts} />
    </>
  )
}


const SLEEVE_2S = new THREE.MeshStandardMaterial({ color: '#4a4d3a', roughness: 0.95, side: THREE.DoubleSide })
const SKIN_2S = new THREE.MeshStandardMaterial({ color: '#c08a64', roughness: 0.7, side: THREE.DoubleSide })
const GLOVE = new THREE.MeshStandardMaterial({ color: '#232322', roughness: 0.75 })
const GLOVE_PAD = new THREE.MeshStandardMaterial({ color: '#3a3936', roughness: 0.6 })
/** share of the arm from the wrist that is bare forearm; the rest is sleeve */
const FOREARM_SHARE = 0.55
const PALM_GEO = new THREE.BoxGeometry(0.075, 0.03, 0.08)
const FINGER_GEO = new THREE.BoxGeometry(0.016, 0.017, 0.05)
const THUMB_GEO = new THREE.BoxGeometry(0.018, 0.018, 0.045)
const CUFF_GEO = new THREE.CylinderGeometry(0.043, 0.043, 0.03, 10, 1, true)
// open-ended: a capped cylinder's end disc used to fill the screen as a flat polygon when it reached the lens
const ARM_GEO = new THREE.CylinderGeometry(0.038, 0.045, 1, 10, 1, true)
/** A cartridge / speedloader in the support hand, for guns without a box magazine (theirs moves with the hand). */
const SHELL_GEO = new THREE.CylinderGeometry(0.013, 0.013, 0.065, 12).rotateX(Math.PI / 2)
const SHELL_MAT = new THREE.MeshStandardMaterial({ color: '#8a2f22', roughness: 0.45, metalness: 0.3 })
/** rifle and pistol cartridges are brass, not red shotgun shells */
const BRASS_MAT = new THREE.MeshStandardMaterial({ color: '#b8903c', roughness: 0.35, metalness: 0.8 })

/** Hand positions on each gun (viewmodel space, barrel along -Z) and the off-screen shoulders the arms run back to. */
/** Hand positions on each gun (guns.py's grip and support points) and the off-screen shoulders the arms run back to. */
function handPoses(key: ModelKey, pts: GunPoints): Array<{ hand: V3; shoulder: V3 }> {
  // shoulders sit below the view and in front of the camera (viewmodel space starts ~0.45 m ahead of it),
  // so no part of an arm can ever reach the lens
  const right: V3 = [0.2, -0.55, 0.28]
  const left: V3 = [-0.24, -0.55, 0.22]
  if (key === 'knife') return [{ hand: pts.grip, shoulder: right }]
  return [
    { hand: pts.grip, shoulder: right },
    { hand: pts.support, shoulder: left },
  ]
}

/** Where this gun's magazine and grip are from its support hand, so reloads reach the real parts. */
function gunParts(pts: GunPoints | undefined): GunParts | undefined {
  if (!pts) return undefined
  const from = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const mag = pts.mag ?? pts.grip
  return { mag: from(mag, pts.support), grip: from(pts.grip, pts.support) }
}

/** Simple first-person arms: a sleeve cylinder from shoulder to wrist and a gloved hand gripping the gun. */
function Hands({ modelKey, pts }: { modelKey: ModelKey; pts: GunPoints }) {
  const parts = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0)
    return handPoses(modelKey, pts).map(({ hand, shoulder }) => {
      const h = new THREE.Vector3(...hand)
      const sh = new THREE.Vector3(...shoulder)
      const wrist = h.clone().add(sh.clone().sub(h).normalize().multiplyScalar(0.06))
      const dir = sh.clone().sub(wrist)
      const elbow = wrist.clone().addScaledVector(dir, FOREARM_SHARE)
      return {
        forePos: wrist.clone().add(elbow).multiplyScalar(0.5).toArray() as V3,
        sleevePos: elbow.clone().add(sh).multiplyScalar(0.5).toArray() as V3,
        cuffPos: wrist.clone().addScaledVector(dir.clone().normalize(), 0.015).toArray() as V3,
        armQuat: new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
        foreLen: dir.length() * FOREARM_SHARE,
        sleeveLen: dir.length() * (1 - FOREARM_SHARE),
        hand,
        handQuat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), sh.clone().sub(h).normalize()),
      }
    })
  }, [modelKey, pts])
  const setLayer = (o: THREE.Object3D | null) => o?.traverse((c) => {
    c.layers.set(VIEWMODEL_LAYER)
    ;(c as THREE.Mesh).raycast = () => {}
  })
  return (
    <group ref={setLayer}>
      {parts.map((p, i) => (
        // the support (second) hand is animated during reloads and carries the fresh shell
        <group key={i} name={i === 1 ? 'supportHand' : 'gripHand'}>
          {/* bare forearm, sleeve toward the elbow, glove cuff at the wrist */}
          <mesh visible={false} geometry={ARM_GEO} material={SKIN_2S} position={p.forePos} quaternion={p.armQuat} scale={[0.9, p.foreLen, 0.9]} />
          <mesh visible={false} geometry={ARM_GEO} material={SLEEVE_2S} position={p.sleevePos} quaternion={p.armQuat} scale={[1.15, p.sleeveLen, 1.15]} />
          <mesh visible={false} geometry={CUFF_GEO} material={GLOVE} position={p.cuffPos} quaternion={p.armQuat} />
          {/* gloved hand: palm, four curled fingers wrapping the grip, thumb along the side */}
          <group name={i === 0 ? 'gripAnchor' : 'supportAnchor'} position={p.hand} quaternion={p.handQuat} visible={false}>
            <mesh geometry={PALM_GEO} material={GLOVE} />
            {[-0.027, -0.009, 0.009, 0.027].map((x) => (
              <mesh key={x} geometry={FINGER_GEO} material={GLOVE_PAD} position={[x, -0.02, -0.05]} rotation={[-1.0, 0, 0]} />
            ))}
            <mesh geometry={THUMB_GEO} material={GLOVE} position={[0.045, 0.004, -0.02]} rotation={[0, -0.6, 0]} />
          </group>
          {i === 1 && <mesh name="spareShell" geometry={SHELL_GEO} material={modelKey === 'lever' || modelKey === 'mauser' ? BRASS_MAT : SHELL_MAT} position={[p.hand[0], p.hand[1] + 0.07, p.hand[2]]} visible={false} />}
        </group>
      ))}
    </group>
  )
}

function flashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,250,220,1)')
    g.addColorStop(0.3, 'rgba(255,190,90,0.9)')
    g.addColorStop(1, 'rgba(255,120,30,0)')
    ctx.fillStyle = g
    // four-point star so the flash reads as a burst, not a ball
    ctx.beginPath()
    for (let i = 0; i < 8; i += 1) {
      const r = i % 2 ? 9 : 32
      const a = (i / 8) * Math.PI * 2
      ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r)
    }
    ctx.fill()
  }
  return new THREE.CanvasTexture(c)
}

type Spark = { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }
/** own: fired by the player. The pool is shared with the bots' shots. */
type Tracer = { line: THREE.Line; life: number; own: boolean }

type Puff = { mesh: THREE.Sprite; life: number }

/** Seconds after the last shot before the view drifts back, and how fast. */
const RECOVER_DELAY = 0.12
/** Overall kick on every gun's pattern (1 = full). */
const RECOIL_SCALE = 0.5
/** On the move the kick is eased further: the bob and wider spread already make it harder. */
const MOVING_KICK = 0.75
const BLOOD_DROPS = 36
/** How far ahead of the feet a dropped gun lands (m), pulled back if a wall is closer. */
const DROP_AHEAD = 1.3
/** Peak viewmodel sway in metres at run speed. */
const BOB_AMP = 0.014
const RECOVER_RATE = 6

export function Weapon({ player }: Props) {
  const { camera, scene } = useThree()
  const guns = useRef(allGuns())
  const slotGuns = useRef<Array<GunId | null>>([...DEFAULT_GUNS])
  const prevDrop = useRef(false)
  const prevUse = useRef(false)
  const knifeCd = useRef(0)
  const prevCycle = useRef(false)
  const prevKnife = useRef({ fire: false, aim: false })
  const wasDead = useRef(false)
  const slot = useRef(0)
  const shotAt = useRef(0)
  const drawLeft = useRef(0)
  const models = useRef<Partial<Record<ModelKey, THREE.Group | null>>>({})
  const kick = useRef(0)
  const aimBlend = useRef(0)
  const punch = useRef({ y: 0, p: 0 })
  const bobT = useRef(0)
  const lastRp = useRef(0)
  const armsApi = useRef<ArmsUpdate | null>(null)
  const muzzle = useRef(0)
  const viewmodel = useRef<THREE.Group>(null)
  const flash = useRef<THREE.Sprite>(null)
  const muzzleCam = useRef(NO_MUZZLE.clone())
  const attached = useRef<Attached>({})
  const flashMap = useMemo(flashTexture, [])
  const reloadT = useRef(0)
  const nextDecal = useRef(0)

  const decalGeo = useMemo(() => new THREE.PlaneGeometry(0.08, 0.08), [])
  const decalMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#2a2118', polygonOffset: true, polygonOffsetFactor: -4 }), [])
  // bullet holes: one instanced mesh (one draw call) instead of 64 separate quads
  const decals = useMemo(() => {
    const m = new THREE.InstancedMesh(decalGeo, decalMat, DECALS)
    m.count = 0
    m.layers.set(FX_LAYER)
    m.frustumCulled = false
    return m
  }, [decalGeo, decalMat])
  const decalSlot = useMemo(() => new THREE.Object3D(), [])
  const softDot = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const g = c.getContext('2d')
    if (g) {
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
      grad.addColorStop(0, 'rgba(255,255,255,1)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 32, 32)
    }
    return new THREE.CanvasTexture(c)
  }, [])
  const blood = useMemo<Spark[]>(() => {
    const geo = new THREE.SphereGeometry(0.025, 5, 4)
    const mat = new THREE.MeshBasicMaterial({ color: '#7a0a08' })
    return Array.from({ length: BLOOD_DROPS }, () => {
      const m = new THREE.Mesh(geo, mat)
      m.visible = false
      m.layers.set(FX_LAYER)
      return { mesh: m, vel: new THREE.Vector3(), life: 0 }
    })
  }, [])
  const nextBlood = useRef(0)
  const puffs = useMemo<Puff[]>(
    () =>
      Array.from({ length: PUFFS }, () => {
        // soft billboard (a low-poly ball read as a flat polygon when it spawned near the camera)
        const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: '#cbb08a', transparent: true, opacity: 0, depthWrite: false }))
        m.visible = false // spent puffs are hidden, not drawn at zero opacity
        m.layers.set(FX_LAYER)
        return { mesh: m, life: 0 }
      }),
    [],
  )
  const nextPuff = useRef(0)
  const tracers = useMemo<Tracer[]>(
    () =>
      Array.from({ length: TRACERS }, () => {
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
        const mat = new THREE.LineBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
        const line = new THREE.Line(geo, mat)
        line.frustumCulled = false
        line.visible = false
        line.layers.set(FX_LAYER)
        return { line, life: 0, own: false }
      }),
    [],
  )
  const nextTracer = useRef(0)

  useEffect(() => {
    RENDER_LAYERS.forEach((l) => camera.layers.enable(l))
    const fx = new THREE.Group()
    fx.add(decals)
    puffs.forEach((p) => fx.add(p.mesh))
    blood.forEach((p) => fx.add(p.mesh))
    tracers.forEach((t) => fx.add(t.line))
    scene.add(fx)
    viewmodel.current?.traverse((o) => o.layers.set(VIEWMODEL_LAYER))
    const offRefill = registerRefill(() => {
      guns.current = allGuns()
      refillGrenades()
    })
    return () => {
      offRefill()
      scene.remove(fx)
    }
  }, [camera, scene, decals, puffs, blood, tracers])

  const spawnImpact = (point: THREE.Vector3, normal: THREE.Vector3 | null, onTarget: boolean, surface?: string) => {
    const at = point.toArray() as Vec3
    if (!onTarget) {
      // world: what the surface throws (sand dust, wood splinters, stone chips, metal sparks) and a bullet hole
      impact(impactFor(surface), at, (normal ?? new THREE.Vector3(0, 1, 0)).toArray() as Vec3)
      if (!normal) return
      decalSlot.position.copy(point).addScaledVector(normal, 0.01)
      decalSlot.lookAt(point.clone().add(normal))
      decalSlot.updateMatrix()
      decals.setMatrixAt(nextDecal.current, decalSlot.matrix)
      decals.instanceMatrix.needsUpdate = true
      nextDecal.current = (nextDecal.current + 1) % DECALS
      decals.count = Math.min(DECALS, decals.count + 1)
      return
    }
    // flesh: red mist plus droplets thrown out of the far side
    impact('flesh', at, camera.position.clone().sub(point).normalize().toArray() as Vec3)
    const p = puffs[nextPuff.current]
    nextPuff.current = (nextPuff.current + 1) % PUFFS
    p.mesh.position.copy(point)
    p.mesh.scale.setScalar(0.35)
    p.mesh.material.color.set('#9b1410')
    p.life = 0.45
    p.mesh.visible = true
    const away = camera.position.clone().sub(point).normalize().negate()
    for (let i = 0; i < 6; i += 1) {
      const b = blood[nextBlood.current]
      nextBlood.current = (nextBlood.current + 1) % BLOOD_DROPS
      b.mesh.position.copy(point)
      b.vel.copy(away).multiplyScalar(1.5 + Math.random() * 2).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 1.5, Math.random() - 0.5).multiplyScalar(2))
      b.life = 0.7
      b.mesh.visible = true
    }
  }

  const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3, own = false) => {
    const t = tracers[nextTracer.current]
    nextTracer.current = (nextTracer.current + 1) % TRACERS
    const pos = t.line.geometry.attributes.position as THREE.BufferAttribute
    pos.setXYZ(0, from.x, from.y, from.z)
    pos.setXYZ(1, to.x, to.y, to.z)
    pos.needsUpdate = true
    t.life = TRACER_SEC
    t.own = own
    t.line.visible = true
  }
  const tracerRef = useRef(spawnTracer)
  tracerRef.current = spawnTracer
  useEffect(() => registerTracer((a, b) => tracerRef.current(a, b)), [])

  useFrame((_, rawDt) => {
    const pl = player.current
    if (!pl) return
    const dt = Math.min(rawDt, 1 / 30)
    const inp = pl.input()

    const dead = pl.isDead()
    if (wasDead.current && !dead) {
      refillGrenades()
      for (const [i, id] of restoreGuns(slotGuns.current).entries()) if (!slotGuns.current[i]) guns.current[id] = initGun(GUNS[id].spec)
      slotGuns.current = restoreGuns(slotGuns.current)
    }
    wasDead.current = dead

    // switching: number keys, mouse wheel (steps through grenade types), G cycles grenades
    let sel = { slot: slot.current, nade: arsenal.nade }
    if (inp.slot !== null && !isEmptySlot(slotGuns.current, inp.slot)) sel = { slot: inp.slot, nade: sel.nade }
    sel = wheelStep(sel, pl.takeWheel(), slotGuns.current)
    if (inp.cycleNade && !prevCycle.current) sel = { slot: GRENADE_SLOT, nade: sel.slot === GRENADE_SLOT ? (sel.nade + 1) % GRENADE_KINDS.length : sel.nade }
    prevCycle.current = inp.cycleNade

    // X drops the gun in hand. F does one thing per press: a crate in reach wins, then whatever lies closest to your feet
    const held = slot.current < GRENADE_SLOT ? slotGuns.current[slot.current] : null
    const alive = !dead && !isMatchOver()
    const feet = pl.getFeet()
    if (inp.drop && !prevDrop.current && alive && held) {
      const eye = pl.getEye()
      const ahead = new THREE.Vector3(eye.direction.x, 0, eye.direction.z).normalize()
      const world = scene.getObjectByName('world')
      const wall = world ? castShot(eye.position, ahead, [world], DROP_AHEAD + 0.3, 'player') : null
      const reach = wall ? Math.max(0, wall.distance - 0.3) : DROP_AHEAD
      addDrop(held, guns.current[held].ammo, [feet.x + ahead.x * reach, feet.y, feet.z + ahead.z * reach], attached.current[held])
      attached.current = { ...attached.current, [held]: undefined }
      slotGuns.current = slotGuns.current.map((g, i) => (i === slot.current ? null : g))
      sel = { slot: slotAfterDrop(slotGuns.current), nade: sel.nade }
      sfx.play('switch')
    }
    prevDrop.current = inp.drop
    const gunHere = alive ? nearestDrop(feet) : null
    const scopeHere = alive ? nearestScope(feet) : null
    const itemHere = alive ? nearestItem(feet) : null
    const fits = scopeHere ? scopeTarget(scopeHere.kind, held, slotGuns.current, attached.current) : null
    const away = (d: { pos: [number, number, number] }) => Math.hypot(feet.x - d.pos[0], feet.z - d.pos[2])
    const pick = [gunHere, fits ? scopeHere : null, itemHere && canTake(itemHere, getHud().hp) ? itemHere : null]
      .filter((d) => d !== null)
      .sort((a, b) => away(a) - away(b))[0]
    const near = pick && pick === gunHere ? gunHere : null
    const loose = scopeHere && (pick === scopeHere || !pick) ? scopeHere : null
    const item = pick && pick === itemHere ? itemHere : null
    const target = loose ? fits : null
    const door = alive && !pick ? nearestDoor(feet) : null
    if (inp.interact && !prevUse.current && getChain().nearCrate === null) {
      if (near) {
        const to = GUN_SLOT[near.gun]
        const old = slotGuns.current[to]
        removeDrop(near.key)
        if (old) addDrop(old, guns.current[old].ammo, near.pos, attached.current[old])
        slotGuns.current = grantGun(slotGuns.current, near.gun)
        guns.current = { ...guns.current, [near.gun]: { ...initGun(GUNS[near.gun].spec), ammo: near.ammo } }
        attached.current = { ...attached.current, [near.gun]: near.scope }
        sel = { slot: to, nade: sel.nade }
        drawLeft.current = DRAW_SEC // also when the new gun lands in the slot already in hand
        sfx.play('switch')
      } else if (loose && target) {
        removeScopeDrop(loose.key)
        const old = attached.current[target]
        if (old) addScopeDrop(old, loose.pos) // swapping: the other scope stays on the floor
        attached.current = { ...attached.current, [target]: loose.kind }
        sfx.play('switch')
      } else if (item) {
        takeItem(item)
        sfx.play('switch')
      } else if (door !== null) toggleDoor(door, livingActors().map((a) => a.feet()), feet)
    }
    prevUse.current = inp.interact
    setHud({
      useText: near ? `pick up ${GUNS[near.gun].name}` : loose && target ? `fit the ${SCOPE_NAMES[loose.kind]} on your ${GUNS[target].name}` : item ? `take the ${ITEM_NAMES[item.kind]}` : door !== null ? `${isDoorOpen(door) ? 'close' : 'open'} the door` : null,
      useHint: pl.getClimb() !== null ? 'W climb up · S climb down · Space let go' : loose && !target ? `${SCOPE_NAMES[loose.kind]}: ${scopeHint(loose.kind, slotGuns.current, attached.current)}` : null,
    })

    if (sel.slot !== slot.current) {
      const oldGun = slot.current < GRENADE_SLOT ? slotGuns.current[slot.current] : null
      if (oldGun) guns.current[oldGun] = { ...guns.current[oldGun], reloadLeft: 0, triggerHeld: true } // switching cancels reload
      slot.current = sel.slot
      drawLeft.current = DRAW_SEC
      sfx.play('switch')
    } else if (sel.nade !== arsenal.nade) sfx.play('switch')
    arsenal.slot = sel.slot
    arsenal.nade = sel.nade
    drawLeft.current = Math.max(0, drawLeft.current - dt)

    const sprinting = pl.isSprinting()
    // both hands are on the ladder: no gun, no firing
    const climb = pl.getClimb()
    const ready = !dead && !isMatchOver() && drawLeft.current === 0 && climb === null
    const aiming = pl.isAiming()
    const gunId = slot.current < GRENADE_SLOT ? slotGuns.current[slot.current] : null
    const modelKey: ModelKey | null = gunId ?? (slot.current === KNIFE_SLOT ? 'knife' : null)
    const slotNames = [...slotGuns.current.map((g) => (g ? GUNS[g].name : '—')), NADE_NAMES[arsenal.nade], 'Knife']
    const shootables = () => [scene.getObjectByName('world'), scene.getObjectByName('targets')].filter((o): o is THREE.Object3D => !!o)
    const report = (res: ReturnType<typeof damageTarget>, head: boolean) => {
      if (res === 'ignored') return
      sfx.play(res === 'kill' ? 'kill' : head ? 'headshot' : 'hit')
      setHud({ hit: { kind: res === 'kill' ? 'kill' : head ? 'head' : 'body', at: performance.now() } })
    }
    // the scope takes RAISE_SEC up and down; a change of gun, death or a ladder drops it at once
    const optic: Optic | null = !gunId ? null : gunId === 'sniper' ? 'sniper' : (attached.current[gunId] ?? null)
    scopeView.t = optic && !dead && climb === null ? stepRaise(scopeView.t, aiming, rawDt) : 0
    const scoped = optic && scopeView.t > HANDOVER ? optic : null
    let spread = 0
    let reloading = false

    if (gunId) {
      const spec = GUNS[gunId].spec
      const before = guns.current[gunId]
      const { state, shots } = tickGun(before, spec, gunDt(rawDt), inp.fire && ready && !sprinting, inp.reload)
      guns.current[gunId] = state
      reloading = state.reloadLeft > 0
      spread = spreadFor(spec, pl.getSpeed(), pl.isOnGround(), pl.isCrouching() || pl.isProne(), pl.isWalking()) * (aiming ? spec.aimSpreadMult : 1)
      for (let s = 0; s < shots; s += 1) {
        const [ky, kp] = recoilAt(spec, before.shotIndex + s)
        // the same angle looks several times bigger through a zoomed view, so the kick shrinks with the field of view
        const zoom = camera instanceof THREE.PerspectiveCamera ? Math.min(1, Math.tan((camera.fov * Math.PI) / 360) / VM_TAN) : 1
        const k = RECOIL_SCALE * zoom * (pl.getSpeed() > 0.5 ? MOVING_KICK : 1)
        pl.addLookKick(ky * k, kp * k)
        punch.current.y += ky * k
        punch.current.p += kp * k
        const eye = pl.getEye()
        emitShot(eye.position.toArray() as [number, number, number], 'player', performance.now() / 1000)
        kick.current = 1
        if (scoped) scopeView.kick = 1
        sfx.play(SHOT_SFX[gunId])
        shotAt.current = performance.now()
        sfx.play('tail')
        muzzle.current = MUZZLE_SEC
        const muzzleWorld = muzzleCam.current.clone().applyQuaternion(camera.quaternion).add(eye.position)
        // through glass the hidden gun's muzzle is off to the side: the tracer starts just under the crosshair instead
        // (the drop shrinks with `zoom`, or a narrow view would push it down the screen)
        const tracerFrom = scoped
          ? eye.position.clone().addScaledVector(eye.direction, 1.5).add(new THREE.Vector3(0, -0.05 * zoom, 0).applyQuaternion(camera.quaternion))
          : muzzleWorld
        if (!scoped) muzzleSmoke(muzzleWorld.toArray() as Vec3, eye.direction.toArray() as Vec3)
        // spent case flicks out of the ejection port, to the right of the gun
        const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
        if (!scoped) casing(eye.position.clone().add(new THREE.Vector3(0.1, -0.12, -0.3).applyQuaternion(camera.quaternion)).toArray() as Vec3, rightDir.toArray() as Vec3)
        const world = shootables()
        for (let p = 0; p < (spec.pellets ?? 1); p += 1) {
          const dir = applySpread(eye.direction, spread, Math.random)
          const hit = castShot(eye.position, dir, world, 300, 'player', MAX_PIERCES)
          if (p < 3) spawnTracer(tracerFrom, hit ? hit.point : eye.position.clone().addScaledVector(dir, 120), true)
          if (!hit) continue
          spawnImpact(hit.point, hit.normal, hit.targetId !== null, hit.surface)
          if (!hit.targetId) continue
          const dmg = Math.round(damageFor(spec, hit.distance, hit.isHead) * damageMult() * WALLBANG_MULT ** hit.wallbangs)
          report(damageTarget(hit.targetId, dmg, hit.isHead, 'player'), hit.isHead)
        }
      }
      // view recovers toward where you aimed once the spray stops (aim punch)
      if (state.sinceLastShot > RECOVER_DELAY) {
        const k = Math.min(1, dt * RECOVER_RATE)
        pl.addLookKick(-punch.current.y * k, -punch.current.p * k)
        punch.current = { y: punch.current.y * (1 - k), p: punch.current.p * (1 - k) }
      }
      const scope = attached.current[gunId]
      setHud({ ammo: state.ammo, mag: spec.magSize, aimFov: optic ? zoomFov(SCOPE_ZOOM[optic]) : spec.aimFov, gunName: scope ? `${GUNS[gunId].name} · ${scope}` : GUNS[gunId].name })
    } else if (slot.current === KNIFE_SLOT) {
      knifeCd.current = Math.max(0, knifeCd.current - dt)
      const pressed: KnifeAttack | null = inp.fire && !prevKnife.current.fire ? 'slash' : inp.aim && !prevKnife.current.aim ? 'stab' : null
      prevKnife.current = { fire: inp.fire, aim: inp.aim }
      if (pressed && ready && knifeCd.current === 0) {
        knifeCd.current = KNIFE[pressed].interval
        kick.current = 1
        sfx.play('switch')
        const eye = pl.getEye()
        const hit = castShot(eye.position, eye.direction, shootables(), KNIFE_RANGE_M, 'player')
        if (hit) spawnImpact(hit.point, hit.normal, hit.targetId !== null, hit.surface)
        if (hit?.targetId) {
          const victim = livingActors().find((a) => a.id === hit.targetId)
          const face = victim?.facing?.()
          const vf = victim?.feet()
          const me = pl.getFeet()
          const back = !!(face && vf && isBackstab(face, [vf.x, vf.z], [me.x, me.z]))
          report(damageTarget(hit.targetId, Math.round(knifeDamage(pressed, back) * damageMult()), false, 'player'), back)
        }
      }
      setHud({ ammo: 0, mag: 0, aimFov: 75, gunName: 'Knife' })
    } else {
      setHud({ ammo: arsenal.counts[arsenal.nade], mag: 1, aimFov: 75, gunName: NADE_NAMES[arsenal.nade] })
    }
    aimBlend.current += ((aiming && gunId ? 1 : 0) - aimBlend.current) * Math.min(1, dt * 14)
    setHud({ reloading, spread: Math.round(spread * 200) / 200, aiming: aiming && !!gunId, scoped, slot: slot.current, slotNames })

    // effects
    for (const p of puffs) {
      if (p.life <= 0) continue
      p.life -= dt
      p.mesh.scale.multiplyScalar(1 + dt * 4)
      ;p.mesh.material.opacity = Math.max(0, p.life / 0.45) * 0.7
      if (p.life <= 0) p.mesh.visible = false
    }
    for (const b of blood) {
      if (b.life <= 0) continue
      b.life -= dt
      b.vel.y -= 9.8 * dt
      b.mesh.position.addScaledVector(b.vel, dt)
      if (b.life <= 0 || b.mesh.position.y < 0.02) b.mesh.visible = false
    }
    for (const t of tracers) {
      if (t.life <= 0) continue
      t.life -= dt
      ;(t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / TRACER_SEC) * 0.8
      if (t.life <= 0) t.line.visible = false
    }
    muzzle.current = Math.max(0, muzzle.current - dt)
    if (flash.current) {
      const f = flash.current
      f.visible = muzzle.current > 0 && !scoped
      const mp = modelKey ? POINTS[modelKey]?.muzzle : undefined
      f.position.set(mp ? mp[0] : 0, mp ? mp[1] : 0, mp && modelKey ? mp[2] + GUN_MODELS[modelKey].back : 0)
      if (f.visible) {
        f.material.rotation = Math.random() * Math.PI
        f.scale.setScalar(0.12 + Math.random() * 0.06)
      }
    }
    reloadT.current = reloading ? Math.min(1, reloadT.current + dt * 6) : Math.max(0, reloadT.current - dt * 6)
    const rp = gunId && reloading ? 1 - guns.current[gunId].reloadLeft / GUNS[gunId].spec.reloadSec : 0
    // each gun reloads its own way (mag swap, revolver cylinder, bolt action, shell by shell)
    const style = gunId ? RELOAD_STYLE[gunId] : 'rifle'
    const parts = gunParts(modelKey ? POINTS[modelKey] : undefined)
    const pose = reloadPose(style, rp, parts)
    const brk = modelKey ? BREAKS[modelKey] : undefined
    if (brk) brk.rotation.z = moverAngle(style, rp, (performance.now() - shotAt.current) / 1000)
    // reload sounds land on the motion: magazine out, magazine in, bolt / slide / pump
    if (gunId && reloading) {
      for (const c of RELOAD_CUES[style]) if (lastRp.current < c.at && rp >= c.at) sfx.play(c.sfx, 0.9)
    }
    const eject = reloading ? EJECT[style] : undefined
    const ejectNow = eject && lastRp.current < eject.at && rp >= eject.at ? eject.count : 0
    lastRp.current = reloading ? rp : 0
    kick.current = Math.max(0, kick.current - dt * 14)

    const vm = viewmodel.current
    if (vm) {
      vm.position.copy(camera.position)
      vm.quaternion.copy(camera.quaternion)
      const reloadDip = (modelKey ? 0 : 0.5) + reloadT.current * 0.03 + (sprinting ? 0.08 : drawLeft.current * 0.5)
      for (const k of MODEL_KEYS) {
        const m = models.current[k]
        if (m) m.visible = k === modelKey && !scoped && !dead && climb === null
      }
      // reloading lowers the gun off the sights so the work is seen, even with aim held
      const a = aimBlend.current * (1 - reloadT.current)
      // walk/run bob: a figure-eight sway tied to ground speed, mostly gone while aiming
      const speed = pl.isOnGround() ? pl.getSpeed() : 0
      bobT.current += dt * (4 + speed * 1.1)
      const bob = Math.min(speed / MOVE.runSpeed, 1.5) * BOB_AMP * (1 - a * 0.85) * (kick.current > 0 ? 0.35 : 1)
      vm.translateX(Math.sin(bobT.current) * bob)
      vm.translateY(-Math.abs(Math.cos(bobT.current)) * bob * 0.8)
      vm.rotateZ(Math.sin(bobT.current) * bob * 1.4)
      // aiming brings the gun in so the red dot (or the iron sights) lands on the screen centre. Sideways too: models
      // are centred on their bounding box, so a gun with a handle on one side has its sight line off to the other
      const sight = modelKey ? POINTS[modelKey]?.sight : undefined
      vm.translateX(THREE.MathUtils.lerp(0.14, sight ? -sight[0] : 0, a) + pose.at[0])
      const aimY = sight ? -sight[1] : -0.112
      // a handgun is short: at the long guns' height both hands sit below the screen and it seems to float
      const handgun = modelKey === 'pistol' || modelKey === 'heavy' || modelKey === 'mauser'
      vm.translateY(THREE.MathUtils.lerp(handgun ? -0.2 : -0.27, aimY, a) - reloadDip + pose.at[1])
      // ADS: pull the gun in toward the eye so the iron sights (or the SMG's dot) fill the view, like a real sight picture
      // ADS: slide the gun forward until its back end sits clear in front of the eye, so the sight line is open
      const gm = modelKey ? GUN_MODELS[modelKey] : null
      const adsZ = gm ? Math.min(HIP_Z, -(gm.back + gm.len / 2) - ADS_CLEAR) : HIP_Z
      // the gun itself jumps much less when shouldered
      const jump = kick.current * (1 - a * 0.7)
      vm.translateZ(THREE.MathUtils.lerp(handgun ? HIP_Z - 0.14 : HIP_Z, adsZ, a) + jump * 0.025 + pose.at[2])
      // at the hip the muzzle angles in toward the screen centre and the gun cants a touch, so its side and barrel show
      vm.rotateY(HIP_YAW * (1 - a))
      vm.rotateZ(HIP_CANT * (1 - a))
      vm.rotateX(HIP_PITCH * (1 - a))
      // recoil tips the muzzle up; reloading rolls the gun over to show its side
      // reload: the gun is held up and turned as that gun's reload needs, the hands do the work
      vm.rotateX(jump * 0.07 + pose.rx)
      vm.rotateZ(pose.rz)
      vm.rotateY(pose.ry)
      vm.translateY(pose.ty)
      const model = modelKey ? models.current[modelKey] : null
      if (model && gunId) {
        for (const kind of SCOPE_KINDS) {
          const att = model.getObjectByName(`att_${kind}`)
          if (att) att.visible = attached.current[gunId] === kind
        }
      }
      model?.getObjectByName('gripHand')?.position.set(...pose.rhand)
      const hand = model?.getObjectByName('supportHand')
      if (hand) {
        hand.position.set(...pose.hand)
        const shell = hand.getObjectByName('spareShell')
        if (shell) shell.visible = pose.magInHand && !(modelKey && MAGS[modelKey])
      }
      // viewmodel FOV: zooming (aim) or widening (sprint) the world camera must not blow the gun up or
      // shrink it. Scaling the whole viewmodel about the eye keeps its on-screen size fixed at VIEWMODEL_FOV.
      const vmScale = camera instanceof THREE.PerspectiveCamera ? Math.tan((camera.fov * Math.PI) / 360) / VM_TAN : 1
      vm.position.sub(camera.position).multiplyScalar(vmScale).add(camera.position)
      vm.scale.setScalar(vmScale)
      // the magazine leaves the gun with the hand at 'mag_out' and is seated again at 'mag_in'
      const mg = modelKey ? MAGS[modelKey] : undefined
      if (mg) {
        mg.node.position.copy(mg.rest)
        const tOut = RELOAD_CUES[style].find((c) => c.sfx === 'mag_out')?.at
        const tIn = RELOAD_CUES[style].find((c) => c.sfx === 'mag_in')?.at
        if (tOut !== undefined && tIn !== undefined && rp >= tOut && rp < tIn && mg.node.parent) {
          const from = reloadPose(style, tOut, parts).hand
          const d = new THREE.Vector3(pose.hand[0] - from[0], pose.hand[1] - from[1], pose.hand[2] - from[2])
          vm.updateMatrixWorld(true)
          const at = mg.node.parent.localToWorld(mg.rest.clone()).add(d.applyQuaternion(vm.quaternion).multiplyScalar(vmScale))
          mg.node.position.copy(mg.node.parent.worldToLocal(at))
        }
      }
      const breech = modelKey ? POINTS[modelKey]?.grip : undefined
      if (ejectNow && model && breech) {
        vm.updateMatrixWorld(true)
        const from = model.localToWorld(new THREE.Vector3(...breech)).toArray() as Vec3
        const side = new THREE.Vector3(0.4, 0, 0.3).applyQuaternion(camera.quaternion).toArray() as Vec3
        for (let i = 0; i < ejectNow; i += 1) casing(from, side)
      }
      // where the drawn muzzle is, seen from the camera: next shot's tracer and smoke leave from there
      const bore = modelKey ? POINTS[modelKey]?.muzzle : undefined
      if (model && bore && !scoped) {
        vm.updateMatrixWorld(true)
        model.localToWorld(muzzleCam.current.set(...bore)).sub(camera.position).applyQuaternion(camera.quaternion.clone().invert())
      } else muzzleCam.current.copy(NO_MUZZLE)
      // recoil moves the gun in the very frame of the shot: pin the tail of each of our live tracers to the muzzle as drawn now
      // (not while scoped: with no drawn muzzle this would drag them back out to the side)
      const tail = muzzleCam.current.clone().applyQuaternion(camera.quaternion).add(camera.position)
      for (const t of tracers) {
        if (scoped || !t.own || !t.line.visible) continue
        const pos = t.line.geometry.attributes.position as THREE.BufferAttribute
        pos.setXYZ(0, tail.x, tail.y, tail.z)
        pos.needsUpdate = true
      }
      // realistic arms: both hands follow the (invisible) anchors, so reloads move the real hand too
      const update = armsApi.current
      if (update && climb !== null) {
        // each hand holds its rung, then reaches past the other
        update(camera, { right: new THREE.Vector3(...handOnLadder(climb, 1)), left: new THREE.Vector3(...handOnLadder(climb, -1)), frame: LADDER_GRIP, reach: 1, rreach: 0, scale: 1 }, !dead)
      } else if (update) {
        vm.updateMatrixWorld(true)
        const grip = model?.getObjectByName('gripAnchor')
        const support = model?.getObjectByName('supportAnchor')
        update(
          camera,
          {
            right: grip ? grip.getWorldPosition(new THREE.Vector3()) : null,
            left: support ? support.getWorldPosition(new THREE.Vector3()) : null,
            frame: vm.getWorldQuaternion(new THREE.Quaternion()),
            reach: pose.reach,
            rreach: pose.rreach,
            scale: vmScale,
          },
          !!model && !scoped && !dead,
        )
      }
    }
  })

  return (
    <>
    <ViewArms api={armsApi} />
    <group ref={viewmodel}>
      {MODEL_KEYS.map((k) => (
        <group key={k} ref={(o) => { models.current[k] = o }} visible={k === 'rifle'} position-z={GUN_MODELS[k].back}>
          <GunModel url={GUN_MODELS[k].url} len={GUN_MODELS[k].len} modelKey={k} />
        </group>
      ))}
      <sprite ref={flash} position={[0, 0.02, -0.3]} visible={false}>
        <spriteMaterial map={flashMap} blending={THREE.AdditiveBlending} depthWrite={false} transparent />
      </sprite>
    </group>
    </>
  )
}

MODEL_KEYS.forEach((k) => useGLTF.preload(GUN_MODELS[k].url))
