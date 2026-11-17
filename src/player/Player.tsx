import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CapsuleCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { sfx } from '../audio/sfx'
import { useInput } from '../input/useInput'
import type { MoveInput } from '../input/input'
import { MOVE, nextVelocity } from './movement'
import { getHud } from '../ui/hudStore'

export type PlayerHandle = {
  getEye: () => { position: THREE.Vector3; direction: THREE.Vector3 }
  getSpeed: () => number
  isOnGround: () => boolean
  isCrouching: () => boolean
  isWalking: () => boolean
  isSprinting: () => boolean
  isAiming: () => boolean
  addLookKick: (yaw: number, pitch: number) => void
  input: () => MoveInput
  takeWheel: () => number
}

type Props = {
  ref?: Ref<PlayerHandle>
  spawn?: [number, number, number]
  sensitivity?: number
}

const CAPSULE_HALF = 0.5
const CAPSULE_RADIUS = 0.35
const FOOT_TO_CENTER = CAPSULE_HALF + CAPSULE_RADIUS
const MAX_DT = 1 / 30
const STEP_DISTANCE = 2.2
const BASE_FOV = 75
const SPRINT_FOV = 83
const PITCH_LIMIT = THREE.MathUtils.degToRad(89)

export function Player({ ref, spawn = [0, 2, 8], sensitivity = 0.0022 }: Props) {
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
  const stepDist = useRef(0)
  const sprinting = useRef(false)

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

  useImperativeHandle(ref, () => ({
    getEye: () => ({
      position: camera.position.clone(),
      direction: camera.getWorldDirection(new THREE.Vector3()),
    }),
    getSpeed: () => Math.hypot(velH.current[0], velH.current[1]),
    isOnGround: () => grounded.current,
    isCrouching: () => input.current.crouch,
    isWalking: () => input.current.walk,
    isSprinting: () => sprinting.current,
    isAiming: () => input.current.aim,
    addLookKick: (y, p) => {
      yaw.current += y
      pitch.current = THREE.MathUtils.clamp(pitch.current + p, -PITCH_LIMIT, PITCH_LIMIT)
    },
    input: () => input.current,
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
    const inp = input.current

    const fovScale = camera instanceof THREE.PerspectiveCamera ? camera.fov / BASE_FOV : 1
    const sens = sensitivity * fovScale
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
    sprinting.current = inp.sprint && inp.forward > 0 && !inp.crouch && !inp.walk && !inp.fire && !inp.aim
    const maxSpeed = inp.crouch
      ? MOVE.crouchSpeed
      : inp.walk
        ? MOVE.walkSpeed
        : inp.aim
          ? MOVE.aimSpeed
        : sprinting.current
          ? MOVE.sprintSpeed
          : MOVE.runSpeed
    velH.current = nextVelocity(velH.current, wish, grounded.current, maxSpeed, dt)

    if (grounded.current && inp.jump && !jumpHeld.current) velY.current = MOVE.jumpSpeed
    jumpHeld.current = inp.jump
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
    if (next.y < -30) {
      next.x = spawn[0]
      next.y = spawn[1]
      next.z = spawn[2]
      velY.current = 0
      velH.current = [0, 0]
    }
    rb.setNextKinematicTranslation(next)

    const horizSpeed = Math.hypot(velH.current[0], velH.current[1])
    if (grounded.current && !inp.walk && !inp.crouch && horizSpeed > MOVE.walkSpeed + 0.5) {
      stepDist.current += horizSpeed * dt
      if (stepDist.current >= (sprinting.current ? STEP_DISTANCE * 1.3 : STEP_DISTANCE)) {
        stepDist.current = 0
        sfx.play('step')
      }
    }

    const targetEye = inp.crouch ? MOVE.eyeCrouch : MOVE.eyeStand
    eyeHeight.current += (targetEye - eyeHeight.current) * Math.min(1, dt * 12)
    camera.position.set(next.x, next.y - FOOT_TO_CENTER + eyeHeight.current, next.z)
    camera.rotation.order = 'YXZ'
    camera.rotation.set(pitch.current, yaw.current, 0)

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
