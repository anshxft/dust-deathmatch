import * as THREE from 'three'
import { dressGun } from '../weapons/gunLook'

/**
 * Bots carry a long gun two-handed. The clips only have pistol poses, so after the clip poses the body the gun is
 * placed at the right shoulder along the aim, and two-bone IK puts the right hand on the grip and the left hand on
 * the handguard (or down at the magazine while reloading).
 */

export type BotGunKind = 'rifle' | 'smg' | 'm4' | 'tommy' | 'lmg' | 'shotgun' | 'lever' | 'double'

/**
 * Named attachment points of a gun, in gun space: origin at the butt, +X toward the muzzle, +Y up, metres.
 * stock = where it rests on the shoulder, grip = the pistol grip (right palm), foregrip = the handguard (left palm),
 * mag = the magazine well (left hand while reloading). The muzzle is always (len, 0, 0).
 */
type Layout = { url: string; len: number; stock: THREE.Vector3; grip: THREE.Vector3; foregrip: THREE.Vector3; mag: THREE.Vector3 }
const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z)
/** Points given as fractions of the gun's length (x) and metres (y), so one table row fits any size. */
/** The pack's guns read small and thin on a 2 m soldier: every gun is this much longer, and THICK times fatter. */
const SIZE = 1.2
export const THICK = 1.25
const fit = (id: string, baseLen: number, grip: [number, number], foregrip: [number, number], mag: [number, number]): Layout => {
  const len = baseLen * SIZE
  return {
    url: `/models/${id}.glb`,
    len,
    stock: v(0, 0),
    grip: v(grip[0] * len, grip[1] * SIZE),
    foregrip: v(foregrip[0], foregrip[1] * SIZE), // metres from the butt: the middle of the handguard
    mag: v(mag[0] * len, mag[1] * SIZE),
  }
}
/** Real-world length and where the hands go. Foregrips sit at most ~0.45 m from the butt so the left arm can reach them. */
/** The pack's guns are chunky, so lengths are a bit under real size to read right on a 1.85 m soldier. */
const LAYOUT: Record<BotGunKind, Layout> = {
  rifle: fit('rifle', 0.74, [0.32, -0.06], [0.52, -0.03], [0.46, -0.16]),
  smg: fit('smg', 0.5, [0.38, -0.06], [0.42, -0.03], [0.48, -0.15]),
  m4: fit('m4', 0.72, [0.3, -0.06], [0.52, -0.03], [0.46, -0.16]),
  tommy: fit('tommy', 0.62, [0.34, -0.06], [0.46, -0.03], [0.5, -0.15]),
  lmg: fit('lmg', 0.95, [0.28, -0.06], [0.52, -0.04], [0.45, -0.17]),
  shotgun: fit('shotgun', 0.9, [0.3, -0.05], [0.54, -0.03], [0.5, -0.12]),
  lever: fit('lever', 0.95, [0.3, -0.05], [0.52, -0.03], [0.5, -0.12]),
  double: fit('double', 0.85, [0.3, -0.05], [0.5, -0.03], [0.5, -0.12]),
}
export const botGunUrl = (kind: BotGunKind) => LAYOUT[kind].url

/** Gun pitch when not aiming: muzzle down in front of the feet (low ready), and while reloading. */
const LOW_READY = -0.55
const RELOAD_PITCH = -0.3
/** Seconds of the left hand's trip down to the magazine and back. */
const MAG_SWAP_SEC = 2.2

/** `grip` and `support` are the model's own pt_grip / pt_support nodes (right palm, left palm), in gun space: butt at the origin, +X to the muzzle. */
export type BotGun = { gun: THREE.Group; kind: BotGunKind; flash: THREE.Sprite; grip: THREE.Vector3; support: THREE.Vector3 }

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
  model.scale.set(s, s * THICK, s * THICK)
  model.position.set(-box.min.x * s, -centre.y * s * THICK, -centre.z * s * THICK)
  // the pack's guns carry their own hand points; fall back to the table where a model has none
  const point = (name: string, fallback: THREE.Vector3) => {
    const node = src.getObjectByName(name)
    if (!node) return fallback.clone()
    src.updateWorldMatrix(true, true)
    const p = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld)
    return new THREE.Vector3((p.x - box.min.x) * s, (p.y - centre.y) * s * THICK, (p.z - centre.z) * s * THICK)
  }
  const grip = point('pt_grip', LAYOUT[kind].grip)
  const support = point('pt_support', LAYOUT[kind].foregrip)
  const gun = new THREE.Group()
  gun.matrixAutoUpdate = false
  gun.add(model)
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  flash.position.set(len + 0.05, 0.02, 0)
  flash.visible = false
  flash.raycast = () => {}
  gun.add(flash)
  return { gun, kind, flash, grip, support }
}

