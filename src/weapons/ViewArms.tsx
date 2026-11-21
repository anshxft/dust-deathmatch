import { useEffect, useMemo, type RefObject } from 'react'
import { useLoader } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { VIEWMODEL_LAYER } from './hitscan'
import { CAMO } from '../bots/BotModel'

/**
 * Where each hand should grip this frame (world space), or null to tuck that arm out of view.
 * `frame` is the gun's world rotation so the hands tilt, recoil and bob with it;
 * `reach` (0..1) is how far the support hand has left the gun to work the magazine.
 */
export type ArmTargets = { right: THREE.Vector3 | null; left: THREE.Vector3 | null; frame: THREE.Quaternion | null; reach: number; scale: number }
export type ArmsUpdate = (camera: THREE.Camera, targets: ArmTargets, visible: boolean) => void

/** Shoulders sit just below the eye, slightly ahead, in camera space. */
const SHOULDER_OFFSET = new THREE.Vector3(-0.02, -0.3, 0.06)
/** First-person arms are drawn a bit longer than life so both hands reach the gun (every FPS does this). */
const ARM_SCALE = 1.35
/** How each hand holds the gun, camera space: where the fingers point and which way the palm faces. */
const GRIP_FRAME = {
  // right hand: palm against the right of the pistol grip, fingers forward and down, curling round its front
  R: { fingers: new THREE.Vector3(-0.15, -0.45, -1), palm: new THREE.Vector3(-1, 0, 0) },
  L: { fingers: new THREE.Vector3(0.9, 0.1, -0.4), palm: new THREE.Vector3(0.1, 1, 0) },
}
/** Support hand while it works the magazine and bolt: turned in toward the gun, fingers up. */
const REACH_FRAME = { fingers: new THREE.Vector3(0.3, 0.8, -0.5), palm: new THREE.Vector3(1, 0.1, 0.2) }
/** Finger curl per joint (radians) around the grip, and a lighter thumb. */
const TUNE = {
  curl: 0.7,
  thumb: 0.4,
  palmLen: 0.06,
  palmDepth: 0.03,
  /** nudge each hand from its anchor onto the gun, camera space */
  shoulder: SHOULDER_OFFSET,
  off: { R: new THREE.Vector3(0.05, 0.02, 0), L: new THREE.Vector3(0, 0.02, 0) } as Record<'R' | 'L', THREE.Vector3>,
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

const GLOVE_BONE = /^(hand|f_|thumb|palm)/
/**
 * Cloth relief as a normal map: soft folds bunched along the sleeve plus a fine twill weave,
 * so the sleeve reads as fabric and the glove as grained leather instead of flat paint.
 */
const CLOTH_NORMAL = (() => {
  if (typeof document === 'undefined') return null
  const N = 256
  const h = new Float32Array(N * N)
  const folds = Array.from({ length: 7 }, () => ({ f: 2 + Math.random() * 5, p: Math.random() * 6.28, a: 0.5 + Math.random() }))
  for (let y = 0; y < N; y += 1)
    for (let x = 0; x < N; x += 1) {
      const u = x / N
      const v = y / N
      let z = 0
      for (const k of folds) z += k.a * Math.sin((v * k.f + Math.sin(u * 6.28 + k.p) * 0.15) * 6.28 + k.p)
      z += 0.25 * Math.sin((x + y) * 1.6) // twill
      h[y * N + x] = z
    }
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')
  if (!g) return null
  const img = g.createImageData(N, N)
  for (let y = 0; y < N; y += 1)
    for (let x = 0; x < N; x += 1) {
      const dx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]
      const dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]
      const n = new THREE.Vector3(-dx * 0.35, -dy * 0.35, 1).normalize()
      const i = (y * N + x) * 4
      img.data[i] = (n.x * 0.5 + 0.5) * 255
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255
      img.data[i + 3] = 255
    }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(2, 2)
  return t
})()

/** Tactical kit: gloves over the hands, camo sleeves over the arms, blended softly at the cuff. */
function dressArms(mesh: THREE.SkinnedMesh, skin: THREE.Texture) {
  const geo = mesh.geometry
  const si = geo.attributes.skinIndex
  const sw = geo.attributes.skinWeight
  const bones = mesh.skeleton.bones
  // how much of each vertex rides on hand / finger bones: 1 = glove, 0 = sleeve
  const glove = new Float32Array(si.count)
  for (let v = 0; v < si.count; v += 1) {
    for (let k = 0; k < 4; k += 1) if (GLOVE_BONE.test(bones[si.getComponent(v, k)]?.name ?? '')) glove[v] += sw.getComponent(v, k)
  }
  geo.setAttribute('glove', new THREE.BufferAttribute(glove, 1))
  const mat = new THREE.MeshStandardMaterial({ map: CAMO, color: '#c8c2a8', roughness: 0.92, normalMap: CLOTH_NORMAL, normalScale: new THREE.Vector2(0.9, 0.9) })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.gloveMap = { value: skin }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glove;\nvarying float vGlove;\nvarying vec2 vRawUv;')
      // cloth sits proud of the skin, the glove a little less, so the sleeve laps over the cuff
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlove = glove;\nvRawUv = uv;\ntransformed += normal * mix(0.012, 0.003, smoothstep(0.3, 0.7, glove));')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D gloveMap;\nvarying float vGlove;\nvarying vec2 vRawUv;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nfloat gk = smoothstep(0.35, 0.65, vGlove);\nvec3 leather = vec3(0.018, 0.018, 0.016) * (0.7 + 0.6 * texture2D(gloveMap, vRawUv).r);\ndiffuseColor.rgb = mix(diffuseColor.rgb, leather, gk);\nfloat cuff = smoothstep(0.04, 0.2, vGlove) * (1.0 - gk);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.035, 0.025), cuff * 0.85);',
      )
  }
  mesh.material = mat
}

