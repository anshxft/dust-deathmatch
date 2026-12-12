import { useEffect, useRef } from 'react'
import { DEPOT, DEPOT_SPOTS } from '../map/compound'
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
import { impact } from '../weapons/particles'
import { TAG_SEC, tagSpeedMult } from '../weapons/wallbang'
import { lobVelocity, smokeBlocks } from '../weapons/grenade'
import { smokes, throwGrenade } from '../weapons/grenadeStore'
import { GRENADE_KINDS } from '../weapons/loadout'
import { isMatchLive } from '../game/matchStore'
import { getBombs } from '../game/bombStore'
import { BOMB_SPOTS } from '../game/bombSpots'
import { emitShot, farthestSpawn, livingActors, recentShotNear, registerActor, type Actor } from './actors'
import { aimErrorRad, decide, initialBrain, stepAim, type BrainState, type Difficulty, botBulletDamage } from './brain'
import { approach, legPose, makePersonality, movingSpread, nextBurst, nextStrafe, plantsForBurst, type Strafe } from './combat'
import { BotModel, type BotLook } from './BotModel'
import type { MaskKind } from './soldierMasks'
import { findPath, isOpen, randomOpenPoint, smoothPath, type NavGrid, type Point2 } from './navGrid'
import { meshPath } from './navMesh'

type Props = {
  id: string
  grid: NavGrid
  difficulty: Difficulty
  spawns: Array<{ pos: Vec3 }>
  start: Vec3
  color: string
  mask?: MaskKind | null
}

const RESPAWN_SEC = 5
/** Every third bot holds the Depot: it patrols mostly in there and ignores gunfire far from it. */
const holdsDepot = (id: string) => Number(id.split('-')[1]) % 3 === 0
const HOLD_RADIUS = 25
const EYE_H = 1.6
const CROUCH_EYE_H = 1.15
const RUN_SPEED = 4.6
const WALK_SPEED = 1.8
const ENGAGE_SPEED = 2.2
/** how fast a bot's feet change speed in a fight (m/s per second): quick but never instant */
const FOOT_ACCEL = 9
const TRACER_MAX = 120
const REPATH_SEC = 0.5
/** beyond this many metres an engaged bot pushes toward its target (sooner for aggressive bots) */
const ADVANCE_DIST = 18
/** sounds closer than this are approached at a careful walk, gun up, instead of a run */
const CAREFUL_M = 25
/** cover is looked for on these rings around the bot, nearest first */
const COVER_RINGS = [3, 5, 7, 10]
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

/**
 * Soft contact shadow under each bot. The sun's shadow map is baked once for the static town, so moving
 * characters would otherwise float; a dark blur at the feet grounds them for one cheap draw.
 */
const FOOT_SHADOW = (() => {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (!g) return null
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(0,0,0,0.55)')
  grad.addColorStop(0.6, 'rgba(0,0,0,0.22)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
})()
const FOOT_SHADOW_GEO = new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2)
const noRaycast = () => {}

