import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { MOVE } from '../player/movement'
import { RELOAD_CUES, RELOAD_STYLE, reloadPose } from './reloadPose'
import { registerTracer } from './fxBus'
import { casing, impact, impactFor, muzzleSmoke, type Vec3 } from './particles'
import { ViewArms, type ArmsUpdate } from './ViewArms'
import { dressGun, makeRail } from './gunLook'
import { useGLTF } from '@react-three/drei'
import type { PlayerHandle } from '../player/Player'
import { sfx } from '../audio/sfx'
import { setHud } from '../ui/hudStore'
import { emitShot, livingActors } from '../bots/actors'
import { isMatchOver } from '../game/matchStore'
import { damageMult, registerGrant, registerRefill } from '../game/effects'
import { damageFor, gunDt, initGun, recoilAt, spreadFor, tickGun, type GunState } from './gun'
import { applySpread, castShot, FX_LAYER, RENDER_LAYERS, VIEWMODEL_LAYER } from './hitscan'
import { DEFAULT_GUNS, DRAW_SEC, grantGun, GRENADE_KINDS, GRENADE_SLOT, GUNS, KNIFE_SLOT, wheelStep, type GunId } from './loadout'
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
const TRACERS = 12
const TRACER_SEC = 0.06
/** Viewmodel gun lengths (m) and where each muzzle sits, in viewmodel space. */
// muzzle Y/Z: the bore's end relative to the model centre, from guns.py's printed sizes (every model ends at its muzzle).
// back: long guns sit this far toward the eye so the receiver fills the hands and the long stock runs off screen.
const GUN_MODELS: Record<GunId | 'knife', { url: string; len: number; muzzleZ: number; muzzleY: number; back: number }> = {
  rifle: { url: '/models/rifle.glb', len: 0.62, muzzleZ: -0.31, muzzleY: 0.06, back: 0.14 },
  pistol: { url: '/models/revolver.glb', len: 0.26, muzzleZ: -0.13, muzzleY: 0.033, back: 0 },
  sniper: { url: '/models/sniper.glb', len: 0.9, muzzleZ: -0.45, muzzleY: 0.023, back: 0.18 },
  smg: { url: '/models/smg.glb', len: 0.48, muzzleZ: -0.24, muzzleY: 0.044, back: 0.08 },
  shotgun: { url: '/models/shotgun.glb', len: 0.78, muzzleZ: -0.39, muzzleY: 0.026, back: 0.16 },
  heavy: { url: '/models/heavypistol.glb', len: 0.25, muzzleZ: -0.125, muzzleY: 0.075, back: 0 },
  knife: { url: '/models/knife.glb', len: 0.3, muzzleZ: 0, muzzleY: 0, back: 0 },
}
type ModelKey = keyof typeof GUN_MODELS
const MODEL_KEYS = Object.keys(GUN_MODELS) as ModelKey[]
const allGuns = () => Object.fromEntries(Object.values(GUNS).map((g) => [g.id, initGun(g.spec)])) as Record<GunId, GunState>

/** Gun-pack model scaled to `len`, centred, barrel along -Z. Cosmetic only. */
/** Height of each gun's red dot above the model centre, measured when the model loads (used to centre it when aiming). */
const DOT_HEIGHT: Partial<Record<ModelKey, number>> = {}
/** Guns that wear a reflex sight (the sniper keeps its scope, the knife has nothing). */
const RED_DOT: ModelKey[] = ['rifle', 'pistol', 'smg', 'shotgun', 'heavy']
const SIGHT_MAT = new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.45, metalness: 0.6 })
const GLASS_MAT = new THREE.MeshBasicMaterial({ color: '#7fb8a8', transparent: true, opacity: 0.18, depthWrite: false })
const DOT_MAT = new THREE.MeshBasicMaterial({ color: '#ff2a1a' })

