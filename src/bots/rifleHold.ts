import * as THREE from 'three'
import { dressGun } from '../weapons/gunLook'

/**
 * Bots carry a long gun two-handed. The clips only have pistol poses, so after the clip poses the body the gun is
 * placed at the right shoulder along the aim, and two-bone IK puts the right hand on the grip and the left hand on
 * the handguard (or down at the magazine while reloading).
 */

export type BotGunKind = 'rifle' | 'smg'

/** Real-world length and where the hands go, in gun space: origin at the butt, +X toward the muzzle, +Y up (m). */
const LAYOUT: Record<BotGunKind, { url: string; len: number; grip: THREE.Vector3; guard: THREE.Vector3; mag: THREE.Vector3 }> = {
  // sized against the bot (2 m incl. helmet): the pack's guns are chunky, so a bit under real length reads right
  rifle: { url: '/models/rifle.glb', len: 0.74, grip: new THREE.Vector3(0.24, -0.06, 0), guard: new THREE.Vector3(0.46, -0.02, 0), mag: new THREE.Vector3(0.34, -0.16, 0) },
  smg: { url: '/models/smg.glb', len: 0.5, grip: new THREE.Vector3(0.19, -0.06, 0), guard: new THREE.Vector3(0.34, -0.03, 0), mag: new THREE.Vector3(0.24, -0.15, 0) },
}
export const botGunUrl = (kind: BotGunKind) => LAYOUT[kind].url

/** Gun pitch when not aiming: muzzle down in front of the feet (low ready), and while reloading. */
const LOW_READY = -0.55
const RELOAD_PITCH = -0.3
/** Seconds of the left hand's trip down to the magazine and back. */
const MAG_SWAP_SEC = 2.2

export type BotGun = { gun: THREE.Group; kind: BotGunKind; flash: THREE.Sprite }

/** Pack model (points along +X) → butt at the origin, scaled to its real length, muzzle flash at the tip. */
export function makeBotGun(src: THREE.Object3D, kind: BotGunKind, flashMap: THREE.Texture | null): BotGun {
  const { len } = LAYOUT[kind]
  const model = src.clone()
  model.traverse((o) => {
    ;(o as THREE.Mesh).raycast = () => {}
    o.castShadow = true
  })
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  const centre = box.getCenter(new THREE.Vector3())
  const s = len / size.x
  dressGun(model, s) // same metal / wood / polymer finish as the player's gun
  model.scale.setScalar(s)
  model.position.set(-box.min.x * s, -centre.y * s, -centre.z * s)
  const gun = new THREE.Group()
  gun.matrixAutoUpdate = false
  gun.add(model)
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  flash.position.set(len + 0.05, 0.02, 0)
  flash.visible = false
  flash.raycast = () => {}
  gun.add(flash)
  return { gun, kind, flash }
}

export type ArmRig = { upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D; finger: THREE.Object3D | undefined }

export function armRig(root: THREE.Object3D, side: 'l' | 'r'): ArmRig | null {
  const get = (n: string) => root.getObjectByName(`${n}_${side}`)
  const upper = get('upperarm')
  const lower = get('lowerarm')
  const hand = get('hand')
  return upper && lower && hand ? { upper, lower, hand, finger: get('middle_01') } : null
}

const va = new THREE.Vector3()
const vb = new THREE.Vector3()
const qd = new THREE.Quaternion()
const qw = new THREE.Quaternion()
const qp = new THREE.Quaternion()

/** Rotate a bone in world space by `delta` (applied after its current world rotation). */
function turnWorld(bone: THREE.Object3D, delta: THREE.Quaternion): void {
  if (!bone.parent) return
  bone.getWorldQuaternion(qw)
  bone.parent.getWorldQuaternion(qp)
  bone.quaternion.copy(qp.invert().multiply(delta).multiply(qw))
  bone.updateMatrixWorld(true)
}

/** Point a bone's child direction (bone → child) at a world direction. */
function aimSegment(bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3): void {
  bone.getWorldPosition(va)
  child.getWorldPosition(vb)
  const from = vb.sub(va)
  if (from.lengthSq() < 1e-10) return
  turnWorld(bone, qd.setFromUnitVectors(from.normalize(), dir))
}

/** Analytic two-bone IK: shoulder→elbow→wrist reaches `target`, the elbow bending toward `pole`. */
export function reach(rig: ArmRig, target: THREE.Vector3, pole: THREE.Vector3): void {
  const a = rig.upper.getWorldPosition(new THREE.Vector3())
  const elbow = rig.lower.getWorldPosition(new THREE.Vector3())
  const la = a.distanceTo(elbow)
  const lb = elbow.distanceTo(rig.hand.getWorldPosition(new THREE.Vector3()))
  const toT = target.clone().sub(a)
  const d = THREE.MathUtils.clamp(toT.length(), 0.01, (la + lb) * 0.999)
  const dir = toT.normalize()
  const bend = pole.clone().sub(a)
  bend.addScaledVector(dir, -bend.dot(dir))
  if (bend.lengthSq() < 1e-8) bend.set(0, -1, 0)
  bend.normalize()
  const cosA = THREE.MathUtils.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1)
  const elbowDir = dir.clone().multiplyScalar(cosA).addScaledVector(bend, Math.sqrt(1 - cosA * cosA)).normalize()
  aimSegment(rig.upper, rig.lower, elbowDir)
  rig.lower.getWorldPosition(elbow)
  aimSegment(rig.lower, rig.hand, target.clone().sub(elbow).normalize())
}