export function Bot({ id, grid, difficulty, spawns, start, color, mask }: Props) {
  const scene = useThree((s) => s.scene)
  const { world, rapier } = useRapier()
  const group = useRef<THREE.Group>(null)
  const body = useRef<THREE.Mesh>(null)
  const head = useRef<THREE.Mesh>(null)
  const footShadow = useRef<THREE.Mesh>(null)
  const look = useRef<BotLook>({ anim: 'idle', flash: 0, muzzle: 0, speed: 0, turn: 0, twist: 0, reverse: false, upperAim: false, aimPitch: 0, crouch: false, reloading: false, hitAt: 0, hitHead: false })
  /** crouched for a planted long-range burst: eye and hitboxes drop with the pose */
  const crouched = useRef(false)
  const eyeH = () => (crouched.current ? CROUCH_EYE_H : EYE_H)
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
  const strafe = useRef<Strafe>({ dir: 1, until: 0 })
  /** this bot's play style for its whole life */
  const persona = useRef(makePersonality(Math.random))
  /** side and forward foot speed in a fight, eased so moves start and stop like a person's */
  const vel = useRef({ side: 0, fwd: 0 })
  /** same clock the model's mixer counts with, so hit times line up with its flinch */
  const animClock = useRef(0)
  /** animation state with hysteresis, so a bot easing through walking pace doesn't flicker between clips */
  const animMoving = useRef(false)
  const alertUntil = useRef(0)
  const stuck = useRef({ since: 0, from: new THREE.Vector3() })
  const investigated = useRef<Point2 | null>(null)

  useEffect(() => {
    const offTarget = registerTarget(id, (damage, isHead) => {
      if (deadFor.current >= 0) return 'ignored'
      hp.current -= damage
      // flinch: the model plays a chest or head hit on the upper body
      look.current.hitAt = animClock.current
      look.current.hitHead = !!isHead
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
      eye: () => pos.current.clone().setY(pos.current.y + eyeH()),
      hp: () => Math.max(0, hp.current),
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
    const from: Point2 = [pos.current.x, pos.current.z]
    // navmesh route first (true shortest path); the grid A* covers spots the mesh doesn't (shop interiors, load time)
    const m = meshPath(from, goal)
    const p = m ? null : findPath(grid, from, goal)
    path.current = m ?? (p ? smoothPath(grid, p) : [])
    pathIdx.current = 0
  }

  /** Where to wander next. Some patrols head into the Depot, so there is always someone to fight in there. */
  const patrolGoal = (): Point2 => {
    // Bomb Squad: most bandits drift to the live bomb to guard it
    const live = getBombs().live
    if (live && Math.random() < 0.6) {
      const [x, , z] = BOMB_SPOTS[live.spot]
      const near: Point2 = [x + (Math.random() - 0.5) * 10, z + (Math.random() - 0.5) * 10]
      if (isOpen(grid, near[0], near[1])) return near
    }
    return Math.random() < (holdsDepot(id) ? 0.9 : 0.3) ? DEPOT_SPOTS[Math.floor(Math.random() * DEPOT_SPOTS.length)] : randomOpenPoint(grid, Math.random)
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
  /** current burst: shots still to fire, shots fired so far, and the pause that follows it */
  const burst = useRef({ left: 0, fired: 0, pause: 0, pauseAfter: 0 })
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
    const err = aimErrorRad(brain.current.seenFor, difficulty, t.dist) + burst.current.fired * difficulty.sprayDrift + movingSpread(speedEma.current)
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
    if (wall < 300 && !hit?.targetId) impact('dust', eye.clone().addScaledVector(dir, wall - 0.05).toArray() as [number, number, number], dir.clone().negate().toArray() as [number, number, number])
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

    animClock.current += dt
    hitFlash.current = Math.max(0, hitFlash.current - dt)
    look.current.flash = hitFlash.current
    look.current.muzzle = muzzle.current
    muzzle.current = Math.max(0, muzzle.current - dt)

    if (footShadow.current) footShadow.current.visible = deadFor.current < 0
    if (deadFor.current >= 0) {
      deadFor.current += dt
      look.current.anim = 'death'
      if (deadFor.current >= RESPAWN_SEC) respawn()
      g.position.copy(pos.current)
      return
    }

    const eye = pos.current.clone().setY(pos.current.y + eyeH())
    senseTimer.current -= dt
    if (senseTimer.current <= 0) {
      senseTimer.current = 1 / SENSE_HZ
      sense(eye)
    }
    const t = target.current?.actor.alive() ? target.current : null
    const shot = recentShotNear(pos.current.toArray() as [number, number, number], id, nowSec, HEAR_RANGE)
    const heard = shot && holdsDepot(id) && Math.hypot(shot[0] - DEPOT.x, shot[1] - DEPOT.z) > HOLD_RADIUS ? null : shot

    brain.current = decide(
      brain.current,
      {
        targetVisible: !!t,
        targetDist: t?.dist ?? Infinity,
        hp: hp.current,
        underFire: nowSec < underFireUntil.current,
        heardShotAt: heard,
        reloading: gun.current.reloadLeft > 0,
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
      const p = persona.current
      if (now > strafe.current.until) strafe.current = nextStrafe(now, t.dist, p, strafe.current.dir, Math.random)
      // keep moving like a player: A-D jiggles up close, longer side-steps further out, planting the feet for a
      // careful burst at range (moving shots spread, see movingSpread), pushing in when far, backing off when
      // a cautious bot gets crowded. Speeds ease in and out instead of snapping.
      const bursting = brain.current.wantsFire && burst.current.pause <= 0 && burst.current.left > 0
      const plant = bursting && plantsForBurst(t.dist, p)
      // patient bots drop to a crouch for a planted long burst, and stand to move again
      crouched.current = plant && t.dist > 14 && p.patience > 0.25
      const sideTarget = plant ? 0 : strafe.current.dir * ENGAGE_SPEED * slow
      let fwdTarget = 0
      if (!plant && t.dist > ADVANCE_DIST * (1.25 - p.aggression * 0.6)) fwdTarget = ENGAGE_SPEED * slow * (0.5 + p.aggression * 0.5)
      else if (t.dist < 5 && p.aggression < 0.5) fwdTarget = -ENGAGE_SPEED * 0.6 * slow
      vel.current.side = approach(vel.current.side, sideTarget, FOOT_ACCEL, dt)
      vel.current.fwd = approach(vel.current.fwd, fwdTarget, FOOT_ACCEL, dt)
      const right = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current))
      const ahead = new THREE.Vector3(-Math.sin(yaw.current), 0, -Math.cos(yaw.current))
      const step = right.multiplyScalar(vel.current.side * dt).addScaledVector(ahead, vel.current.fwd * dt)
      const nx = pos.current.x + step.x
      const nz = pos.current.z + step.z
      if (isOpen(grid, nx, nz)) pos.current.set(nx, 0, nz)
      else {
        // bumped into something: slide on one axis if possible, and turn the strafe around
        if (isOpen(grid, nx, pos.current.z)) pos.current.setX(nx)
        else if (isOpen(grid, pos.current.x, nz)) pos.current.setZ(nz)
        strafe.current = { dir: strafe.current.dir === 0 ? 1 : (-strafe.current.dir as -1 | 1), until: now + 0.5 }
        vel.current.side = 0
      }
      path.current = []
    } else if (mode === 'cover' || mode === 'flee') {
      vel.current = { side: 0, fwd: 0 }
      crouched.current = false
      if (!path.current.length) {
        const threat = lastSeen.current ?? pos.current
        if (mode === 'flee') {
          const enemies = [threat.toArray() as [number, number, number]]
          const s = farthestSpawn(spawns, enemies).pos
          goTo([s[0], s[2]])
        } else {
          // nearest spot the threat cannot see: rings outward, a few headings each
          const spin = Math.random() * Math.PI * 2
          search: for (const r of COVER_RINGS) {
            for (let i = 0; i < 8; i += 1) {
              const a = spin + (i / 8) * Math.PI * 2
              const cand: Point2 = [pos.current.x + Math.cos(a) * r, pos.current.z + Math.sin(a) * r]
              if (!isOpen(grid, cand[0], cand[1])) continue
              if (canSee(new THREE.Vector3(cand[0], EYE_H, cand[1]), threat.clone().setY(EYE_H))) continue
              goTo(cand)
              if (path.current.length) break search
            }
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
      vel.current = { side: 0, fwd: 0 }
      crouched.current = false
      // a nearby shot is approached carefully at a walk; a far one or plain roaming at a run
      const careful = mode === 'investigate' && !!investigated.current && Math.hypot(investigated.current[0] - pos.current.x, investigated.current[1] - pos.current.z) < CAREFUL_M
      if (!walk((careful ? WALK_SPEED : RUN_SPEED) * slow, dt)) {
        investigated.current = null
        if (brain.current.mode === 'investigate') brain.current = { ...brain.current, mode: 'roam' }
        goTo(patrolGoal())
      }
    }

    // stuck detection
    if (path.current.length) {
      if (pos.current.distanceTo(stuck.current.from) > 0.5) stuck.current = { since: now, from: pos.current.clone() }
      else if (now - stuck.current.since > STUCK_SEC) {
        goTo(patrolGoal())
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
    // bursts: sized to the range, a breath after each, a fresh pick of head or body each time
    const bs = burst.current
    bs.pause = Math.max(0, bs.pause - dt)
    if (lastShots.current > 0) {
      bs.left -= lastShots.current
      bs.fired += lastShots.current
      if (bs.left <= 0) {
        bs.left = 0
        bs.fired = 0
        bs.pause = bs.pauseAfter
        aimHead.current = Math.random() < difficulty.headChance
      }
    }
    const wantFire = brain.current.wantsFire && !!t
    if (wantFire && bs.left <= 0 && bs.pause <= 0 && t) {
      const plan = nextBurst(t.dist, difficulty, Math.random)
      bs.left = plan.shots
      bs.pauseAfter = plan.pause
    }
    if (!wantFire && bs.pause <= 0) {
      bs.left = 0
      bs.fired = 0
    }
    const mayFire = wantFire && bs.pause <= 0 && bs.left > 0
    // top the magazine up while nobody is in sight, like a player does after a fight
    const tacticalReload = !t && gun.current.reloadLeft <= 0 && gun.current.ammo < RIFLE.magSize * 0.5
    const { state: gs, shots } = tickGun(gun.current, RIFLE, Math.min(rawDt, 0.25), mayFire, tacticalReload)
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
    const prevX = lastPos.current.x
    const prevZ = lastPos.current.z
    lastPos.current.copy(pos.current)
    // smoothed ground speed: one odd frame must not flip the animation
    speedEma.current += (raw - speedEma.current) * Math.min(1, dt * 6)
    const moved = speedEma.current
    const engaging = mode === 'engage' && !!t
    look.current.speed = moved
    // legs point where the bot travels; the torso and gun stay on the target (or on the shot it is checking),
    // and a retreat plays the walk backwards instead of moonwalking
    const moveYaw = Math.atan2(-(pos.current.x - prevX), -(pos.current.z - prevZ))
    const legs = animMoving.current ? legPose(yaw.current, moveYaw) : { legTurn: 0, reverse: false }
    look.current.turn = legs.legTurn
    look.current.reverse = legs.reverse
    const sound = mode === 'investigate' ? investigated.current : null
    let twist = -legs.legTurn
    if (!engaging && sound) {
      const toSound = Math.atan2(-(sound[0] - pos.current.x), -(sound[1] - pos.current.z))
      twist += THREE.MathUtils.clamp(Math.atan2(Math.sin(toSound - yaw.current), Math.cos(toSound - yaw.current)), -1.1, 1.1)
    }
    // start the walk cycle above 0.6 m/s, drop it below 0.25: no clip flicker around one threshold;
    // keep the gun up for a moment after a fight or a noise instead of lowering it every time sight breaks
    animMoving.current = animMoving.current ? moved > 0.25 : moved > 0.6
    if (engaging || sound) alertUntil.current = now + 1.5
    const alert = now < alertUntil.current
    look.current.twist = engaging || sound ? twist : 0
    look.current.upperAim = alert
    look.current.anim = !animMoving.current ? (alert ? 'shoot' : 'idle') : moved > 3.2 ? 'run' : 'walk'
    look.current.aimPitch = aim.current[1]
    look.current.crouch = crouched.current
    look.current.reloading = gun.current.reloadLeft > 0
    // hitboxes follow the pose: lower and shorter when crouched
    if (body.current && head.current) {
      body.current.position.y = crouched.current ? 0.72 : 0.95
      body.current.scale.y = crouched.current ? 0.72 : 1
      head.current.position.y = crouched.current ? 1.28 : 1.75
    }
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
      {FOOT_SHADOW && <mesh ref={footShadow} geometry={FOOT_SHADOW_GEO} material={FOOT_SHADOW} position={[0, 0.03, 0]} raycast={noRaycast} />}
      <BotModel look={look} color={color} mask={mask} />
    </group>
  )
}
