import { pushDoor } from '../game/doors'
import { getSettings } from '../ui/settings'
import { MAX_HP } from '../game/health'
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CapsuleCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { sfx } from '../audio/sfx'
import { useInput } from '../input/useInput'
import { isPlaying, isTouchPlaying } from '../input/touch'
import { aimSlowdown, STRENGTH } from './aimAssist'
import type { MoveInput } from '../input/input'
import { MOVE, nextVelocity } from './movement'
import { getHud, setHud } from '../ui/hudStore'
import { registerTarget } from '../weapons/targets'
import { TAG_SEC, tagSpeedMult } from '../weapons/wallbang'
import { isMatchLive, markStarted } from '../game/matchStore'
import { HELMET_HEAD_MULT, hasHelmet, heal, registerHeal, setDamageBuff, setHelmet, speedBoost, startBoost } from '../game/effects'
import { resetBackpack, spendItem, type Consumable } from '../game/backpack'
import { PICKUP_INFO, pickupEffect } from '../game/pickupRules'
import { consumePerk } from '../chain/vault'
import { perkEffect, startingHp } from '../game/perks'
import { beginChainMatch } from '../chain/chainStore'
import { farthestSpawn, livingActors, registerActor } from '../bots/actors'
import { getLobby } from '../game/boot'
import { getNet, sendNet } from '../net/netStore'
import { practiceOnly } from '../chain/chainStore'
import { DEATH_ROLL_MAX, DEATH_TURN_RATE, easeAngle, lookAt } from './deathCam'
import type { Vec3 } from '../map/building'
import { findVault, VAULT_SEC } from '../map/vaults'
import { CLIMB_SPEED, DECK_SPOT, ladderGrab, LADDER_TOP, LADDER_YAW, onLadder } from '../map/ladder'

export type PlayerHandle = {
  getEye: () => { position: THREE.Vector3; direction: THREE.Vector3 }
  getSpeed: () => number
  isOnGround: () => boolean
  isCrouching: () => boolean
  isProne: () => boolean
  isWalking: () => boolean
  isSprinting: () => boolean
  isAiming: () => boolean
  addLookKick: (yaw: number, pitch: number) => void
  input: () => MoveInput
  takeWheel: () => number
  isDead: () => boolean
  getFeet: () => THREE.Vector3
  /** feet height while on the windmill ladder (getting on and off included), else null */
  getClimb: () => number | null
}

type Props = {
  ref?: Ref<PlayerHandle>
  spawn?: [number, number, number]
  /** respawn points; the one farthest from living enemies is used */
  spawns?: Array<{ pos: Vec3 }>
  sensitivity?: number
}

const CAPSULE_HALF = 0.5
const LEAN_DIST = 0.5
const LEAN_ROLL = 0.14
const CAPSULE_RADIUS = 0.35
const FOOT_TO_CENTER = CAPSULE_HALF + CAPSULE_RADIUS
const MAX_DT = 1 / 30
const STEP_DISTANCE = 2.2
const BASE_FOV = 75
const SPRINT_FOV = 83
const RESPAWN_SEC = 5
const SPAWN_PROTECT_MS = 4000
const NEUTRAL: MoveInput = { forward: 0, right: 0, lean: 0, jump: false, crouch: false, walk: false, sprint: false, fire: false, aim: false, reload: false, interact: false, drop: false, slot: null, cycleNade: false, crouchToggle: false, prone: false, useItem: null }
const PITCH_LIMIT = THREE.MathUtils.degToRad(89)
const aimDir = new THREE.Vector3()
/** A scripted move of the body: through a window, onto or off the ladder. */
type Move = { from: THREE.Vector3; to: THREE.Vector3; t: number; sec: number; hop: number; eye: number; ladder?: number }
const bodyAt = ([x, y, z]: Vec3) => new THREE.Vector3(x, y + FOOT_TO_CENTER, z)

