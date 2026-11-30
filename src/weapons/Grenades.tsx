import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import type { PlayerHandle } from '../player/Player'
import { livingActors } from '../bots/actors'
import { isMatchOver } from '../game/matchStore'
import { sfx } from '../audio/sfx'
import { setHud } from '../ui/hudStore'
import { castShot, FX_LAYER } from './hitscan'
import { explosion, fireTick, type Vec3 } from './particles'
import { damageTarget } from './targets'
import { GRENADE_KINDS, GRENADE_SLOT, type GrenadeKind } from './loadout'
import { arsenal } from './arsenal'
import {
  BOT_BLIND_SEC, FIRE_DPS, FIRE_RADIUS, FIRE_SEC, flashAmount, FLASH_MAX_SEC, FUSE_SEC, heDamage, inFire,
  SMOKE_RADIUS, SMOKE_SEC, THROW_SPEED,
} from './grenade'
import { registerThrower, smokes, throwGrenade } from './grenadeStore'

type RB = ReturnType<ReturnType<typeof useRapier>['world']['createRigidBody']>
type Live = { kind: GrenadeKind; body: RB; mesh: THREE.Mesh; fuse: number; owner: string }
type Fire = { pos: THREE.Vector3; until: number; owner: string; tick: number; mesh: THREE.Mesh }
type Blast = { mesh: THREE.Mesh; life: number }

const COLORS: Record<GrenadeKind, string> = { smoke: '#9aa0a0', flash: '#d8d8c0', he: '#4d5a3a', molotov: '#7a4a20' }
const PUFFS_PER_SMOKE = 12
const FIRE_TICK = 0.25
const BLAST_SEC = 0.35

