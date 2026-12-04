import { useEffect, useMemo, type RefObject } from 'react'
import { useLoader } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { VIEWMODEL_LAYER } from './hitscan'
import { buildSleeve, type ArmAxis } from './armKit'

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
  // R: palm against the right of a ~3.5 cm grip whose centre is the anchor; L: palm up under the handguard
  off: { R: new THREE.Vector3(0.025, 0, 0), L: new THREE.Vector3(0, 0.02, 0) } as Record<'R' | 'L', THREE.Vector3>,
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
/** Finger bones left bare by a fingerless glove: the end joint of each finger and of the thumb (FBXLoader may drop the dots). */
const BARE_BONE = /^(f_[a-z]+\.?03|thumb\.?03)/
const KIT_URLS = ['fabric_diff', 'fabric_nor', 'leather_diff', 'leather_nor'].map((n) => `/textures/kit_${n}.jpg`)
/** Real-world forearm length (cm), used to find how big a centimetre is in the arm mesh's own units. */
const FOREARM_CM = 26
/** Glove leather proud of the skin (cm), and the extra bulk of its gauntlet round the wrist. */
const GLOVE_CM = 0.3
const GAUNTLET_CM = 0.8

export type KitTextures = { fabric: THREE.Texture; fabricNor: THREE.Texture; leather: THREE.Texture; leatherNor: THREE.Texture }

/** Geometry-space position of a bone in the bind pose. */
function bindPos(mesh: THREE.SkinnedMesh, name: string): THREE.Vector3 {
  const i = mesh.skeleton.bones.findIndex((b) => b.name === name)
  return new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert()).applyMatrix4(mesh.bindMatrixInverse)
}

/**
 * Tactical kit (plus the exoskeleton from addBrace): black fingerless gloves (padded cuff at the wrist, bare finger ends) on the arm mesh, and a separate
 * cloth sleeve built round it (armKit.ts) in Blender-baked twill tinted olive (scripts/blender/cloth_textures.py).
 */