/** Turn the hand so its fingers (wrist → middle knuckle) point along `dir`. */
function pointFingers(rig: ArmRig, dir: THREE.Vector3): void {
  if (rig.finger) aimSegment(rig.hand, rig.finger, dir)
}

export type HoldState = { pitch: number; reloadT: number }

const UP = new THREE.Vector3(0, 1, 0)
const world = new THREE.Matrix4()

/**
 * Place the gun at the right shoulder along the aim and bring both hands onto it. `facing` is the torso's
 * forward in world space; `aimPitch` the gun pitch (rad, + up) while aiming.
 */
export function holdGun(
  g: BotGun,
  right: ArmRig,
  left: ArmRig,
  facing: THREE.Vector3,
  aiming: boolean,
  aimPitch: number,
  reloading: boolean,
  dt: number,
  s: HoldState,
): void {
  const L = LAYOUT[g.kind]
  const want = reloading ? RELOAD_PITCH : aiming ? aimPitch : LOW_READY
  s.pitch += (want - s.pitch) * Math.min(1, dt * 10)
  s.reloadT = reloading ? s.reloadT + dt : 0
  const flat = facing.clone().setY(0).normalize()
  const side = new THREE.Vector3().crossVectors(flat, UP).normalize() // the bot's right
  const d = flat.clone().multiplyScalar(Math.cos(s.pitch)).addScaledVector(UP, Math.sin(s.pitch)).normalize()
  const gunUp = new THREE.Vector3().crossVectors(side, d).normalize()
  // butt in the shoulder pocket: a little in from the right shoulder joint and forward of it
  const butt = right.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(side, -0.05).addScaledVector(flat, 0.06).addScaledVector(UP, -0.03)
  // gun +X along the barrel, +Y up, +Z = d × up = the bot's right (a proper rotation, no mirroring)
  world.makeBasis(d, gunUp, side).setPosition(butt)
  const parent = g.gun.parent
  if (parent) {
    parent.updateWorldMatrix(true, false)
    g.gun.matrix.copy(parent.matrixWorld).invert().multiply(world)
  } else g.gun.matrix.copy(world)
  g.gun.matrixWorldNeedsUpdate = true
  const at = (p: THREE.Vector3) => p.clone().applyMatrix4(world)
  // wrist targets sit a hand's length behind / below where the palm grips
  const grip = at(L.grip).addScaledVector(d, -0.07).addScaledVector(gunUp, -0.03)
  let support = at(L.guard).addScaledVector(gunUp, -0.06).addScaledVector(side, -0.04)
  if (reloading) {
    // left hand drops to the magazine, pulls it, comes back up: one trip over the reload
    const k = Math.sin(Math.min(1, s.reloadT / MAG_SWAP_SEC) * Math.PI)
    support = at(L.mag).addScaledVector(UP, -0.25 * k).addScaledVector(side, -0.05)
  }
  reach(right, grip, right.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, -0.4).addScaledVector(side, 0.35))
  pointFingers(right, d.clone().multiplyScalar(0.4).addScaledVector(gunUp, -0.7).addScaledVector(side, -0.5).normalize())
  reach(left, support, left.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, -0.5).addScaledVector(side, -0.3))
  pointFingers(left, d.clone().multiplyScalar(0.6).addScaledVector(side, 0.6).addScaledVector(gunUp, 0.2).normalize())
}

/** Hand → gun offset right now (taken every live frame, after the IK, so it is the real grip). */
export function gripOffset(g: BotGun, hand: THREE.Object3D): THREE.Matrix4 {
  const parent = g.gun.parent
  if (!parent) return new THREE.Matrix4()
  hand.updateWorldMatrix(true, false)
  parent.updateWorldMatrix(true, false)
  return hand.matrixWorld.clone().invert().multiply(parent.matrixWorld).multiply(g.gun.matrix)
}

/** Once dead, the gun stays in the right hand wherever the death clip throws it. */
export function carryGun(g: BotGun, hand: THREE.Object3D, rel: THREE.Matrix4): void {
  const parent = g.gun.parent
  if (!parent) return
  hand.updateWorldMatrix(true, false)
  parent.updateWorldMatrix(true, false)
  g.gun.matrix.copy(parent.matrixWorld).invert().multiply(hand.matrixWorld).multiply(rel)
  g.gun.matrixWorldNeedsUpdate = true
}