/** Small open reflex sight: base, two posts, a top bar, tinted glass and the red dot. */
function makeRedDot(): THREE.Group {
  const g = new THREE.Group()
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.045), SIGHT_MAT)
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.03, 0.006), SIGHT_MAT)
  const postR = postL.clone()
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.006), SIGHT_MAT)
  postL.position.set(-0.013, 0.019, -0.012)
  postR.position.set(0.013, 0.019, -0.012)
  top.position.set(0, 0.034, -0.012)
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.026), GLASS_MAT)
  glass.position.set(0, 0.019, -0.012)
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 8, 6), DOT_MAT)
  dot.position.set(0, 0.019, -0.0125)
  g.add(base, postL, postR, top, glass, dot)
  return g
}

/**
 * Long guns are drawn shorter than life (len) but the arms longer (ViewArms ARM_SCALE), so at true proportions the
 * gun looks thin in the hands: first person draws it chunkier (width, height) so it holds the screen and fills the grip.
 */
const BULK: Record<ModelKey, [number, number]> = {
  rifle: [1.6, 1.4],
  smg: [1.5, 1.3],
  sniper: [1.5, 1.35],
  shotgun: [1.6, 1.4],
  pistol: [1.3, 1.15],
  heavy: [1.3, 1.15],
  knife: [1.2, 1.1],
}

/** Highest point of the model (holder space, before scaling) within `half` of `z`: where a rail sits without floating. */
function topNear(root: THREE.Object3D, z: number, half: number): number {
  let top = -Infinity
  const v = new THREE.Vector3()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const pos = mesh.geometry.attributes.position
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      if (Math.abs(v.z - z) <= half && v.y > top) top = v.y
    }
  })
  return top
}

function GunModel({ url, len, modelKey, sightKey }: { url: string; len: number; modelKey: ModelKey; sightKey?: ModelKey }) {
  const { scene } = useGLTF(url)
  const obj = useMemo(() => {
    const g = scene.clone()
    g.rotation.y = Math.PI / 2 // pack models point along +X
    const holder = new THREE.Group()
    holder.add(g)
    const box = new THREE.Box3().setFromObject(holder)
    const size = box.getSize(new THREE.Vector3())
    g.position.sub(box.getCenter(new THREE.Vector3()))
    const scale = len / Math.max(size.x, size.y, size.z)
    dressGun(g, scale)
    const [bx, by] = BULK[modelKey]
    holder.scale.set(scale * bx, scale * by, scale)
    if (sightKey) {
      // sight sits on a short rail on top of the receiver, a little behind the middle
      // on the highest metal under the rail, not the bounding box top (a hammer spur or sight post would leave it floating)
      const railLen = Math.min(0.12, len * 0.35)
      const mountZ = (len * 0.08) / scale
      const mountY = topNear(holder, mountZ, railLen / 2 / scale)
      const top = mountY * scale * by
      const mount = new THREE.Group()
      mount.scale.set(1 / (scale * bx), 1 / (scale * by), 1 / scale) // undo the bulk so the sight stays true
      mount.position.set(0, mountY, mountZ)
      const rail = makeRail(railLen)
      const sight = makeRedDot()
      sight.position.y = 0.007
      mount.add(rail, sight)
      holder.add(mount)
      DOT_HEIGHT[sightKey] = top + 0.007 + 0.019
    }
    holder.traverse((o) => {
      o.layers.set(VIEWMODEL_LAYER)
      ;(o as THREE.Mesh).raycast = () => {}
    })
    return holder
  }, [scene, len, modelKey, sightKey])
  return <primitive object={obj} />
}

type V3 = [number, number, number]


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
const MAG_GEO = new THREE.BoxGeometry(0.035, 0.12, 0.07)
const MAG_MAT = new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.5, metalness: 0.4 })

/** Hand positions on each gun (viewmodel space, barrel along -Z) and the off-screen shoulders the arms run back to. */
function handPoses(key: ModelKey, len: number): Array<{ hand: V3; shoulder: V3 }> {
  // shoulders sit below the view and in front of the camera (viewmodel space starts ~0.45 m ahead of it),
  // so no part of an arm can ever reach the lens
  const right: V3 = [0.2, -0.55, 0.28]
  const left: V3 = [-0.24, -0.55, 0.22]
  if (key === 'knife') return [{ hand: [0, -0.03, 0.12], shoulder: right }]
  const [bx, by] = BULK[key]
  const bulked = ([x, y, z]: V3): V3 => [x * bx, y * by, z] // the gun is drawn chunkier, so its grips move with it
  const [grip, support] = GRIPS[key]
  return [
    { hand: bulked(grip), shoulder: right },
    { hand: bulked(support), shoulder: left },
  ]
}

