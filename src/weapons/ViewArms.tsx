import { useEffect, useMemo, type RefObject } from 'react'
import { useLoader } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { VIEWMODEL_LAYER } from './hitscan'

/** Where each hand should grip this frame (world space), or null to tuck that arm out of view. */
export type ArmTargets = { right: THREE.Vector3 | null; left: THREE.Vector3 | null }
export type ArmsUpdate = (camera: THREE.Camera, targets: ArmTargets, visible: boolean) => void

/** Shoulders sit just below the eye, slightly ahead, in camera space. */
const SHOULDER_OFFSET = new THREE.Vector3(0.1, -0.26, 0.02)
/** First-person arms are drawn a bit longer than life so both hands reach the gun (every FPS does this). */
const ARM_SCALE = 1.35
/** How each hand holds the gun, camera space: where the fingers point and which way the palm faces. */
const GRIP_FRAME = {
  R: { fingers: new THREE.Vector3(-0.35, -0.45, -0.82), palm: new THREE.Vector3(-1, 0.1, 0) },
  L: { fingers: new THREE.Vector3(0.55, 0.15, -0.82), palm: new THREE.Vector3(0.1, 1, 0) },
}
/** Finger curl per joint (radians) around the grip, and a lighter thumb. */
const TUNE = {
  curl: -0.75,
  thumb: -0.35,
  /** nudge each hand from its anchor onto the gun, camera space */
  shoulder: SHOULDER_OFFSET,
  off: { R: new THREE.Vector3(0.02, 0.04, 0), L: new THREE.Vector3(0.03, 0.05, 0) } as Record<'R' | 'L', THREE.Vector3>,
}
const FINGERS = ['index', 'middle', 'ring', 'pinky']
/** Elbows bend down and outward. */
const POLE = { R: new THREE.Vector3(0.6, -1, 0.2), L: new THREE.Vector3(-0.6, -1, 0.2) }
const TUCK = { R: new THREE.Vector3(0.25, -0.5, -0.2), L: new THREE.Vector3(-0.25, -0.5, -0.2) }

type Side = 'R' | 'L'
type Arm = {
  up: THREE.Bone
  fore: THREE.Bone
  foreEnd: THREE.Object3D
  ctrl: THREE.Bone
  a: number
  b: number
  /** rest-pose hand frame in rig space: finger direction, palm normal, and the control bone's rest world rotation */
  restFingers: THREE.Vector3
  restPalm: THREE.Vector3
  restCtrl: THREE.Quaternion
  /** finger joint chains, base to tip */
  chains: THREE.Bone[][]
  thumb: THREE.Bone[]
}

const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
const v3 = new THREE.Vector3()
const qa = new THREE.Quaternion()
const qb = new THREE.Quaternion()

/** Orthonormal basis from a direction and a roughly perpendicular second axis. */
function basis(dir: THREE.Vector3, second: THREE.Vector3): THREE.Matrix4 {
  const x = dir.clone().normalize()
  const y = second.clone().sub(x.clone().multiplyScalar(second.dot(x))).normalize()
  const z = x.clone().cross(y)
  return new THREE.Matrix4().makeBasis(x, y, z)
}

/** Reset a finger joint to rest, then rotate it in world space about `axis`. */
function rollBone(bone: THREE.Bone, axis: THREE.Vector3, angle: number) {
  const rest = bone.userData.rest as THREE.Quaternion | undefined
  if (!rest) bone.userData.rest = bone.quaternion.clone()
  else bone.quaternion.copy(rest)
  bone.updateMatrixWorld(true)
  const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle))
  const parentQ = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()
  bone.quaternion.copy(parentQ.invert().multiply(world))
  bone.updateMatrixWorld(true)
}

/** Rotate `bone` (in world space) so the direction to its child `tip` points at `target`. */
function aimBone(bone: THREE.Object3D, tip: THREE.Object3D, target: THREE.Vector3) {
  const pos = bone.getWorldPosition(v1)
  const cur = tip.getWorldPosition(v2).sub(pos).normalize()
  const want = v3.copy(target).sub(pos).normalize()
  if (cur.lengthSq() < 1e-9 || want.lengthSq() < 1e-9) return
  const delta = qa.setFromUnitVectors(cur, want)
  const world = bone.getWorldQuaternion(qb).premultiply(delta)
  const parentWorld = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()
  bone.quaternion.copy(parentWorld.invert().multiply(world))
  bone.updateMatrixWorld(true)
}