export function Player({ ref, spawn = [0, 2, 8], spawns, sensitivity = 0.0022 }: Props) {
  const camera = useThree((s) => s.camera)
  const canvas = useThree((s) => s.gl.domElement)
  const { world, rapier } = useRapier()
  const body = useRef<RapierRigidBody>(null)
  const { input, look, wheel } = useInput(canvas)

  const yaw = useRef(0)
  const pitch = useRef(0)
  const velH = useRef<[number, number]>([0, 0])
  const velY = useRef(0)
  const grounded = useRef(false)
  const eyeHeight = useRef<number>(MOVE.eyeStand)
  const jumpHeld = useRef(false)
  /** toggled stance (C crouch, Z prone); holding Ctrl still crouches on top of it */
  const stance = useRef<'stand' | 'crouch' | 'prone'>('stand')
  const crouching = useRef(false)
  const prevPress = useRef<{ c: boolean; z: boolean; item: string | null }>({ c: false, z: false, item: null })
  const vault = useRef<Move | null>(null)
  /** feet height on the windmill ladder; `climbing` also covers the moves onto and off it */
  const ladder = useRef<number | null>(null)
  const climbing = useRef(false)
  const rung = useRef(0)
  const lean = useRef(0)
  const stepDist = useRef(0)
  const sprinting = useRef(false)
  const hp = useRef(MAX_HP)
  const deadFor = useRef(-1)
  /** where the fallen camera looks while dead (it turns to the killer); the player's own aim is left untouched */
  const deathView = useRef({ yaw: 0, pitch: 0 })
  const feet = useRef(new THREE.Vector3(...spawn))
  const pendingTeleport = useRef<THREE.Vector3 | null>(null)
  const protectedUntil = useRef(Infinity)
  const taggedUntil = useRef(0)

  const controllerRef = useRef<ReturnType<typeof world.createCharacterController> | null>(null)
  useEffect(() => {
    const c = world.createCharacterController(0.02)
    c.enableAutostep(0.4, 0.2, true)
    c.enableSnapToGround(0.3)
    c.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(50))
    c.setApplyImpulsesToDynamicBodies(true)
    controllerRef.current = c
    return () => {
      controllerRef.current = null
      world.removeCharacterController(c)
    }
  }, [world])

  useEffect(() => {
    setHud({ hp: MAX_HP, dead: false, respawnIn: 0 })
    const onLock = () => {
      // every lock (re)starts the clock: harmless if already running, and recovers if the match store was reset
      if (isPlaying()) markStarted()
      // the room keeps one clock: ask for it on every (re)start so a pause does not drift
      if (isPlaying() && isMatchLive() && getLobby().mode === 'friends') sendNet({ t: 'start' })
      // protection counts from when the deploy screen lifts; until then it is Infinity, so nothing can hurt you
      if (isPlaying() && isMatchLive() && protectedUntil.current === Infinity) {
        protectedUntil.current = performance.now() + SPAWN_PROTECT_MS
        setHud({ protectedUntil: protectedUntil.current })
        markStarted()
        if (getLobby().mode === 'friends') {
          practiceOnly('friends match')
          // everyone would otherwise start on the same spot
          const seat = Number(getNet().you.split('-')[1]) || 0
          if (spawns?.length) pendingTeleport.current = new THREE.Vector3(...spawns[seat % Math.min(9, spawns.length)].pos)
        } else beginChainMatch()
        // a perk won from a lobby vault crate applies once, at the start of this match
        const tier = consumePerk()
        const fx = tier ? perkEffect(tier) : null
        if (fx) {
          hp.current = startingHp(tier)
          if (fx.helmet) setHelmet(true)
          if (fx.damage) setDamageBuff(fx.damage.mult, fx.damage.sec)
          setHud({ hp: hp.current, helmet: fx.helmet || hasHelmet(), pickup: { label: `Vault perk: ${['', 'Common', 'Rare', 'Epic', 'Legendary'][tier ?? 0]}`, at: performance.now() } })
        }
      }
    }
    document.addEventListener('pointerlockchange', onLock)
    window.addEventListener('deployed', onLock)
    const offTarget = registerTarget('player', (damage, isHead, attacker) => {
      if (deadFor.current >= 0 || performance.now() < protectedUntil.current) return 'ignored'
      hp.current = Math.max(0, hp.current - (isHead && hasHelmet() ? Math.round(damage * HELMET_HEAD_MULT) : damage))
      taggedUntil.current = performance.now() / 1000 + TAG_SEC
      const from = livingActors().find((a) => a.id === attacker)?.feet()
      let hurtDir: number | null = null
      if (from) {
        const worldAngle = Math.atan2(from.x - feet.current.x, from.z - feet.current.z)
        const facing = Math.atan2(-Math.sin(yaw.current), -Math.cos(yaw.current))
        hurtDir = Math.atan2(Math.sin(facing - worldAngle), Math.cos(facing - worldAngle))
      }
      setHud({ hp: hp.current, hurtAt: performance.now(), hurtDir })
      if (hp.current > 0) return 'hit'
      deadFor.current = 0
      deathView.current = { yaw: yaw.current, pitch: pitch.current }
      setHelmet(false)
      setHud({ helmet: false, dead: true, respawnIn: RESPAWN_SEC, killedBy: { id: attacker, headshot: isHead } })
      return 'kill'
    })
    const offActor = registerActor({
      id: 'player',
      kind: 'player',
      alive: () => deadFor.current < 0 && performance.now() > protectedUntil.current,
      feet: () => feet.current.clone(),
      eye: () => camera.position.clone(),
    })
    const offHeal = registerHeal((amount, cap) => {
      if (deadFor.current >= 0) return
      hp.current = Math.min(Math.max(cap, hp.current), hp.current + amount)
      setHud({ hp: hp.current })
    })
    return () => {
      offHeal()
      document.removeEventListener('pointerlockchange', onLock)
      window.removeEventListener('deployed', onLock)
      offTarget()
      offActor()
    }
  }, [camera])

  /** Medkit / bandage / inhaler from the backpack: same effects as the floor pickups, never wasted at full health. */
  const useCarriedItem = (item: Consumable) => {
    if (deadFor.current >= 0) return
    const fx = pickupEffect(item, hp.current, hasHelmet())
    if (!fx || (fx.heal === 0 && !fx.boost) || !spendItem(item)) {
      setHud({ pickup: { label: fx ? 'Nothing to use it for' : `Health full`, at: performance.now() } })
      return
    }
    if (fx.heal > 0) heal(fx.heal, fx.cap)
    if (fx.boost) startBoost(fx.boost)
    setHud({ pickup: { label: `Used ${PICKUP_INFO[item].label}`, at: performance.now() } })
  }

  // dev-only: jump the player to a spot to check rooms and landmarks from the console (stripped from builds)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as { __teleport?: (x: number, y: number, z: number, yawRad?: number, pitchRad?: number) => void }
    w.__teleport = (x, y, z, yawRad, pitchRad) => {
      body.current?.setTranslation({ x, y, z }, true)
      if (yawRad !== undefined) yaw.current = yawRad
      if (pitchRad !== undefined) pitch.current = pitchRad
    }
    return () => {
      delete w.__teleport
    }
  }, [])

  useImperativeHandle(ref, () => ({
    getEye: () => ({
      position: camera.position.clone(),
      direction: camera.getWorldDirection(new THREE.Vector3()),
    }),
    getSpeed: () => Math.hypot(velH.current[0], velH.current[1]),
    isOnGround: () => grounded.current,
    isCrouching: () => crouching.current,
    isProne: () => stance.current === 'prone',
    isWalking: () => input.current.walk,
    isSprinting: () => sprinting.current,
    isAiming: () => input.current.aim,
    addLookKick: (y, p) => {
      yaw.current += y
      pitch.current = THREE.MathUtils.clamp(pitch.current + p, -PITCH_LIMIT, PITCH_LIMIT)
    },
    input: () => input.current,
    isDead: () => deadFor.current >= 0,
    getFeet: () => feet.current.clone(),
    getClimb: () => (climbing.current ? feet.current.y : null),
    takeWheel: () => {
      const w = wheel.current
      wheel.current = 0
      return w
    },
  }))

  useFrame((_, rawDt) => {
    const rb = body.current
    if (!rb) return
    const dt = Math.min(rawDt, MAX_DT)
    const dead = deadFor.current >= 0
    if (dead) {
      deadFor.current += dt
      const left = Math.max(0, RESPAWN_SEC - deadFor.current)
      setHud({ respawnIn: Math.ceil(left) })
      if (left <= 0) {
        const enemies = livingActors()
          .filter((a) => a.id !== 'player')
          .map((a) => a.feet().toArray() as [number, number, number])
        const s = spawns?.length ? farthestSpawn(spawns, enemies).pos : spawn
        pendingTeleport.current = new THREE.Vector3(s[0], s[1], s[2])
        deadFor.current = -1
        resetBackpack()
        stance.current = 'stand'
        hp.current = MAX_HP
        velH.current = [0, 0]
        velY.current = 0
        protectedUntil.current = performance.now() + SPAWN_PROTECT_MS
        setHud({ hp: MAX_HP, dead: false, respawnIn: 0, protectedUntil: protectedUntil.current, killedBy: null })
      }
    }
    const inp = dead ? NEUTRAL : input.current
    if (dead && climbing.current) {
      // shot off the ladder: drop where you are
      ladder.current = null
      vault.current = null
      climbing.current = false
    }

    const fovScale = camera instanceof THREE.PerspectiveCamera ? camera.fov / BASE_FOV : 1
    // aim friction: turning eases off a little while the crosshair is on a visible enemy (see aimAssist.ts)
    let assist = 1
    if (!dead && (look.current.dx !== 0 || look.current.dy !== 0)) {
      const eye = camera.position
      const targets = livingActors()
        .filter((a) => a.kind !== 'player')
        .map((a) => {
          const f = a.feet()
          const e = a.eye()
          return { x: (f.x + e.x) / 2, y: (f.y + e.y) / 2 + 0.15, z: (f.z + e.z) / 2 }
        })
      const self = rb.collider(0)
      assist = aimSlowdown(eye, camera.getWorldDirection(aimDir), targets, isTouchPlaying() ? STRENGTH.touch : STRENGTH.mouse, (to, dist) => {
        const dir = { x: (to.x - eye.x) / dist, y: (to.y - eye.y) / dist, z: (to.z - eye.z) / dist }
        // stop a metre short so the target's own body never counts as the obstacle
        return world.castRay(new rapier.Ray(eye, dir), Math.max(0, dist - 1), true, undefined, undefined, self) === null
      })
    }
    if (import.meta.env.DEV && (look.current.dx !== 0 || look.current.dy !== 0)) (window as unknown as { __assist?: number }).__assist = assist
    const sens = sensitivity * getSettings().sensitivity * fovScale * assist
    yaw.current -= look.current.dx * sens
    pitch.current = THREE.MathUtils.clamp(pitch.current - look.current.dy * sens, -PITCH_LIMIT, PITCH_LIMIT)
    look.current = { dx: 0, dy: 0 }

    const sin = Math.sin(yaw.current)
    const cos = Math.cos(yaw.current)
    const wish: [number, number] = [
      -sin * inp.forward + cos * inp.right,
      -cos * inp.forward - sin * inp.right,
    ]
    const len = Math.hypot(wish[0], wish[1])
    if (len > 1) {
      wish[0] /= len
      wish[1] /= len
    }
    // stance toggles and backpack items fire once per key press
    if (inp.crouchToggle && !prevPress.current.c) stance.current = stance.current === 'crouch' ? 'stand' : 'crouch'
    if (inp.prone && !prevPress.current.z) stance.current = stance.current === 'prone' ? 'stand' : 'prone'
    if (inp.useItem && inp.useItem !== prevPress.current.item) useCarriedItem(inp.useItem)
    prevPress.current = { c: inp.crouchToggle, z: inp.prone, item: inp.useItem }
    const standingUp = inp.jump && !jumpHeld.current && stance.current !== 'stand'
    if (standingUp) stance.current = 'stand'
    const prone = stance.current === 'prone' && !inp.crouch
    crouching.current = !prone && (inp.crouch || stance.current === 'crouch')
    sprinting.current = inp.sprint && inp.forward > 0 && !crouching.current && !prone && !inp.walk && !inp.fire && !inp.aim
    const maxSpeed = prone
      ? MOVE.proneSpeed
      : crouching.current
      ? MOVE.crouchSpeed
      : inp.walk
        ? MOVE.walkSpeed
        : inp.aim
          ? MOVE.aimSpeed
        : sprinting.current
          ? MOVE.sprintSpeed
          : MOVE.runSpeed
    const slowed = maxSpeed * tagSpeedMult(performance.now() / 1000, taggedUntil.current) * speedBoost()
    velH.current = nextVelocity(velH.current, wish, grounded.current, slowed, dt)

    const jumpPressed = inp.jump && !jumpHeld.current
    jumpHeld.current = inp.jump
    // scripted moves and the ladder place the body and camera themselves (a kinematic body, no collision on the way)
    const place = (pos: THREE.Vector3, eye: number, roll = 0, bob = 0) => {
      rb.setNextKinematicTranslation(pos)
      feet.current.set(pos.x, pos.y - FOOT_TO_CENTER, pos.z)
      eyeHeight.current += (eye - eyeHeight.current) * Math.min(1, dt * 14)
      camera.position.set(pos.x, pos.y - FOOT_TO_CENTER + eyeHeight.current + bob, pos.z)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(pitch.current, yaw.current, roll)
      if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - BASE_FOV) > 0.05) {
        camera.fov += (BASE_FOV - camera.fov) * Math.min(1, dt * 8)
        camera.updateProjectionMatrix()
      }
    }
    const startMove = (to: THREE.Vector3, sec: number, hop: number, eye: number, then?: number) => {
      const c = rb.translation()
      vault.current = { from: new THREE.Vector3(c.x, c.y, c.z), to, t: 0, sec, hop, eye, ladder: then }
      velH.current = [0, 0]
      velY.current = 0
      grounded.current = false
    }
    // walking into a shut door shoves it open (F still works too)
    if (!dead) pushDoor(feet.current, wish[0], wish[1])
    // walking into the windmill ladder takes hold of it
    if (!dead && !climbing.current && !vault.current && !prone) {
      const at = ladderGrab(feet.current, wish[0])
      if (at !== null) {
        climbing.current = true
        stance.current = 'stand'
        startMove(bodyAt(onLadder(at)), 0.4, 0.1, MOVE.eyeStand, at)
      }
    }
    // Space next to a ground-floor window while looking through it: climb through instead of jumping
    if (jumpPressed && grounded.current && !vault.current && !climbing.current) {
      const v = findVault(feet.current.x, feet.current.z, -sin, -cos)
      if (v) {
        const c = rb.translation()
        startMove(new THREE.Vector3(v.to[0], c.y, v.to[1]), VAULT_SEC, 0.45, MOVE.eyeCrouch)
      }
    }
    if (vault.current) {
      const vt = vault.current
      vt.t = Math.min(1, vt.t + dt / vt.sec)
      const k = vt.t * vt.t * (3 - 2 * vt.t)
      const pos = vt.from.clone().lerp(vt.to, k)
      pos.y += Math.sin(Math.PI * vt.t) * vt.hop
      if (climbing.current && vt.ladder !== undefined) {
        // turn to face the rungs while taking hold
        const turn = Math.atan2(Math.sin(LADDER_YAW - yaw.current), Math.cos(LADDER_YAW - yaw.current))
        yaw.current += turn * Math.min(1, dt * 10)
        pitch.current += (0.1 - pitch.current) * Math.min(1, dt * 8)
      }
      place(pos, vt.eye, climbing.current ? Math.sin(Math.PI * vt.t) * 0.06 : 0)
      if (vt.t >= 1) {
        vault.current = null
        if (vt.ladder !== undefined) ladder.current = vt.ladder
        else climbing.current = false
      }
      return
    }
    if (ladder.current !== null) {
      const y = THREE.MathUtils.clamp(ladder.current + inp.forward * CLIMB_SPEED * dt, 0, LADDER_TOP)
      rung.current += Math.abs(y - ladder.current)
      if (Math.floor(rung.current / 0.7) !== Math.floor((rung.current - Math.abs(y - ladder.current)) / 0.7)) sfx.play('step', 0.7)
      ladder.current = y
      // the body rocks from side to side and heaves up a little with each pair of rungs
      const phase = (y / 0.7) * Math.PI * 2
      place(bodyAt(onLadder(y)), MOVE.eyeStand, Math.sin(phase / 2) * 0.035, Math.abs(Math.sin(phase / 2)) * 0.05)
      if (jumpPressed) {
        // let go: drop away from the tower
        ladder.current = null
        climbing.current = false
        velH.current = [-2, 0]
      } else if (y >= LADDER_TOP && inp.forward > 0) {
        ladder.current = null
        startMove(bodyAt([DECK_SPOT[0], DECK_SPOT[1] + 0.02, DECK_SPOT[2]]), 0.75, 0.4, MOVE.eyeStand)
      } else if (y <= 0.001 && inp.forward < 0) {
        ladder.current = null
        climbing.current = false
      }
      return
    }
    if (grounded.current && jumpPressed && !standingUp) velY.current = MOVE.jumpSpeed
    velY.current -= MOVE.gravity * dt

    const controller = controllerRef.current
    if (!controller || rb.numColliders() === 0) return
    const collider = rb.collider(0)
    const desired = { x: velH.current[0] * dt, y: velY.current * dt, z: velH.current[1] * dt }
    controller.computeColliderMovement(collider, desired, rapier.QueryFilterFlags.EXCLUDE_SENSORS)
    const moved = controller.computedMovement()
    grounded.current = controller.computedGrounded()
    if (grounded.current && velY.current < 0) velY.current = 0
    if (!grounded.current && desired.y > 0 && moved.y < desired.y * 0.5) velY.current = 0

    const p = rb.translation()
    const next = { x: p.x + moved.x, y: p.y + moved.y, z: p.z + moved.z }
    if (pendingTeleport.current) {
      next.x = pendingTeleport.current.x
      next.y = pendingTeleport.current.y
      next.z = pendingTeleport.current.z
      pendingTeleport.current = null
    }
    if (next.y < -30) {
      next.x = spawn[0]
      next.y = spawn[1]
      next.z = spawn[2]
      velY.current = 0
      velH.current = [0, 0]
    }
    rb.setNextKinematicTranslation(next)
    feet.current.set(next.x, next.y - FOOT_TO_CENTER, next.z)

    const horizSpeed = Math.hypot(velH.current[0], velH.current[1])
    if (grounded.current && !inp.walk && !crouching.current && !prone && horizSpeed > MOVE.walkSpeed + 0.5) {
      stepDist.current += horizSpeed * dt
      if (stepDist.current >= (sprinting.current ? STEP_DISTANCE * 1.3 : STEP_DISTANCE)) {
        stepDist.current = 0
        sfx.play('step', sprinting.current ? 1.3 : 0.9)
      }
    }

    const targetEye = deadFor.current >= 0 ? 0.35 : prone ? MOVE.eyeProne : crouching.current ? MOVE.eyeCrouch : MOVE.eyeStand
    eyeHeight.current += (targetEye - eyeHeight.current) * Math.min(1, dt * 12)
    // lean (Q/E): shift the eye sideways and roll a little, stopping short of walls
    const leanWant = inp.lean && !sprinting.current ? inp.lean : 0
    lean.current += (leanWant - lean.current) * Math.min(1, dt * 10)
    let leanX = 0
    if (Math.abs(lean.current) > 0.01) {
      const side = new THREE.Vector3(cos, 0, -sin).multiplyScalar(Math.sign(lean.current))
      const eyeY = next.y - FOOT_TO_CENTER + eyeHeight.current
      const hit = world.castRay(new rapier.Ray({ x: next.x, y: eyeY, z: next.z }, side), LEAN_DIST + 0.15, true, undefined, undefined, collider)
      const room = hit ? Math.max(0, hit.timeOfImpact - 0.15) : LEAN_DIST
      leanX = Math.sign(lean.current) * Math.min(room, Math.abs(lean.current) * LEAN_DIST)
    }
    camera.position.set(next.x + cos * leanX, next.y - FOOT_TO_CENTER + eyeHeight.current - Math.abs(leanX) * 0.12, next.z - sin * leanX)
    camera.rotation.order = 'YXZ'
    if (deadFor.current >= 0) {
      const killerId = getHud().killedBy?.id
      const killer = killerId ? livingActors().find((a) => a.id === killerId) : undefined
      const v = deathView.current
      if (killer) {
        const to = lookAt(camera.position, killer.eye())
        v.yaw = easeAngle(v.yaw, to.yaw, dt * DEATH_TURN_RATE)
        v.pitch += (to.pitch - v.pitch) * Math.min(1, dt * DEATH_TURN_RATE)
      }
      camera.rotation.set(v.pitch, v.yaw, Math.min(DEATH_ROLL_MAX, deadFor.current * 1.2))
    } else {
      camera.rotation.set(pitch.current, yaw.current, -lean.current * LEAN_ROLL)
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = inp.aim ? getHud().aimFov : sprinting.current && horizSpeed > MOVE.runSpeed ? SPRINT_FOV : BASE_FOV
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * (inp.aim ? 14 : 8))
        camera.updateProjectionMatrix()
      }
    }
  })

  return (
    <RigidBody ref={body} type="kinematicPosition" position={spawn} colliders={false} enabledRotations={[false, false, false]}>
      <CapsuleCollider args={[CAPSULE_HALF, CAPSULE_RADIUS]} />
    </RigidBody>
  )
}