/**
 * Where each hand closes on each gun (viewmodel space): the pistol grip, then the handguard / foregrip / pump
 * (pistols: the support hand cups the grip). Measured off guns.py's part positions: (model - centre) x scale.
 */
const GRIPS: Record<Exclude<ModelKey, 'knife'>, [V3, V3]> = {
  rifle: [[0, 0.02, 0.05], [0, 0.028, -0.117]],
  smg: [[0, 0, 0.016], [0, -0.01, -0.086]],
  sniper: [[0, -0.043, 0.097], [0, -0.026, -0.155]],
  shotgun: [[0, -0.011, 0.121], [0, -0.022, -0.115]],
  pistol: [[0, -0.029, 0.109], [-0.03, -0.05, 0.115]],
  heavy: [[0, -0.031, 0.092], [-0.03, -0.05, 0.1]],
}

/** Simple first-person arms: a sleeve cylinder from shoulder to wrist and a gloved hand gripping the gun. */
function Hands({ modelKey, len }: { modelKey: ModelKey; len: number }) {
  const parts = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0)
    return handPoses(modelKey, len).map(({ hand, shoulder }) => {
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
  }, [modelKey, len])
  const setLayer = (o: THREE.Object3D | null) => o?.traverse((c) => {
    c.layers.set(VIEWMODEL_LAYER)
    ;(c as THREE.Mesh).raycast = () => {}
  })
  return (
    <group ref={setLayer}>
      {parts.map((p, i) => (
        // the support (second) hand is animated during reloads and carries the spare magazine
        <group key={i} name={i === 1 ? 'supportHand' : undefined}>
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
          {i === 1 && <mesh name="spareMag" geometry={MAG_GEO} material={MAG_MAT} position={[p.hand[0], p.hand[1] + 0.07, p.hand[2]]} visible={false} />}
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
type Tracer = { line: THREE.Line; life: number }

type Puff = { mesh: THREE.Sprite; life: number }

/** Seconds after the last shot before the view drifts back, and how fast. */
const RECOVER_DELAY = 0.12
/** Overall kick on every gun's pattern (1 = full). */
const RECOIL_SCALE = 0.7
const BLOOD_DROPS = 36
/** Peak viewmodel sway in metres at run speed. */
const BOB_AMP = 0.014
const RECOVER_RATE = 6

export function Weapon({ player }: Props) {
  const { camera, scene } = useThree()
  const guns = useRef(allGuns())
  const slotGuns = useRef<GunId[]>([...DEFAULT_GUNS])
  const knifeCd = useRef(0)
  const prevCycle = useRef(false)
  const prevKnife = useRef({ fire: false, aim: false })
  const wasDead = useRef(false)
  const slot = useRef(0)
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
        return { line, life: 0 }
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
    const offGrant = registerGrant((id) => {
      slotGuns.current = grantGun(slotGuns.current, id)
      guns.current = { ...guns.current, [id]: initGun(GUNS[id].spec) }
    })
    return () => {
      offRefill()
      offGrant()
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

  const spawnTracer = (from: THREE.Vector3, to: THREE.Vector3) => {
    const t = tracers[nextTracer.current]
    nextTracer.current = (nextTracer.current + 1) % TRACERS
    const pos = t.line.geometry.attributes.position as THREE.BufferAttribute
    pos.setXYZ(0, from.x, from.y, from.z)
    pos.setXYZ(1, to.x, to.y, to.z)
    pos.needsUpdate = true
    t.life = TRACER_SEC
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
    if (wasDead.current && !dead) refillGrenades()
    wasDead.current = dead

    // switching: number keys, mouse wheel (steps through grenade types), G cycles grenades
    let sel = { slot: slot.current, nade: arsenal.nade }
    if (inp.slot !== null) sel = { slot: inp.slot, nade: sel.nade }
    sel = wheelStep(sel, pl.takeWheel())
    if (inp.cycleNade && !prevCycle.current) sel = { slot: GRENADE_SLOT, nade: sel.slot === GRENADE_SLOT ? (sel.nade + 1) % GRENADE_KINDS.length : sel.nade }
    prevCycle.current = inp.cycleNade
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
    const ready = !dead && !isMatchOver() && drawLeft.current === 0
    const aiming = pl.isAiming()
    const gunId = slot.current < GRENADE_SLOT ? slotGuns.current[slot.current] : null
    const modelKey: ModelKey | null = gunId ?? (slot.current === KNIFE_SLOT ? 'knife' : null)
    const slotNames = [...slotGuns.current.map((g) => GUNS[g].name), NADE_NAMES[arsenal.nade], 'Knife']
    const shootables = () => [scene.getObjectByName('world'), scene.getObjectByName('targets')].filter((o): o is THREE.Object3D => !!o)
    const report = (res: ReturnType<typeof damageTarget>, head: boolean) => {
      if (res === 'ignored') return
      sfx.play(res === 'kill' ? 'kill' : head ? 'headshot' : 'hit')
      setHud({ hit: { kind: res === 'kill' ? 'kill' : head ? 'head' : 'body', at: performance.now() } })
    }
    let scoped = false
    let spread = 0
    let reloading = false

    if (gunId) {
      const spec = GUNS[gunId].spec
      const before = guns.current[gunId]
      const { state, shots } = tickGun(before, spec, gunDt(rawDt), inp.fire && ready && !sprinting, inp.reload)
      guns.current[gunId] = state
      reloading = state.reloadLeft > 0
      spread = spreadFor(spec, pl.getSpeed(), pl.isOnGround(), pl.isCrouching() || pl.isProne(), pl.isWalking()) * (aiming ? spec.aimSpreadMult : 1)
      scoped = gunId === 'sniper' && aimBlend.current > 0.7
      for (let s = 0; s < shots; s += 1) {
        const [ky, kp] = recoilAt(spec, before.shotIndex + s)
        pl.addLookKick(ky * RECOIL_SCALE, kp * RECOIL_SCALE)
        punch.current.y += ky * RECOIL_SCALE
        punch.current.p += kp * RECOIL_SCALE
        const eye = pl.getEye()
        emitShot(eye.position.toArray() as [number, number, number], 'player', performance.now() / 1000)
        kick.current = 1
        sfx.play(gunId === 'rifle' ? 'shot' : `shot_${gunId}`)
        sfx.play('tail')
        muzzle.current = MUZZLE_SEC
        // tracer starts a little below-right of the eye, roughly at the muzzle
        const muzzleWorld = eye.position.clone().add(new THREE.Vector3(0.12, -0.1, -0.5).applyQuaternion(camera.quaternion))
        if (!scoped) muzzleSmoke(muzzleWorld.toArray() as Vec3, eye.direction.toArray() as Vec3)
        // spent case flicks out of the ejection port, to the right of the gun
        const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
        casing(eye.position.clone().add(new THREE.Vector3(0.1, -0.12, -0.3).applyQuaternion(camera.quaternion)).toArray() as Vec3, rightDir.toArray() as Vec3)
        const world = shootables()
        for (let p = 0; p < (spec.pellets ?? 1); p += 1) {
          const dir = applySpread(eye.direction, spread, Math.random)
          const hit = castShot(eye.position, dir, world, 300, 'player', MAX_PIERCES)
          if (p < 3) spawnTracer(muzzleWorld, hit ? hit.point : eye.position.clone().addScaledVector(dir, 120))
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
      setHud({ ammo: state.ammo, mag: spec.magSize, aimFov: spec.aimFov, gunName: GUNS[gunId].name })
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
      f.position.z = modelKey ? GUN_MODELS[modelKey].muzzleZ + GUN_MODELS[modelKey].back : 0
      f.position.y = modelKey ? GUN_MODELS[modelKey].muzzleY * BULK[modelKey][1] : 0
      if (f.visible) {
        f.material.rotation = Math.random() * Math.PI
        f.scale.setScalar(0.12 + Math.random() * 0.06)
      }
    }
    reloadT.current = reloading ? Math.min(1, reloadT.current + dt * 6) : Math.max(0, reloadT.current - dt * 6)
    const rp = gunId && reloading ? 1 - guns.current[gunId].reloadLeft / GUNS[gunId].spec.reloadSec : 0
    // each gun reloads its own way (mag swap, revolver cylinder, bolt action, shell by shell)
    const style = gunId ? RELOAD_STYLE[gunId] : 'rifle'
    const pose = reloadPose(style, rp)
    // reload sounds land on the motion: magazine out, magazine in, bolt / slide / pump
    if (gunId && reloading) {
      for (const c of RELOAD_CUES[style]) if (lastRp.current < c.at && rp >= c.at) sfx.play(c.sfx, 0.9)
    }
    lastRp.current = reloading ? rp : 0
    kick.current = Math.max(0, kick.current - dt * 14)

    const vm = viewmodel.current
    if (vm) {
      vm.position.copy(camera.position)
      vm.quaternion.copy(camera.quaternion)
      const reloadDip = (modelKey ? 0 : 0.5) + reloadT.current * 0.03 + (sprinting ? 0.08 : drawLeft.current * 0.5)
      for (const k of MODEL_KEYS) {
        const m = models.current[k]
        if (m) m.visible = k === modelKey && !scoped && !dead
      }
      const a = aimBlend.current
      // walk/run bob: a figure-eight sway tied to ground speed, mostly gone while aiming
      const speed = pl.isOnGround() ? pl.getSpeed() : 0
      bobT.current += dt * (4 + speed * 1.1)
      const bob = Math.min(speed / MOVE.runSpeed, 1.5) * BOB_AMP * (1 - a * 0.85)
      vm.translateX(Math.sin(bobT.current) * bob)
      vm.translateY(-Math.abs(Math.cos(bobT.current)) * bob * 0.8)
      vm.rotateZ(Math.sin(bobT.current) * bob * 1.4)
      vm.translateX(0.14 * (1 - a))
      // aiming lowers the gun so the red dot (or the iron sights) lands on the screen centre
      const aimY = modelKey && DOT_HEIGHT[modelKey] !== undefined ? -(DOT_HEIGHT[modelKey] as number) : -0.112
      vm.translateY(THREE.MathUtils.lerp(-0.165, aimY, a) - reloadDip)
      // ADS: push the gun forward and keep it low so the receiver doesn't fill the screen
      vm.translateZ(-0.45 - 0.25 * a + kick.current * 0.04)
      // recoil tips the muzzle up; reloading rolls the gun over to show its side
      // reload: the gun moves as that gun's reload needs, the support hand does the work
      vm.rotateX(kick.current * 0.12 + pose.rx)
      vm.rotateZ(pose.rz)
      vm.rotateY(pose.ry)
      vm.translateY(pose.ty)
      const model = modelKey ? models.current[modelKey] : null
      const hand = model?.getObjectByName('supportHand')
      if (hand) {
        hand.position.set(...pose.hand)
        const mag = hand.getObjectByName('spareMag')
        if (mag) mag.visible = pose.magInHand
      }
      // viewmodel FOV: zooming (aim) or widening (sprint) the world camera must not blow the gun up or
      // shrink it. Scaling the whole viewmodel about the eye keeps its on-screen size fixed at VIEWMODEL_FOV.
      const vmScale = camera instanceof THREE.PerspectiveCamera ? Math.tan((camera.fov * Math.PI) / 360) / VM_TAN : 1
      vm.position.sub(camera.position).multiplyScalar(vmScale).add(camera.position)
      vm.scale.setScalar(vmScale)
      // realistic arms: both hands follow the (invisible) anchors, so reloads move the real hand too
      const update = armsApi.current
      if (update) {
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
          <GunModel url={GUN_MODELS[k].url} len={GUN_MODELS[k].len} modelKey={k} sightKey={RED_DOT.includes(k) ? k : undefined} />
          <Hands modelKey={k} len={GUN_MODELS[k].len} />
        </group>
      ))}
      <sprite ref={flash} position={[0, 0.02, GUN_MODELS.rifle.muzzleZ]} visible={false}>
        <spriteMaterial map={flashMap} blending={THREE.AdditiveBlending} depthWrite={false} transparent />
      </sprite>
    </group>
    </>
  )
}

MODEL_KEYS.forEach((k) => useGLTF.preload(GUN_MODELS[k].url))