/** Thrown grenades: Rapier-bouncing bodies, fuses, and the smoke / flash / HE / fire they leave behind. */
export function Grenades({ player }: { player: RefObject<PlayerHandle | null> }) {
  const { world, rapier } = useRapier()
  const scene = useThree((s) => s.scene)
  const live = useRef<Live[]>([])
  const fires = useRef<Fire[]>([])
  const blasts = useRef<Blast[]>([])
  const prevFire = useRef(false)
  const fx = useMemo(() => new THREE.Group(), [])
  const geo = useMemo(
    () => ({
      nade: new THREE.SphereGeometry(0.07, 10, 8),
      fire: new THREE.CircleGeometry(FIRE_RADIUS, 24).rotateX(-Math.PI / 2),
      blast: new THREE.SphereGeometry(1, 16, 12),
    }),
    [],
  )
  // soft round billboards: a solid low-poly mesh read as a flat polygon from a distance
  const puffMat = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    if (g) {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      grad.addColorStop(0, 'rgba(255,255,255,1)')
      grad.addColorStop(0.55, 'rgba(255,255,255,0.85)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 64, 64)
    }
    return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: '#c4bdb1', transparent: true, opacity: 0.9, depthWrite: false })
  }, [])

  useEffect(() => {
    scene.add(fx)
    const off = registerThrower((kind, from, vel, owner) => {
      const desc = rapier.RigidBodyDesc.dynamic().setTranslation(...from).setLinvel(...vel).setCcdEnabled(true).setLinearDamping(0.3)
      const body = world.createRigidBody(desc)
      world.createCollider(rapier.ColliderDesc.ball(0.07).setRestitution(0.35).setFriction(0.9).setDensity(3), body)
      const mesh = new THREE.Mesh(geo.nade, new THREE.MeshStandardMaterial({ color: COLORS[kind], roughness: 0.6 }))
      mesh.layers.set(FX_LAYER)
      mesh.position.set(...from)
      fx.add(mesh)
      live.current.push({ kind, body, mesh, fuse: FUSE_SEC[kind], owner })
    })
    return () => {
      off()
      live.current.forEach((g) => world.removeRigidBody(g.body))
      live.current = []
      smokes.length = 0
      scene.remove(fx)
    }
  }, [world, rapier, scene, fx, geo])

  const addFx = (o: THREE.Object3D) => {
    o.traverse((c) => c.layers.set(FX_LAYER))
    fx.add(o)
  }

  /** Clear line from the burst to a point (walls stop flashes and blasts). */
  const clear = (from: THREE.Vector3, to: THREE.Vector3) => {
    const w = scene.getObjectByName('world')
    if (!w) return true
    const dir = to.clone().sub(from)
    const dist = dir.length()
    const hit = castShot(from, dir, [w], dist)
    return !hit || hit.distance >= dist - 0.2
  }

  const blast = (pos: THREE.Vector3, color: string, size: number) => {
    const mesh = new THREE.Mesh(geo.blast, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
    mesh.position.copy(pos)
    mesh.scale.setScalar(size * 0.3)
    addFx(mesh)
    blasts.current.push({ mesh, life: BLAST_SEC })
  }

  const smoke = (g: Live, pos: THREE.Vector3, now: number) => {
    const cloud = new THREE.Group()
    for (let i = 0; i < PUFFS_PER_SMOKE; i += 1) {
      const p = new THREE.Sprite(puffMat)
      const a = (i / PUFFS_PER_SMOKE) * Math.PI * 2
      const r = i % 3 === 0 ? 0 : SMOKE_RADIUS * 0.45
      p.position.set(Math.cos(a) * r, 0.8 + (i % 4) * 0.7, Math.sin(a) * r)
      p.scale.setScalar(SMOKE_RADIUS * 1.5)
      cloud.add(p)
    }
    cloud.position.copy(g.mesh.position)
    addFx(cloud)
    smokes.push({ pos: [pos.x, pos.y + 1, pos.z], r: SMOKE_RADIUS, until: now + SMOKE_SEC, group: cloud })
    sfx.playAt('pop', pos.toArray() as [number, number, number])
  }

  const flash = (pos: THREE.Vector3) => {
    const at = pos.toArray() as [number, number, number]
    blast(pos, '#ffffff', 6)
    sfx.playAt('boom', at, 0.6)
    const pl = player.current
    if (pl && !pl.isDead()) {
      const eye = pl.getEye()
      const amt = clear(pos, eye.position) ? flashAmount(eye.position.toArray(), eye.direction.toArray(), at) : 0
      const ms = amt * FLASH_MAX_SEC * 1000
      if (amt > 0.05) setHud({ flashUntil: performance.now() + ms, flashMs: ms })
    }
    for (const a of livingActors()) {
      const face = a.facing?.()
      if (!a.blind || !face) continue
      const eye = a.eye()
      if (clear(pos, eye) && flashAmount(eye.toArray(), [face[0], 0, face[1]], at) > 0.25) a.blind(BOT_BLIND_SEC)
    }
  }

  const detonate = (g: Live, now: number) => {
    const pos = g.mesh.position.clone().add(new THREE.Vector3(0, 0.15, 0))
    if (g.kind === 'smoke') return smoke(g, pos, now)
    if (g.kind === 'flash') return flash(pos)
    if (g.kind === 'he') {
      explosion(g.mesh.position.toArray() as Vec3)
      sfx.playAt('boom', pos.toArray() as [number, number, number])
      for (const a of livingActors()) {
        const body = a.feet().add(new THREE.Vector3(0, 1, 0))
        const dmg = heDamage(body.distanceTo(pos))
        if (dmg > 0 && clear(pos, body)) damageTarget(a.id, dmg, false, g.owner)
      }
      return
    }
    const ground = g.mesh.position.clone().setY(g.mesh.position.y - 0.06)
    const mat = new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })
    const mesh = new THREE.Mesh(geo.fire, mat)
    mesh.position.copy(ground).setY(ground.y + 0.04)
    addFx(mesh)
    fires.current.push({ pos: ground, until: now + FIRE_SEC, owner: g.owner, tick: 0, mesh })
    sfx.playAt('boom', pos.toArray() as [number, number, number], 0.4)
  }

  const playerThrow = () => {
    const pl = player.current
    if (!pl) return
    const inp = pl.input()
    const pressed = inp.fire && !prevFire.current
    prevFire.current = inp.fire
    const n = arsenal.nade
    if (!pressed || arsenal.slot !== GRENADE_SLOT || arsenal.counts[n] <= 0 || pl.isDead() || isMatchOver()) return
    arsenal.counts = arsenal.counts.map((c, i) => (i === n ? c - 1 : c))
    const eye = pl.getEye()
    const from = eye.position.clone().addScaledVector(eye.direction, 0.6)
    const vel = eye.direction.clone().multiplyScalar(THROW_SPEED).add(new THREE.Vector3(0, 2, 0))
    throwGrenade(GRENADE_KINDS[n], from.toArray() as [number, number, number], vel.toArray() as [number, number, number], 'player')
    sfx.play('switch')
  }

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20)
    const now = performance.now() / 1000
    playerThrow()

    live.current = live.current.filter((g) => {
      const t = g.body.translation()
      g.mesh.position.set(t.x, t.y, t.z)
      g.fuse -= dt
      if (g.fuse > 0) return true
      detonate(g, now)
      world.removeRigidBody(g.body)
      fx.remove(g.mesh)
      return false
    })

    // smoke grows in, then thins out over its last 2 s
    for (let i = smokes.length - 1; i >= 0; i -= 1) {
      const s = smokes[i]
      const left = s.until - now
      s.group.scale.setScalar(Math.min(1, 0.4 + (SMOKE_SEC - left) * 1.5) * Math.min(1, Math.max(0.05, left / 2)))
      s.group.rotation.y += dt * 0.05
      if (left > 0) continue
      fx.remove(s.group)
      smokes.splice(i, 1)
    }

    fires.current = fires.current.filter((f) => {
      ;(f.mesh.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(state.clock.elapsedTime * 17 + f.pos.x) * 0.15
      f.tick -= dt
      // flames licking up from the burning circle, with smoke above
      if (Math.random() < dt * 14) fireTick(f.pos.toArray() as Vec3, FIRE_RADIUS)
      if (f.tick <= 0) {
        f.tick = FIRE_TICK
        const at = f.pos.toArray() as [number, number, number]
        for (const a of livingActors()) {
          if (inFire(a.feet().toArray() as [number, number, number], at)) damageTarget(a.id, Math.round(FIRE_DPS * FIRE_TICK), false, f.owner)
        }
      }
      if (now < f.until) return true
      fx.remove(f.mesh)
      return false
    })

    blasts.current = blasts.current.filter((b) => {
      b.life -= dt
      b.mesh.scale.multiplyScalar(1 + dt * 8)
      ;(b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.life / BLAST_SEC)
      if (b.life > 0) return true
      fx.remove(b.mesh)
      return false
    })
  })

  return null
}
