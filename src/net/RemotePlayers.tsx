import { useEffect, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sfx } from '../audio/sfx'
import { emitShot, registerActor, shotsSince } from '../bots/actors'
import { BotModel, type BotLook } from '../bots/BotModel'
import { isMatchLive, useMatch } from '../game/matchStore'
import type { KillLog } from '../game/match'
import type { PlayerHandle } from '../player/Player'
import { spawnWorldTracer } from '../weapons/fxBus'
import { DEAD_LAYER, SHOOTABLE_LAYER } from '../weapons/hitscan'
import { damageTarget, registerTarget } from '../weapons/targets'
import { getNet, onNetEvent, peerStates, sendNet, useNet, type Peer } from './netStore'

const SEND_EVERY = 1 / 15
/** a friend who has sent nothing this long (lobby, closed tab) is not on the field */
const STALE_MS = 4000
const EYE_H = 1.6
const COLORS = ['#2f6f9e', '#7a4a9e', '#3f8a55']
const forward = new THREE.Vector3()

/** One friend: the soldier model plus the same invisible boxes a bot has, so shots land. */
function Friend({ peer, color }: { peer: Peer; color: string }) {
  const group = useRef<THREE.Group>(null)
  const body = useRef<THREE.Mesh>(null)
  const head = useRef<THREE.Mesh>(null)
  const pos = useRef(new THREE.Vector3(0, -200, 0))
  const look = useRef<BotLook>({ anim: 'idle', flash: 0, muzzle: 0, speed: 0, turn: 0, twist: 0, reverse: false, upperAim: true, aimPitch: 0, crouch: false, reloading: false, hitAt: 0, hitHead: false })
  const present = () => {
    const s = peerStates.get(peer.id)
    return s && performance.now() - s.at < STALE_MS ? s : null
  }

  useEffect(() => {
    // the friend's own game decides whether this hit lands and whether it kills
    const offTarget = registerTarget(peer.id, (dmg, isHead) => {
      const s = present()
      if (!s || s.dead) return 'ignored'
      sendNet({ t: 'hit', to: peer.id, dmg, head: isHead })
      return 'hit'
    })
    const offActor = registerActor({
      id: peer.id,
      kind: 'bot',
      alive: () => !!present() && !present()!.dead,
      feet: () => pos.current.clone(),
      eye: () => pos.current.clone().setY(pos.current.y + EYE_H),
      facing: () => {
        const yaw = peerStates.get(peer.id)?.yaw ?? 0
        return [-Math.sin(yaw), -Math.cos(yaw)]
      },
    })
    const offShot = onNetEvent((e) => {
      const s = present()
      if (e.t !== 'shot' || e.from !== peer.id || !s) return
      const eye = pos.current.clone().setY(pos.current.y + EYE_H - 0.25)
      const flat = Math.cos(s.pitch)
      const to = new THREE.Vector3(-Math.sin(s.yaw) * flat, Math.sin(s.pitch), -Math.cos(s.yaw) * flat).multiplyScalar(30).add(eye)
      spawnWorldTracer(eye, to)
      look.current.muzzle = 0.06
      // the same record bots leave: it makes the sound and the red dot on the radar
      emitShot(eye.toArray() as [number, number, number], peer.id, performance.now() / 1000)
    })
    return () => {
      offTarget()
      offActor()
      offShot()
    }
  }, [peer.id])

  useFrame((_, rawDt) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(rawDt, 0.1)
    const s = present()
    g.visible = !!s
    const layer = s && !s.dead ? SHOOTABLE_LAYER : DEAD_LAYER
    body.current?.layers.set(layer)
    head.current?.layers.set(layer)
    if (!s) return
    const target = new THREE.Vector3(...s.p)
    const before = pos.current.clone()
    // a jump this far is a respawn, not running
    if (pos.current.distanceTo(target) > 6) pos.current.copy(target)
    else pos.current.lerp(target, Math.min(1, dt * 12))
    const speed = dt > 0 ? Math.hypot(pos.current.x - before.x, pos.current.z - before.z) / dt : 0
    const low = s.crouch || s.prone
    look.current.anim = s.dead ? 'death' : speed > 3.2 ? 'run' : speed > 0.5 ? 'walk' : 'shoot'
    look.current.speed = Math.min(speed, 6)
    look.current.crouch = low
    look.current.aimPitch = s.pitch
    look.current.muzzle = Math.max(0, look.current.muzzle - dt)
    if (body.current && head.current) {
      body.current.position.y = low ? 0.72 : 0.95
      body.current.scale.y = low ? 0.72 : 1
      head.current.position.y = low ? 1.28 : 1.75
    }
    g.position.copy(pos.current)
    g.rotation.set(0, s.yaw, 0)
  })

  return (
    <group ref={group} visible={false}>
      <mesh ref={body} position={[0, 0.95, 0]} userData={{ targetId: peer.id, part: 'body' }}>
        <boxGeometry args={[0.55, 1.3, 0.35]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <mesh ref={head} position={[0, 1.75, 0]} userData={{ targetId: peer.id, part: 'head' }}>
        <boxGeometry args={[0.28, 0.3, 0.28]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <BotModel look={look} color={color} />
    </group>
  )
}

/** The friends in the room, and what this game tells them: where you are, your shots and your deaths. */
export function RemotePlayers({ player }: { player: RefObject<PlayerHandle | null> }) {
  const peers = useNet((n) => n.peers)
  const log = useMatch((m) => m.log)
  const since = useRef(0)
  const lastShot = useRef(0)
  const told = useRef(new WeakSet<KillLog>())

  useEffect(
    () =>
      onNetEvent((e) => {
        if (e.t !== 'hit') return
        if (damageTarget('player', e.dmg, e.head, e.from) !== 'ignored') sfx.play('hit')
      }),
    [],
  )

  // your own death is decided here, so this is where the others hear of it
  useEffect(() => {
    for (const k of log) {
      if (k.victim !== 'player' || told.current.has(k)) continue
      told.current.add(k)
      const { you, peers: room } = getNet()
      const by = room.some((p) => p.id === k.killer) ? k.killer : you
      sendNet({ t: 'died', by, head: !!k.headshot })
    }
  }, [log])

  useFrame((state, dt) => {
    const pl = player.current
    if (!pl || getNet().status !== 'joined' || !isMatchLive()) return
    const now = performance.now() / 1000
    const fired = shotsSince(lastShot.current).filter((s) => s.shooter === 'player')
    if (fired.length) {
      lastShot.current = fired[fired.length - 1].at
      sendNet({ t: 'shot' })
    }
    since.current += dt
    if (since.current < SEND_EVERY) return
    since.current = 0
    const feet = pl.getFeet()
    state.camera.getWorldDirection(forward)
    sendNet({
      t: 'state',
      p: [+feet.x.toFixed(2), +feet.y.toFixed(2), +feet.z.toFixed(2)],
      yaw: +Math.atan2(-forward.x, -forward.z).toFixed(3),
      pitch: +Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)).toFixed(3),
      crouch: pl.isCrouching(),
      prone: pl.isProne(),
      dead: pl.isDead(),
      at: now,
    })
  })

  return (
    <>
      {peers.map((p, i) => (
        <Friend key={p.id} peer={p} color={COLORS[i % COLORS.length]} />
      ))}
    </>
  )
}