export type ArmRig = {
  upper: THREE.Object3D
  lower: THREE.Object3D
  hand: THREE.Object3D
  finger: THREE.Object3D | undefined
  /** knuckle bones that give the palm its roll, and which way the palm faces in the bind pose's cross product */
  index: THREE.Object3D | undefined
  pinky: THREE.Object3D | undefined
  palmSign: number
}

export function armRig(root: THREE.Object3D, side: 'l' | 'r'): ArmRig | null {
  const get = (n: string) => root.getObjectByName(`${n}_${side}`)
  const upper = get('upperarm')
  const lower = get('lowerarm')
  const hand = get('hand')
  return upper && lower && hand ? { upper, lower, hand, finger: get('middle_01'), index: get('index_01'), pinky: get('pinky_01'), palmSign: side === 'l' ? 1 : -1 } : null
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

const pu = new THREE.Vector3()
const pw = new THREE.Vector3()
const pn = new THREE.Vector3()
const pm = new THREE.Vector3()
/** Turn a hand so its fingers (wrist to middle knuckle) run along `fingers` and its palm faces `palm`. */
function orientHand(rig: ArmRig, fingers: THREE.Vector3, palm: THREE.Vector3): void {
  if (!rig.finger || !rig.index || !rig.pinky) return
  aimSegment(rig.hand, rig.finger, fingers)
  rig.hand.getWorldPosition(pm)
  rig.finger.getWorldPosition(pu).sub(pm).normalize()
  rig.index.getWorldPosition(pw).sub(rig.pinky.getWorldPosition(pn)).normalize()
  const now = new THREE.Vector3().crossVectors(pu, pw).multiplyScalar(rig.palmSign)
  const want = palm.clone().addScaledVector(fingers, -palm.dot(fingers)).normalize()
  now.addScaledVector(fingers, -now.dot(fingers)).normalize()
  const angle = Math.atan2(new THREE.Vector3().crossVectors(now, want).dot(fingers), now.dot(want))
  turnWorld(rig.hand, qd.setFromAxisAngle(fingers, angle))
}

/** Debug view: when `on`, holdGun records every attachment point and IK target (world space) for LobbyHero to draw. */
export const holdDebug = { on: false, pts: {} as Record<string, THREE.Vector3> }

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
  /** how much further out the gun is carried, for a body with a thick vest (m) */
  clear = 0,
): void {
  const L = LAYOUT[g.kind]
  const want = reloading ? RELOAD_PITCH : aiming ? aimPitch : LOW_READY
  s.pitch += (want - s.pitch) * Math.min(1, dt * 10)
  s.reloadT = reloading ? s.reloadT + dt : 0
  const flat = facing.clone().setY(0).normalize()
  const side = new THREE.Vector3().crossVectors(flat, UP).normalize() // the bot's right
  const d = flat.clone().multiplyScalar(Math.cos(s.pitch)).addScaledVector(UP, Math.sin(s.pitch)).normalize()
  const gunUp = new THREE.Vector3().crossVectors(side, d).normalize()
  // the full clearance only while the gun hangs low; as it comes up the butt returns to the shoulder
  const out = clear * (0.2 + 0.8 * THREE.MathUtils.clamp(s.pitch / LOW_READY, 0, 1))
  // butt in the shoulder pocket: a little in from the right shoulder joint and forward of it
  const butt = right.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(side, -0.05).addScaledVector(flat, 0.06 + out).addScaledVector(UP, -0.03)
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
  let support = at(L.foregrip).addScaledVector(gunUp, -0.06).addScaledVector(side, -0.04)
  if (reloading) {
    // left hand drops to the magazine, pulls it, comes back up: one trip over the reload
    const k = Math.sin(Math.min(1, s.reloadT / MAG_SWAP_SEC) * Math.PI)
    support = at(L.mag).addScaledVector(UP, -0.25 * k).addScaledVector(side, -0.05)
  }
  if (holdDebug.on) {
    const p = holdDebug.pts
    p.stock = at(L.stock)
    p.grip = at(L.grip)
    p.foregrip = at(L.foregrip)
    p.muzzle = at(v(L.len, 0))
    p.rightHandIK = grip
    p.leftHandIK = support
  }
  reach(right, grip, right.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, -0.4).addScaledVector(side, 0.35))
  pointFingers(right, d.clone().multiplyScalar(0.4).addScaledVector(gunUp, -0.7).addScaledVector(side, -0.5).normalize())
  reach(left, support, left.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, -0.5).addScaledVector(side, -0.3))
  pointFingers(left, d.clone().multiplyScalar(0.6).addScaledVector(side, 0.6).addScaledVector(gunUp, 0.2).normalize())
}