/** Realistic rigged first-person arms (CC0, "fps arms" by para) posed onto the gun with two-bone IK. */
export function ViewArms({ api }: { api: RefObject<ArmsUpdate | null> }) {
  const fbx = useLoader(FBXLoader, '/models/arms/arms.fbx')
  const skin = useTexture('/models/arms/arms_diff.jpg')
  const rig = useMemo(() => {
    skin.colorSpace = THREE.SRGBColorSpace
    const root = cloneSkinned(fbx)
    root.traverse((o) => {
      o.layers.set(VIEWMODEL_LAYER)
      o.frustumCulled = false
      ;(o as THREE.Mesh).raycast = () => {}
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) dressArms(o as THREE.SkinnedMesh, skin)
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
      // left and right hands are mirror images: the same cross product lands on the palm of the right hand
      // and on the back of the left one
      const restPalm = across.clone().cross(restFingers).normalize()
      if (s === 'L') restPalm.negate()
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
      // the arms scale with the viewmodel so they stay the same size on screen while zoomed
      root.scale.setScalar(ARM_SCALE * targets.scale)
      root.position.copy(TUNE.shoulder).multiplyScalar(targets.scale).applyQuaternion(camera.quaternion).add(camera.position)
      root.quaternion.copy(camera.quaternion)
      root.updateMatrixWorld(true)
      // hands live in the gun's frame, so they roll, kick and sway with it
      const frameQ = targets.frame ?? camera.quaternion
      for (const s of ['R', 'L'] as Side[]) {
        const arm = arms[s]
        const reach = s === 'L' ? targets.reach : 0
        const anchor = (s === 'R' ? targets.right : targets.left) ?? TUCK[s].clone().applyQuaternion(camera.quaternion).add(camera.position)
        // the hand's frame on the gun: where the fingers run and which way the palm faces
        const f = GRIP_FRAME[s].fingers.clone().normalize().lerp(REACH_FRAME.fingers.clone().normalize(), reach).normalize()
        const palm = GRIP_FRAME[s].palm.clone().lerp(REACH_FRAME.palm, reach)
        const n = palm.sub(f.clone().multiplyScalar(palm.dot(f))).normalize()
        // the palm (not the wrist) sits on the anchor: wrist sits back along the fingers and out behind the palm
        const local = TUNE.off[s].clone().multiplyScalar(1 - reach).addScaledVector(f, -TUNE.palmLen).addScaledVector(n, -TUNE.palmDepth).multiplyScalar(targets.scale)
        const target = anchor.clone().add(local.applyQuaternion(frameQ))
        arm.ctrl.position.copy(arm.ctrl.parent ? arm.ctrl.parent.worldToLocal(target.clone()) : target)
        const want = basis(f, n).premultiply(new THREE.Matrix4().makeRotationFromQuaternion(frameQ))
        const rest = basis(arm.restFingers, arm.restPalm)
        const turn = new THREE.Quaternion().setFromRotationMatrix(want.multiply(rest.transpose()))
        const worldQ = turn.multiply(arm.restCtrl)
        const parentQ = arm.ctrl.parent ? arm.ctrl.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()
        arm.ctrl.quaternion.copy(parentQ.invert().multiply(worldQ))
        arm.ctrl.updateMatrixWorld(true)
        // wrap the fingers round the grip: each joint rolls toward the palm
        const palmW = n.clone().applyQuaternion(frameQ)
        const fingersW = f.clone().applyQuaternion(frameQ)
        const axis = fingersW.clone().cross(palmW).normalize()
        // the working hand opens a little to take the magazine / pinch the bolt
        const open = 1 - reach * 0.45
        for (const chain of arm.chains) for (const j of chain) rollBone(j, axis, TUNE.curl * open)
        for (const j of arm.thumb) rollBone(j, axis, TUNE.thumb * open)
        // two-bone IK: shoulder -> elbow -> wrist, elbow bent toward the pole
        const S = arm.up.getWorldPosition(new THREE.Vector3())
        const toT = target.clone().sub(S)
        const a = arm.a * targets.scale
        const b = arm.b * targets.scale
        const d = THREE.MathUtils.clamp(toT.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3)
        const dir = toT.normalize()
        const cosA = (a * a + d * d - b * b) / (2 * a * d)
        const pole = POLE[s].clone().applyQuaternion(camera.quaternion)
        const perp = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize()
        const elbow = S.clone().addScaledVector(dir, a * cosA).addScaledVector(perp, a * Math.sqrt(Math.max(0, 1 - cosA * cosA)))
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