/** Realistic rigged first-person arms (CC0, "fps arms" by para) posed onto the gun with two-bone IK. */
export function ViewArms({ api }: { api: RefObject<ArmsUpdate | null> }) {
  const fbx = useLoader(FBXLoader, '/models/arms/arms.fbx')
  const skin = useTexture('/models/arms/arms_diff.jpg')
  const rig = useMemo(() => {
    skin.colorSpace = THREE.SRGBColorSpace
    const root = cloneSkinned(fbx)
    const mat = new THREE.MeshStandardMaterial({ map: skin, roughness: 0.72 })
    root.traverse((o) => {
      o.layers.set(VIEWMODEL_LAYER)
      o.frustumCulled = false
      ;(o as THREE.Mesh).raycast = () => {}
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).material = mat
    })
    root.scale.setScalar(ARM_SCALE)
    root.updateMatrixWorld(true)
    const bone = (n: string) => root.getObjectByName(n) as THREE.Bone
    const arm = (s: Side): Arm => {
      const up = bone(`upper_arm${s}`)
      const fore = bone(`forearm${s}`)
      const foreEnd = root.getObjectByName(`forearm${s}_end`) as THREE.Object3D
      const hand = bone(`hand${s}`)
      const at = (n: string) => root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())
      const wrist = at(`hand${s}`)
      const restFingers = at(`f_middle01${s}`).sub(wrist).normalize()
      const across = at(`f_index01${s}`).sub(at(`f_pinky01${s}`))
      let restPalm = across.clone().cross(restFingers).normalize()
      if (restPalm.y > 0) restPalm.negate() // T-pose palms face down
      void hand
      return {
        up,
        fore,
        foreEnd,
        ctrl: bone(`hand${s}control`),
        restFingers,
        restPalm,
        restCtrl: bone(`hand${s}control`).getWorldQuaternion(new THREE.Quaternion()),
        chains: FINGERS.map((f) => [1, 2, 3].map((j) => bone(`f_${f}0${j}${s}`))),
        thumb: [1, 2, 3].map((j) => bone(`thumb0${j}${s}`)),
        a: up.getWorldPosition(new THREE.Vector3()).distanceTo(fore.getWorldPosition(new THREE.Vector3())),
        b: fore.getWorldPosition(new THREE.Vector3()).distanceTo(foreEnd.getWorldPosition(new THREE.Vector3())),
      }
    }
    return { root, arms: { R: arm('R'), L: arm('L') } as Record<Side, Arm> }
  }, [fbx, skin])

  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __arms?: unknown }).__arms = { ...rig, grip: GRIP_FRAME, tune: TUNE } // dev-only: inspect the pose from the console
    api.current = (camera, targets, visible) => {
      const { root, arms } = rig
      root.visible = visible
      if (!visible) return
      root.position.copy(TUNE.shoulder).applyQuaternion(camera.quaternion).add(camera.position)
      root.quaternion.copy(camera.quaternion)
      root.updateMatrixWorld(true)
      for (const s of ['R', 'L'] as Side[]) {
        const arm = arms[s]
        const anchor = (s === 'R' ? targets.right : targets.left) ?? TUCK[s].clone().applyQuaternion(camera.quaternion).add(camera.position)
        const target = anchor.clone().add(TUNE.off[s].clone().applyQuaternion(camera.quaternion))
        // hand goes straight to the grip
        arm.ctrl.position.copy(arm.ctrl.parent ? arm.ctrl.parent.worldToLocal(target.clone()) : target)
        // turn the hand from its rest pose to the grip frame (camera space -> world)
        const f = GRIP_FRAME[s].fingers.clone().normalize()
        const n = GRIP_FRAME[s].palm.clone().sub(f.clone().multiplyScalar(GRIP_FRAME[s].palm.dot(f))).normalize()
        const want = basis(f, n).premultiply(new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion))
        const rest = basis(arm.restFingers, arm.restPalm)
        const turn = new THREE.Quaternion().setFromRotationMatrix(want.multiply(rest.transpose()))
        const worldQ = turn.multiply(arm.restCtrl)
        const parentQ = arm.ctrl.parent ? arm.ctrl.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()
        arm.ctrl.quaternion.copy(parentQ.invert().multiply(worldQ))
        arm.ctrl.updateMatrixWorld(true)
        // wrap the fingers round the grip: each joint rolls toward the palm
        const palmW = n.clone().applyQuaternion(camera.quaternion)
        const fingersW = f.clone().applyQuaternion(camera.quaternion)
        const axis = fingersW.clone().cross(palmW).normalize()
        for (const chain of arm.chains) for (const j of chain) rollBone(j, axis, TUNE.curl)
        for (const j of arm.thumb) rollBone(j, axis, TUNE.thumb)
        // two-bone IK: shoulder -> elbow -> wrist, elbow bent toward the pole
        const S = arm.up.getWorldPosition(new THREE.Vector3())
        const toT = target.clone().sub(S)
        const d = THREE.MathUtils.clamp(toT.length(), Math.abs(arm.a - arm.b) + 1e-3, arm.a + arm.b - 1e-3)
        const dir = toT.normalize()
        const cosA = (arm.a * arm.a + d * d - arm.b * arm.b) / (2 * arm.a * d)
        const pole = POLE[s].clone().applyQuaternion(camera.quaternion)
        const perp = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize()
        const elbow = S.clone().addScaledVector(dir, arm.a * cosA).addScaledVector(perp, arm.a * Math.sqrt(Math.max(0, 1 - cosA * cosA)))
        aimBone(arm.up, arm.fore, elbow)
        aimBone(arm.fore, arm.foreEnd, target)
        if (import.meta.env.DEV) (arm as unknown as { lastTarget?: THREE.Vector3 }).lastTarget = target.clone()
      }
    }
    return () => {
      api.current = null
    }
  }, [api, rig])

  return <primitive object={rig.root} />
}

useLoader.preload(FBXLoader, '/models/arms/arms.fbx')
