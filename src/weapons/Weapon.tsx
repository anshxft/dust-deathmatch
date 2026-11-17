import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { PlayerHandle } from '../player/Player'
import { sfx } from '../audio/sfx'
import { setHud } from '../ui/hudStore'
import { emitShot } from '../bots/actors'
import { isMatchOver } from '../game/matchStore'
import { damageMult, registerRefill } from '../game/effects'
import { damageFor, gunDt, initGun, recoilAt, spreadFor, tickGun, type GunState } from './gun'
import { applySpread, castShot, FX_LAYER, RENDER_LAYERS, VIEWMODEL_LAYER } from './hitscan'
import { DRAW_SEC, LOADOUT, nextSlot } from './loadout'
import { damageTarget } from './targets'

type Props = { player: RefObject<PlayerHandle | null> }

const DECALS = 64
const PUFFS = 24
const MUZZLE_SEC = 0.05

type Puff = { mesh: THREE.Mesh; life: number }

export function Weapon({ player }: Props) {
  const { camera, scene } = useThree()
  const guns = useRef<GunState[]>(LOADOUT.map((g) => initGun(g.spec)))
  const slot = useRef(0)
  const drawLeft = useRef(0)
  const models = useRef<Array<THREE.Group | null>>([])
  const kick = useRef(0)
  const aimBlend = useRef(0)
  const muzzle = useRef(0)
  const viewmodel = useRef<THREE.Group>(null)
  const flash = useRef<THREE.Mesh>(null)
  const nextDecal = useRef(0)

  const decalGeo = useMemo(() => new THREE.PlaneGeometry(0.08, 0.08), [])
  const decalMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#2a2118', polygonOffset: true, polygonOffsetFactor: -4 }), [])
  const decals = useMemo(
    () =>
      Array.from({ length: DECALS }, () => {
        const m = new THREE.Mesh(decalGeo, decalMat)
        m.visible = false
        m.layers.set(FX_LAYER)
        return m
      }),
    [decalGeo, decalMat],
  )
  const puffs = useMemo<Puff[]>(
    () =>
      Array.from({ length: PUFFS }, () => {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 8, 6),
          new THREE.MeshBasicMaterial({ color: '#cbb08a', transparent: true, opacity: 0, depthWrite: false }),
        )
        m.layers.set(FX_LAYER)
        return { mesh: m, life: 0 }
      }),
    [],
  )
  const nextPuff = useRef(0)

  useEffect(() => {
    RENDER_LAYERS.forEach((l) => camera.layers.enable(l))
    const fx = new THREE.Group()
    decals.forEach((d) => fx.add(d))
    puffs.forEach((p) => fx.add(p.mesh))
    scene.add(fx)
    viewmodel.current?.traverse((o) => o.layers.set(VIEWMODEL_LAYER))
    const offRefill = registerRefill(() => {
      guns.current = LOADOUT.map((g) => initGun(g.spec))
    })
    return () => {
      offRefill()
      scene.remove(fx)
    }
  }, [camera, scene, decals, puffs])

  const spawnImpact = (point: THREE.Vector3, normal: THREE.Vector3 | null, onTarget: boolean) => {
    if (!onTarget && normal) {
      const d = decals[nextDecal.current]
      nextDecal.current = (nextDecal.current + 1) % DECALS
      d.position.copy(point).addScaledVector(normal, 0.01)
      d.lookAt(point.clone().add(normal))
      d.visible = true
    }
    const p = puffs[nextPuff.current]
    nextPuff.current = (nextPuff.current + 1) % PUFFS
    p.mesh.position.copy(point)
    p.mesh.scale.setScalar(0.4)
    p.life = 0.45
  }

  useFrame((_, rawDt) => {
    const pl = player.current
    if (!pl) return
    const dt = Math.min(rawDt, 1 / 30)
    const inp = pl.input()

    // weapon switching: number keys or mouse wheel
    const wanted = inp.slot ?? nextSlot(slot.current, LOADOUT.length, pl.takeWheel())
    if (wanted !== slot.current) {
      const prev = guns.current[slot.current]
      guns.current[slot.current] = { ...prev, reloadLeft: 0, triggerHeld: true } // switching cancels reload
      slot.current = wanted
      drawLeft.current = DRAW_SEC
      sfx.play('switch')
    }
    drawLeft.current = Math.max(0, drawLeft.current - dt)
    const entry = LOADOUT[slot.current]
    const spec = entry.spec

    const before = guns.current[slot.current]
    const sprinting = pl.isSprinting()
    const dead = pl.isDead()
    const canShoot = !sprinting && !dead && !isMatchOver() && drawLeft.current === 0
    const { state, shots } = tickGun(before, spec, gunDt(rawDt), inp.fire && canShoot, inp.reload)
    guns.current[slot.current] = state
    if (state.reloadLeft > 0 && before.reloadLeft === 0) sfx.play('reload')

    const speed = pl.getSpeed()
    const aiming = pl.isAiming()
    aimBlend.current += ((aiming ? 1 : 0) - aimBlend.current) * Math.min(1, dt * 14)
    const spread = spreadFor(spec, speed, pl.isOnGround(), pl.isCrouching(), pl.isWalking()) * (aiming ? spec.aimSpreadMult : 1)
    const scoped = entry.id === 'sniper' && aimBlend.current > 0.7

    for (let s = 0; s < shots; s += 1) {
      const [ky, kp] = recoilAt(spec, before.shotIndex + s)
      pl.addLookKick(ky, kp)
      const eye = pl.getEye()
      const dir = applySpread(eye.direction, spread, Math.random)
      const world = [scene.getObjectByName('world'), scene.getObjectByName('targets')].filter(
        (o): o is THREE.Object3D => !!o,
      )
      const hit = castShot(eye.position, dir, world, 300, 'player')
      emitShot(eye.position.toArray() as [number, number, number], 'player', performance.now() / 1000)
      kick.current = 1
      sfx.play('shot')
      muzzle.current = MUZZLE_SEC
      if (!hit) continue
      spawnImpact(hit.point, hit.normal, hit.targetId !== null)
      if (hit.targetId) {
        const res = damageTarget(hit.targetId, Math.round(damageFor(spec, hit.distance, hit.isHead) * damageMult()), hit.isHead, 'player')
        if (res !== 'ignored') {
          sfx.play(res === 'kill' ? 'kill' : hit.isHead ? 'headshot' : 'hit')
          setHud({ hit: { kind: res === 'kill' ? 'kill' : hit.isHead ? 'head' : 'body', at: performance.now() } })
        }
      }
    }

    setHud({
      ammo: state.ammo,
      mag: spec.magSize,
      reloading: state.reloadLeft > 0,
      spread: Math.round(spread * 200) / 200,
      aiming,
      scoped,
      aimFov: spec.aimFov,
      gunName: entry.name,
      slot: slot.current,
    })

    // effects
    for (const p of puffs) {
      if (p.life <= 0) continue
      p.life -= dt
      p.mesh.scale.multiplyScalar(1 + dt * 4)
      ;(p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / 0.45) * 0.7
    }
    muzzle.current = Math.max(0, muzzle.current - dt)
    if (flash.current) flash.current.visible = muzzle.current > 0
    kick.current = Math.max(0, kick.current - dt * 14)

    const vm = viewmodel.current
    if (vm) {
      vm.position.copy(camera.position)
      vm.quaternion.copy(camera.quaternion)
      const reloadDip = state.reloadLeft > 0 ? 0.12 : sprinting ? 0.08 : drawLeft.current * 0.5
      models.current.forEach((m, i) => {
        if (m) m.visible = i === slot.current && !scoped && !dead
      })
      const a = aimBlend.current
      vm.translateX(0.22 * (1 - a))
      vm.translateY(THREE.MathUtils.lerp(-0.2, -0.105, a) - reloadDip)
      vm.translateZ(-0.45 + kick.current * 0.04)
    }
  })

  return (
    <group ref={viewmodel}>
      {/* rifle */}
      <group ref={(g) => { models.current[0] = g }}>
        <mesh>
          <boxGeometry args={[0.07, 0.09, 0.6]} />
          <meshStandardMaterial color="#2d2f33" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.09, 0.08]}>
          <boxGeometry args={[0.05, 0.14, 0.06]} />
          <meshStandardMaterial color="#3a2a1c" />
        </mesh>
      </group>
      {/* pistol */}
      <group ref={(g) => { models.current[1] = g }} visible={false} position={[0, 0.02, 0.12]}>
        <mesh>
          <boxGeometry args={[0.05, 0.07, 0.22]} />
          <meshStandardMaterial color="#3b3d42" metalness={0.5} roughness={0.45} />
        </mesh>
        <mesh position={[0, -0.08, 0.06]} rotation-x={0.25}>
          <boxGeometry args={[0.045, 0.12, 0.05]} />
          <meshStandardMaterial color="#4a3020" />
        </mesh>
      </group>
      {/* sniper */}
      <group ref={(g) => { models.current[2] = g }} visible={false}>
        <mesh>
          <boxGeometry args={[0.06, 0.08, 0.85]} />
          <meshStandardMaterial color="#3d4a33" metalness={0.3} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.075, 0.02]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.025, 0.025, 0.3, 12]} />
          <meshStandardMaterial color="#1c1c1e" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.08, 0.18]}>
          <boxGeometry args={[0.05, 0.12, 0.2]} />
          <meshStandardMaterial color="#5a3d26" />
        </mesh>
      </group>
      <mesh ref={flash} position={[0, 0.01, -0.34]} visible={false}>
        <sphereGeometry args={[0.05, 8, 6]} />
        <meshBasicMaterial color="#ffd27a" />
      </mesh>
    </group>
  )
}
