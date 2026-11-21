import { useEffect, useRef } from 'react'
import { MAX_HP } from '../game/health'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import type { Vec3 } from '../map/building'
import { damageFor, initGun, tickGun, type GunState } from '../weapons/gun'
import { applySpread, castShot, DEAD_LAYER, SHOOTABLE_LAYER } from '../weapons/hitscan'
import { RIFLE } from '../weapons/rifle'
import { damageTarget, registerTarget } from '../weapons/targets'
import { spawnWorldTracer } from '../weapons/fxBus'
import { TAG_SEC, tagSpeedMult } from '../weapons/wallbang'
import { lobVelocity, smokeBlocks } from '../weapons/grenade'
import { smokes, throwGrenade } from '../weapons/grenadeStore'
import { GRENADE_KINDS } from '../weapons/loadout'
import { isMatchLive } from '../game/matchStore'
import { emitShot, farthestSpawn, livingActors, recentShotNear, registerActor, type Actor } from './actors'
import { aimErrorRad, burstStep, decide, initialBrain, initialBurst, stepAim, type BrainState, type Difficulty, botBulletDamage } from './brain'
import { BotModel, type BotLook } from './BotModel'
import { findPath, isOpen, randomOpenPoint, smoothPath, type NavGrid, type Point2 } from './navGrid'

type Props = {
  id: string
  grid: NavGrid
  difficulty: Difficulty
  spawns: Array<{ pos: Vec3 }>
  start: Vec3
  color: string
}

const RESPAWN_SEC = 5
const EYE_H = 1.6
const RUN_SPEED = 4.6
const ENGAGE_SPEED = 2.2
const TRACER_MAX = 120
const REPATH_SEC = 0.5
/** share of side-step speed kept while a burst is being fired */
const FIRING_MOVE = 0.25
/** beyond this many metres an engaged bot walks toward its target between bursts */
const ADVANCE_DIST = 18
/** the player counts as this much closer when a bot picks whom to fight, so fights come to you */
const PLAYER_PULL = 0.65
const TURN_RATE = 7
const SENSE_HZ = 10
const HEAR_RANGE = 45
const FOV_COS = Math.cos(THREE.MathUtils.degToRad(75))
const STUCK_SEC = 2
/** Grenade throws: chance per second while engaging, cooldown range, and distance band. */
const NADE_RATE = 0.12
const NADE_CD = [18, 35] as const
const NADE_RANGE = [8, 26] as const

type Target = { actor: Actor; dist: number }