function dressArms(mesh: THREE.SkinnedMesh, tex: KitTextures): THREE.SkinnedMesh {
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
  // fingerless: the last finger joints (and the thumb tip) are bare skin
  const bare = new Float32Array(si.count)
  for (let v = 0; v < si.count; v += 1) {
    for (let k = 0; k < 4; k += 1) if (BARE_BONE.test(bones[si.getComponent(v, k)]?.name ?? '')) bare[v] += sw.getComponent(v, k)
  }
  geo.setAttribute('bare', new THREE.BufferAttribute(bare, 1))
  const arms: ArmAxis[] = (['R', 'L'] as const).map((s) => ({ wrist: bindPos(mesh, `hand${s}`), elbow: bindPos(mesh, `forearm${s}`) }))
  const cm = arms[0].wrist.distanceTo(arms[0].elbow) / FOREARM_CM
  // the glove: black synthetic tactical glove, a few mm proud of the skin, a padded cuff at the wrist; bare fingertips
  const mat = new THREE.MeshStandardMaterial({ color: '#232427', normalMap: tex.leatherNor, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.72 })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCm = { value: cm }
    sh.uniforms.uSkin = { value: new THREE.Color('#b98466') }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glove;\nattribute float bare;\nvarying float vBare;\nuniform float uCm;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBare = bare;
        float gauntlet = smoothstep(0.25, 0.5, glove) * (1.0 - smoothstep(0.75, 0.95, glove));
        transformed += normal * uCm * (1.0 - smoothstep(0.3, 0.6, bare)) * (${GLOVE_CM.toFixed(2)} * smoothstep(0.3, 0.6, glove) + ${GAUNTLET_CM.toFixed(2)} * gauntlet);`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBare;\nuniform vec3 uSkin;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, uSkin, smoothstep(0.35, 0.55, vBare));')
  }
  mesh.material = mat
  // the sleeve: its own skinned mesh on the same skeleton, so it bends with the arm
  const cloth = new THREE.MeshPhysicalMaterial({
    map: tex.fabric,
    color: '#8f9a72', // tints the baked twill to an olive combat-shirt green
    normalMap: tex.fabricNor,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.93,
    sheen: 0.25,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color('#8f9bb0'),
  })
  const sleeve = new THREE.SkinnedMesh(buildSleeve(geo, glove, cm, arms), cloth)
  sleeve.name = 'sleeve'
  sleeve.position.copy(mesh.position)
  sleeve.quaternion.copy(mesh.quaternion)
  sleeve.scale.copy(mesh.scale)
  sleeve.bind(mesh.skeleton, mesh.bindMatrix)
  return sleeve
}

/** Exoskeleton frame: dark anodised alloy plates and rods with black pivot caps. */
const EXO = new THREE.MeshStandardMaterial({ color: '#2c2f33', metalness: 0.85, roughness: 0.36 })
const EXO_DARK = new THREE.MeshStandardMaterial({ color: '#141516', metalness: 0.6, roughness: 0.5 })

/**
 * Bolt an exoskeleton onto one arm in its rest pose: a plate down the thumb side of the forearm between two side rods, a
 * cuff at the wrist, a hinge drum at the elbow and a strut up the outside of the upper arm. Each part is attached to
 * the bone it rides on, so it follows the IK pose without skinning.
 */
function addBrace(root: THREE.Object3D, s: Side) {
  const get = (n: string) => root.getObjectByName(n)!
  const pos = (n: string) => get(n).getWorldPosition(new THREE.Vector3())
  const elbow = pos(`forearm${s}`)
  const wrist = pos(`forearm${s}_end`)
  const shoulder = pos(`upper_arm${s}`)
  const along = wrist.clone().sub(elbow)
  const len = along.length()
  const cm = len / FOREARM_CM
  along.normalize()
  // the thumb side of the forearm faces up while the hands hold a gun, so the plate rides there
  const thumb = pos(`thumb01${s}`).sub(wrist)
  const back = thumb.sub(along.clone().multiplyScalar(thumb.dot(along))).normalize()
  const side = along.clone().cross(back).normalize()
  const orient = (m: THREE.Object3D, y: THREE.Vector3, z: THREE.Vector3) => {
    const x = y.clone().cross(z).normalize()
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z.clone().normalize()))
  }
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, bone: string) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.copy(at)
    orient(m, y, z)
    m.updateMatrixWorld(true)
    get(bone).attach(m)
    m.layers.set(VIEWMODEL_LAYER)
    m.frustumCulled = false
    m.raycast = () => {}
  }
  const mid = elbow.clone().lerp(wrist, 0.5)
  // forearm: back plate and two side rods, from just past the elbow to the cuff
  part(new THREE.BoxGeometry(3.6 * cm, len * 0.7, 0.7 * cm), EXO, mid.clone().addScaledVector(back, 5.4 * cm).addScaledVector(along, -0.04 * len), along, back, `forearm${s}`)
  part(new THREE.BoxGeometry(1.6 * cm, len * 0.55, 0.9 * cm), EXO_DARK, mid.clone().addScaledVector(back, 6.1 * cm), along, back, `forearm${s}`)
  for (const k of [-1, 1]) {
    part(new THREE.CylinderGeometry(0.55 * cm, 0.55 * cm, len * 0.78, 10), EXO, mid.clone().addScaledVector(side, k * 4.9 * cm), along, back, `forearm${s}`)
  }
  // wrist cuff: an open ring round the sleeve end
  part(new THREE.CylinderGeometry(5.3 * cm, 5.3 * cm, 2.6 * cm, 20, 1, true), EXO, elbow.clone().lerp(wrist, 0.84), along, back, `forearm${s}`)
  // elbow hinge drums on both sides, and the upper-arm strut running back toward the shoulder
  for (const k of [-1, 1]) part(new THREE.CylinderGeometry(2.3 * cm, 2.3 * cm, 1.4 * cm, 18), EXO_DARK, elbow.clone().addScaledVector(side, k * 5.6 * cm), side, back, `forearm${s}`)
  const up = shoulder.clone().sub(elbow)
  const upLen = up.length()
  up.normalize()
  const upBack = back.clone().sub(up.clone().multiplyScalar(back.dot(up))).normalize()
  part(new THREE.BoxGeometry(3 * cm, upLen * 0.55, 0.8 * cm), EXO, elbow.clone().addScaledVector(up, upLen * 0.33).addScaledVector(upBack, 6 * cm), up, upBack, `upper_arm${s}`)
  part(new THREE.CylinderGeometry(0.9 * cm, 0.9 * cm, upLen * 0.5, 10), EXO_DARK, elbow.clone().addScaledVector(up, upLen * 0.3).addScaledVector(upBack, 7.2 * cm), up, upBack, `upper_arm${s}`)
}

/** Realistic rigged first-person arms (CC0, "fps arms" by para) posed onto the gun with two-bone IK. */
export function ViewArms({ api }: { api: RefObject<ArmsUpdate | null> }) {
  const fbx = useLoader(FBXLoader, '/models/arms/arms.fbx')
  const [fabric, fabricNor, leather, leatherNor] = useTexture(KIT_URLS)
  const rig = useMemo(() => {
    for (const [t, repeat, srgb] of [[fabric, 12, true], [fabricNor, 12, false], [leather, 7, true], [leatherNor, 7, false]] as const) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(repeat, repeat)
      t.anisotropy = 8
      if (srgb) t.colorSpace = THREE.SRGBColorSpace
    }
    const root = cloneSkinned(fbx)
    const meshes: THREE.SkinnedMesh[] = []
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh)
    })
    for (const m of meshes) m.parent?.add(dressArms(m, { fabric, fabricNor, leather, leatherNor }))
    root.traverse((o) => {
      o.layers.set(VIEWMODEL_LAYER)
      o.frustumCulled = false
      ;(o as THREE.Mesh).raycast = () => {}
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
    const arms = { R: arm('R'), L: arm('L') } as Record<Side, Arm>
    for (const s of ['R', 'L'] as Side[]) addBrace(root, s)
    return { root, arms }
  }, [fbx, fabric, fabricNor, leather, leatherNor])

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
useTexture.preload(KIT_URLS)