/**
 * Display hold (lobby soldier): a real idle clip poses the arms, and the gun is a child of the right-hand bone.
 * `measureHandOffset` finds where the rifle sits in the hand once, on a frame of the clip; every other gun then
 * takes the same hand position with its own grip point on the palm (LAYOUT, the per-gun config above). Only the
 * left hand is solved (IK) onto each gun's foregrip.
 */
const handWorld = new THREE.Matrix4()

/** Where the rifle sits in the right hand's bone space, solved in Blender (scripts/blender/rifle_anims.py --idle prints it); row-major. */
const HAND_OFFSET = [0.841, 0.2234, 0.5106, -0.3545, 0.3117, -0.9347, -0.1046, -0.0095, 0.4544, 0.2471, -0.8566, -0.1599, 0, 0, 0, 1]
export const handOffset = (): THREE.Matrix4 => new THREE.Matrix4().set(...(HAND_OFFSET as Parameters<THREE.Matrix4['set']>))

/** Display hold: the left hand sits a little nearer the body than the bots' foregrip, so the elbow stays bent. */
const FOREGRIP_EASE = 1
/** The rifle's pt_grip in gun space (butt origin, THICK and SIZE applied): where scripts/blender/rifle_anims.py puts the right palm. */
const RIFLE_GRIP = new THREE.Vector3(0.3885, 0.0533, 0)
const shift = new THREE.Matrix4()
/** Put the gun in the right hand (offset measured for the rifle, moved so this gun's grip point lands where the rifle's was), then solve the left hand onto the foregrip. */
export function holdInHand(g: BotGun, right: ArmRig, left: ArmRig, offset: THREE.Matrix4): void {
  const L = LAYOUT[g.kind]
  const rifleGrip = RIFLE_GRIP
  right.hand.updateWorldMatrix(true, false)
  handWorld.copy(right.hand.matrixWorld).multiply(offset)
  // the hand has a scale (the model is scaled to a soldier's height): a gun is never scaled
  handWorld.multiply(shift.makeTranslation(rifleGrip.x - g.grip.x, rifleGrip.y - g.grip.y, rifleGrip.z - g.grip.z))
  const pos = new THREE.Vector3()
  const rot = new THREE.Quaternion()
  handWorld.decompose(pos, rot, new THREE.Vector3())
  handWorld.compose(pos, rot, new THREE.Vector3(1, 1, 1))
  const parent = g.gun.parent
  if (parent) {
    parent.updateWorldMatrix(true, false)
    g.gun.matrix.copy(parent.matrixWorld).invert().multiply(handWorld)
  } else g.gun.matrix.copy(handWorld)
  g.gun.matrixWorldNeedsUpdate = true
  const d = new THREE.Vector3().setFromMatrixColumn(handWorld, 0)
  const gunUp = new THREE.Vector3().setFromMatrixColumn(handWorld, 1)
  const side = new THREE.Vector3().setFromMatrixColumn(handWorld, 2)
  const support = g.support.clone().setX(g.support.x * FOREGRIP_EASE).applyMatrix4(handWorld).addScaledVector(gunUp, -0.075).addScaledVector(side, -0.07)
  const out = left.upper.getWorldPosition(new THREE.Vector3()).sub(right.upper.getWorldPosition(new THREE.Vector3())).setY(0).normalize()
  reach(left, support, left.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, -0.5).addScaledVector(out, 0.3))
  // left hand cups the handguard from below: palm up against it, fingers reaching across and curling up the far side
  orientHand(left, side.clone().multiplyScalar(0.9).addScaledVector(d, 0.25).normalize(), gunUp)
  if (holdDebug.on) {
    const p = holdDebug.pts
    p.stock = L.stock.clone().applyMatrix4(handWorld)
    p.grip = g.grip.clone().applyMatrix4(handWorld)
    p.foregrip = g.support.clone().applyMatrix4(handWorld)
    p.muzzle = new THREE.Vector3(L.len, 0, 0).applyMatrix4(handWorld)
    p.rightHandIK = right.hand.getWorldPosition(new THREE.Vector3())
    p.leftHandIK = support
  }
}