export function Bot({ id, grid, difficulty, spawns, start, color }: Props) {
  const scene = useThree((s) => s.scene)
  const { world, rapier } = useRapier()
  const group = useRef<THREE.Group>(null)
  const body = useRef<THREE.Mesh>(null)
  const head = useRef<THREE.Mesh>(null)
  const look = useRef<BotLook>({ anim: 'idle', flash: 0, muzzle: 0, speed: 0, turn: 0 })
  const lastPos = useRef(new THREE.Vector3(start[0], 0, start[2]))

  const pos = useRef(new THREE.Vector3(start[0], 0, start[2]))
  const yaw = useRef(Math.random() * Math.PI * 2)
  const hp = useRef(MAX_HP)
  const deadFor = useRef(-1)
  const speedEma = useRef(0)
  const nextPathAt = useRef(0)
  const brain = useRef<BrainState>(initialBrain())
  const gun = useRef<GunState>(initGun(RIFLE))
  const path = useRef<Point2[]>([])
  const pathIdx = useRef(0)
  const senseTimer = useRef(Math.random() / SENSE_HZ)
  const target = useRef<Target | null>(null)
  const lastSeen = useRef<THREE.Vector3 | null>(null)
  const underFireUntil = useRef(0)
  const hitFlash = useRef(0)
  const taggedUntil = useRef(0)
  const blindUntil = useRef(0)
  const nadeCd = useRef(NADE_CD[0] * Math.random())
  const muzzle = useRef(0)
  const strafe = useRef({ dir: 1, until: 0 })
  const stuck = useRef({ since: 0, from: new THREE.Vector3() })
  const investigated = useRef<Point2 | null>(null)

  useEffect(() => {
    const offTarget = registerTarget(id, (damage) => {
      if (deadFor.current >= 0) return 'ignored'
      hp.current -= damage
      hitFlash.current = 0.12
      taggedUntil.current = performance.now() / 1000 + TAG_SEC
      underFireUntil.current = performance.now() / 1000 + 1.5
      if (hp.current > 0) return 'hit'
      deadFor.current = 0
      body.current?.layers.set(DEAD_LAYER)
      head.current?.layers.set(DEAD_LAYER)
      path.current = []
      return 'kill'
    })
    const offActor = registerActor({
      id,
      kind: 'bot',
      alive: () => deadFor.current < 0,
      feet: () => pos.current.clone(),
      eye: () => pos.current.clone().setY(pos.current.y + EYE_H),
      facing: () => [-Math.sin(yaw.current), -Math.cos(yaw.current)],
      blind: (sec) => {
        blindUntil.current = performance.now() / 1000 + sec
        target.current = null
      },
    })
    return () => {
      offTarget()
      offActor()
    }
  }, [id])

  const goTo = (goal: Point2) => {
    // A* on the 200 m grid is the costliest thing a bot does: never more than twice a second per bot
    const nowSec = performance.now() / 1000
    if (nowSec < nextPathAt.current) return
    nextPathAt.current = nowSec + REPATH_SEC
    const p = findPath(grid, [pos.current.x, pos.current.z], goal)
    path.current = p ? smoothPath(grid, p) : []
    pathIdx.current = 0
  }

  /** Distance to the first static world collider along `dir`, or null. Uses Rapier's BVH (much faster than mesh raycasts). */
  const rayWorld = (from: THREE.Vector3, dir: THREE.Vector3, max: number): number | null => {
    const d = dir.clone().normalize()
    const hit = world.castRay(new rapier.Ray(from, d), max, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC)
    return hit ? hit.timeOfImpact : null
  }

  /** Line of sight from this bot's eye to a point, blocked only by the world (not by other actors). */
  const canSee = (from: THREE.Vector3, to: THREE.Vector3) => {
    const dir = to.clone().sub(from)
    const dist = dir.length()
    const block = rayWorld(from, dir, dist)
    if (block !== null && block < dist - 0.25) return false
    return !smokeBlocks(from.toArray(), to.toArray(), smokes)
  }

  /** Second opinion against the rendered wall meshes, so nothing is ever seen or shot through a wall. */
  const meshClear = (from: THREE.Vector3, to: THREE.Vector3) => {
    const worldGroup = scene.getObjectByName('world')
    if (!worldGroup) return true
    const dir = to.clone().sub(from)
    const dist = dir.length()
    const hit = castShot(from, dir, [worldGroup], dist)
    return !hit || hit.distance >= dist - 0.25
  }

  const sense = (eye: THREE.Vector3) => {
    if (performance.now() / 1000 < blindUntil.current) {
      target.current = null
      return
    }
    let best: Target | null = null
    let bestScore = Infinity
    const facing = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current))
    const alert = brain.current.mode === 'engage' || performance.now() / 1000 < underFireUntil.current
    for (const a of livingActors()) {
      if (a.id === id) continue
      const tEye = a.eye()
      const to = tEye.clone().sub(eye)
      const dist = to.length()
      if (dist > difficulty.range) continue
      const flat = to.clone().setY(0).normalize()
      if (!alert && flat.dot(facing) < FOV_COS) continue
      if (!canSee(eye, tEye)) continue
      const score = a.kind === 'player' ? dist * PLAYER_PULL : dist
      if (!best || score < bestScore) {
        best = { actor: a, dist }
        bestScore = score
      }
    }
    if (best && !meshClear(eye, best.actor.eye())) best = null
    target.current = best
    if (best) lastSeen.current = best.actor.feet()
  }

  const respawn = () => {
    const enemies = livingActors()
      .filter((a) => a.id !== id)
      .map((a) => a.feet().toArray() as [number, number, number])
    const s = farthestSpawn(spawns, enemies).pos
    pos.current.set(s[0], 0, s[2])
    hp.current = MAX_HP
    deadFor.current = -1
    brain.current = initialBrain()
    gun.current = initGun(RIFLE)
    path.current = []
    target.current = null
    lastSeen.current = null
    body.current?.layers.set(SHOOTABLE_LAYER)
    head.current?.layers.set(SHOOTABLE_LAYER)
    if (group.current) group.current.rotation.x = 0
  }

  /** Where the bot is actually pointing (yaw, pitch): it lags behind the target and sways like a hand. */
  const aim = useRef<[number, number]>([0, 0])
  const aimHead = useRef(false)
  const burst = useRef(initialBurst())
  const lastShots = useRef(0)
  const swayPhase = useRef(Math.random() * 10)

  const aimAt = (eye: THREE.Vector3, t: Target): [number, number] => {
    const p = t.actor.feet()
    p.y += aimHead.current ? 1.72 : 1.1
    const d = p.sub(eye)
    return [Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))]
  }

  const fire = (eye: THREE.Vector3, t: Target, now: number) => {
    const sway = difficulty.sway
    const yawA = aim.current[0] + Math.sin(now * 1.7 + swayPhase.current) * sway
    const pitchA = aim.current[1] + Math.cos(now * 1.3 + swayPhase.current) * sway * 0.6
    const base = new THREE.Vector3(-Math.sin(yawA) * Math.cos(pitchA), Math.sin(pitchA), -Math.cos(yawA) * Math.cos(pitchA))
    const err = aimErrorRad(brain.current.seenFor, difficulty, t.dist) + burst.current.shots * difficulty.sprayDrift
    const dir = applySpread(base, err, Math.random)
    // world blocks the bullet at `wall`; only hitboxes closer than that can be hit
    const wall = rayWorld(eye, dir, 300) ?? 300
    const targets = scene.getObjectByName('targets')
    const hit = targets ? castShot(eye, dir, [targets], wall, id) : null
    muzzle.current = 0.05
    // visible shot: a tracer from the bot's gun hand toward where the bullet went
    const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current))
    const gun = eye.clone().addScaledVector(right, 0.22).add(new THREE.Vector3(0, -0.3, 0)).addScaledVector(dir, 0.5)
    spawnWorldTracer(gun, eye.clone().addScaledVector(dir, Math.min(wall, TRACER_MAX)))
    emitShot(eye.toArray() as [number, number, number], id, performance.now() / 1000)
    // gunshot sound is played positionally by audio/SpatialAudio from the shot log
    if (!hit?.targetId) return
    // confirm against wall meshes before any damage lands
    if (!meshClear(eye, eye.clone().addScaledVector(dir, hit.distance))) return
    damageTarget(hit.targetId, botBulletDamage(damageFor(RIFLE, hit.distance, false), hit.isHead, difficulty), hit.isHead, id)
  }

  const turnTowards = (desiredYaw: number, dt: number) => {
    let d = desiredYaw - yaw.current
    d = Math.atan2(Math.sin(d), Math.cos(d))
    yaw.current += THREE.MathUtils.clamp(d, -TURN_RATE * dt, TURN_RATE * dt)
  }

  const walk = (speed: number, dt: number): boolean => {
    // spend the whole step this frame, carrying on past reached waypoints (no stop-start every corner)
    let budget = speed * dt
    let dir: [number, number] | null = null
    while (budget > 1e-4) {
      const wp = path.current[pathIdx.current]
      if (!wp) break
      const dx = wp[0] - pos.current.x
      const dz = wp[1] - pos.current.z
      const d = Math.hypot(dx, dz)
      if (d < 0.05) {
        pathIdx.current += 1
        continue
      }
      const step = Math.min(d, budget)
      let nx = pos.current.x + (dx / d) * step
      let nz = pos.current.z + (dz / d) * step
      if (!isOpen(grid, nx, nz)) {
        // slide along the wall on one axis before giving up on the path
        if (isOpen(grid, nx, pos.current.z)) nz = pos.current.z
        else if (isOpen(grid, pos.current.x, nz)) nx = pos.current.x
        else {
          path.current = []
          break
        }
      }
      pos.current.set(nx, 0, nz)
      dir = [dx, dz]
      budget -= step
    }
    // always face where we run: nobody sprints backwards (fights use the engage branch, not walk())
    if (dir) turnTowards(Math.atan2(-dir[0], -dir[1]), dt)
    return pathIdx.current < path.current.length
  }

  useFrame((state, rawDt) => {
    const g = group.current
    if (!g || !isMatchLive()) return
    const dt = Math.min(rawDt, 1 / 20)
    const now = state.clock.elapsedTime
    const nowSec = performance.now() / 1000

    hitFlash.current = Math.max(0, hitFlash.current - dt)
    look.current.flash = hitFlash.current
    look.current.muzzle = muzzle.current
    muzzle.current = Math.max(0, muzzle.current - dt)

    if (deadFor.current >= 0) {
      deadFor.current += dt
      look.current.anim = 'death'
      if (deadFor.current >= RESPAWN_SEC) respawn()
      g.position.copy(pos.current)
      return
    }

    const eye = pos.current.clone().setY(pos.current.y + EYE_H)
    senseTimer.current -= dt
    if (senseTimer.current <= 0) {
      senseTimer.current = 1 / SENSE_HZ
      sense(eye)
    }
    const t = target.current?.actor.alive() ? target.current : null
    const heard = recentShotNear(pos.current.toArray() as [number, number, number], id, nowSec, HEAR_RANGE)

    brain.current = decide(
      brain.current,
      {
        targetVisible: !!t,
        targetDist: t?.dist ?? Infinity,
        hp: hp.current,
        underFire: nowSec < underFireUntil.current,
        heardShotAt: heard,
      },
      difficulty,
      dt,
    )
    const mode = brain.current.mode
    const slow = tagSpeedMult(nowSec, taggedUntil.current)

    // movement
    if (mode === 'engage' && t) {
      const tf = t.actor.feet()
      turnTowards(Math.atan2(-(tf.x - pos.current.x), -(tf.z - pos.current.z)), dt)
      if (now > strafe.current.until) strafe.current = { dir: Math.random() < 0.5 ? -1 : 1, until: now + 0.6 + Math.random() * 0.9 }
      // keep moving in a fight: shuffle sideways while firing, full side-steps between bursts,
      // and close the distance when the target is far away
      const firing = burst.current.pauseLeft <= 0
      const sideSpeed = ENGAGE_SPEED * slow * (firing ? FIRING_MOVE : 1)
      const step = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current)).multiplyScalar(strafe.current.dir * sideSpeed * dt)
      if (!firing && t.dist > ADVANCE_DIST) {
        const toward = new THREE.Vector3(tf.x - pos.current.x, 0, tf.z - pos.current.z).normalize()
        step.addScaledVector(toward, ENGAGE_SPEED * slow * dt)
      }
      const nx = pos.current.x + step.x
      const nz = pos.current.z + step.z
      if (isOpen(grid, nx, nz)) pos.current.set(nx, 0, nz)
      else strafe.current.dir *= -1
      path.current = []
    } else if (mode === 'cover' || mode === 'flee') {
      if (!path.current.length) {
        const threat = lastSeen.current ?? pos.current
        if (mode === 'flee') {
          const enemies = [threat.toArray() as [number, number, number]]
          const s = farthestSpawn(spawns, enemies).pos
          goTo([s[0], s[2]])
        } else {
          for (let i = 0; i < 8 && !path.current.length; i += 1) {
            const a = Math.random() * Math.PI * 2
            const cand: Point2 = [pos.current.x + Math.cos(a) * 10, pos.current.z + Math.sin(a) * 10]
            if (!isOpen(grid, cand[0], cand[1])) continue
            if (canSee(new THREE.Vector3(cand[0], EYE_H, cand[1]), threat.clone().setY(EYE_H))) continue
            goTo(cand)
          }
        }
      }
      walk(RUN_SPEED * slow, dt)
    } else {
      if (mode === 'investigate' && heard && (!investigated.current || Math.hypot(heard[0] - investigated.current[0], heard[1] - investigated.current[1]) > 5)) {
        investigated.current = heard
        goTo(heard)
      } else if (!path.current.length && lastSeen.current) {
        goTo([lastSeen.current.x, lastSeen.current.z])
        lastSeen.current = null
      }
      if (!walk(RUN_SPEED * slow, dt)) {
        investigated.current = null
        if (brain.current.mode === 'investigate') brain.current = { ...brain.current, mode: 'roam' }
        goTo(randomOpenPoint(grid, Math.random))
      }
    }

    // stuck detection
    if (path.current.length) {
      if (pos.current.distanceTo(stuck.current.from) > 0.5) stuck.current = { since: now, from: pos.current.clone() }
      else if (now - stuck.current.since > STUCK_SEC) {
        goTo(randomOpenPoint(grid, Math.random))
        stuck.current = { since: now, from: pos.current.clone() }
      }
    }

    // shooting: aim swings toward the target at a human turn rate, then short bursts with pauses
    if (t) {
      if (brain.current.seenFor <= dt * 1.5) {
        aim.current = [yaw.current + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.15]
        aimHead.current = Math.random() < difficulty.headChance
      }
      aim.current = stepAim(aim.current, aimAt(eye, t), difficulty.trackRate, dt)
    }
    const b = burstStep(burst.current, difficulty, dt, brain.current.wantsFire && !!t, lastShots.current)
    if (b.state.shots === 0 && burst.current.shots > 0) aimHead.current = Math.random() < difficulty.headChance
    burst.current = b.state
    const { state: gs, shots } = tickGun(gun.current, RIFLE, Math.min(rawDt, 0.25), b.mayFire, false)
    gun.current = gs
    lastShots.current = shots
    if (t) for (let i = 0; i < shots; i += 1) fire(eye, t, now)

    // the odd grenade at a target in mid range (normal / pro bots only)
    nadeCd.current -= dt
    if (difficulty.throwsNades && t && mode === 'engage' && nadeCd.current <= 0 && t.dist > NADE_RANGE[0] && t.dist < NADE_RANGE[1] && Math.random() < NADE_RATE * dt) {
      nadeCd.current = NADE_CD[0] + Math.random() * (NADE_CD[1] - NADE_CD[0])
      const kind = GRENADE_KINDS[Math.floor(Math.random() * GRENADE_KINDS.length)]
      const from: [number, number, number] = [eye.x, eye.y + 0.2, eye.z]
      throwGrenade(kind, from, lobVelocity(from, t.actor.feet().toArray() as [number, number, number]), id)
    }

    const raw = pos.current.distanceTo(lastPos.current) / Math.max(dt, 1e-3)
    lastPos.current.copy(pos.current)
    // smoothed ground speed: one odd frame must not flip the animation
    speedEma.current += (raw - speedEma.current) * Math.min(1, dt * 6)
    const moved = speedEma.current
    const engaging = mode === 'engage' && !!t
    look.current.speed = moved
    // while side-stepping in a fight the body turns toward the step so the walk cycle matches the motion
    look.current.turn = engaging && moved > 0.5 ? -strafe.current.dir * (Math.PI / 2) : 0
    // in a fight: gun up in the shooting pose while a burst is on, side-step walk only between bursts
    const bursting = burst.current.pauseLeft <= 0 && brain.current.wantsFire
    look.current.anim = engaging ? (bursting || moved < 0.5 ? 'shoot' : 'walk') : moved > 3.2 ? 'run' : moved > 0.5 ? 'walk' : 'idle'
    g.position.copy(pos.current)
    g.rotation.set(0, yaw.current, 0)
  })

  return (
    <group ref={group} position={start}>
      {/* hitboxes: invisible but raycastable (colorWrite off keeps them out of the image) */}
      <mesh ref={body} position={[0, 0.95, 0]} userData={{ targetId: id, part: 'body' }}>
        <boxGeometry args={[0.55, 1.3, 0.35]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <mesh ref={head} position={[0, 1.75, 0]} userData={{ targetId: id, part: 'head' }}>
        <boxGeometry args={[0.28, 0.3, 0.28]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <BotModel look={look} color={color} />
    </group>
  )
}
