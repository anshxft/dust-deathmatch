import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { PlayerHandle } from '../player/Player'
import { sfx } from '../audio/sfx'
import { getHud, setHud } from '../ui/hudStore'
import { heal, setHelmet, startBoost, hasHelmet } from './effects'
import { PICKUP_INFO, PICKUP_REACH, PICKUP_RESPAWN_SEC, PICKUP_SPOTS, pickupEffect, type PickupKind } from './pickupRules'
import { FX_LAYER } from '../weapons/hitscan'
import { stowItem } from './backpack'
import { hasStarted } from './matchStore'

const noRay = () => {}

export function PickupModel({ kind }: { kind: PickupKind }) {
  switch (kind) {
    case 'medkit':
      return (
        <group>
          <mesh castShadow raycast={noRay}>
            <boxGeometry args={[0.45, 0.22, 0.32]} />
            <meshStandardMaterial color="#efeae0" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.115, 0]} raycast={noRay}>
            <boxGeometry args={[0.24, 0.01, 0.07]} />
            <meshStandardMaterial color="#c4221c" />
          </mesh>
          <mesh position={[0, 0.115, 0]} raycast={noRay}>
            <boxGeometry args={[0.07, 0.01, 0.24]} />
            <meshStandardMaterial color="#c4221c" />
          </mesh>
        </group>
      )
    case 'bandage':
      return (
        <group>
          {[-0.07, 0.07].map((x) => (
            <mesh key={x} position={[x, 0, 0]} rotation-z={Math.PI / 2} castShadow raycast={noRay}>
              <cylinderGeometry args={[0.07, 0.07, 0.12, 14]} />
              <meshStandardMaterial color="#e2d4b4" roughness={0.9} />
            </mesh>
          ))}
        </group>
      )
    case 'inhaler':
      return (
        <group>
          <mesh castShadow raycast={noRay}>
            <cylinderGeometry args={[0.05, 0.05, 0.2, 12]} />
            <meshStandardMaterial color="#3d86cf" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.12, 0]} raycast={noRay}>
            <cylinderGeometry args={[0.035, 0.05, 0.05, 12]} />
            <meshStandardMaterial color="#f2f2f2" />
          </mesh>
        </group>
      )
    case 'armor':
      return (
        <group>
          <mesh castShadow raycast={noRay}>
            <boxGeometry args={[0.5, 0.6, 0.16]} />
            <meshStandardMaterial color="#4f6a3a" roughness={0.85} />
          </mesh>
          {[-0.12, 0.12].map((x) => (
            <mesh key={x} position={[x, 0.33, 0]} raycast={noRay}>
              <boxGeometry args={[0.1, 0.08, 0.14]} />
              <meshStandardMaterial color="#3e5530" roughness={0.85} />
            </mesh>
          ))}
        </group>
      )
    case 'helmet':
      return (
        <mesh castShadow raycast={noRay}>
          <sphereGeometry args={[0.2, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#5d6450" roughness={0.6} metalness={0.2} side={THREE.DoubleSide} />
        </mesh>
      )
  }
}

const PICKUP_DRAW_DIST = 40

/** Medkits, bandages, inhalers, armor and helmets lying around town; walk over one to take it if it helps. */
export function Pickups({ player }: { player: RefObject<PlayerHandle | null> }) {
  const items = useRef<Array<THREE.Group | null>>([])
  const backAt = useRef<number[]>(PICKUP_SPOTS.map(() => 0))
  useFrame((state) => {
    if (!hasStarted()) return // mounted behind the lobby so its models are ready; nothing is picked up there
    const t = state.clock.elapsedTime
    const pl = player.current
    const feet = pl && !pl.isDead() ? pl.getFeet() : null
    PICKUP_SPOTS.forEach((spot, i) => {
      const g = items.current[i]
      if (!g) return
      const up = t >= backAt.current[i]
      // far pickups are a few pixels but several draw calls each
      g.visible = up && state.camera.position.distanceTo(g.position) < PICKUP_DRAW_DIST
      if (!up) return
      const model = g.children[1]
      model.position.y = 0.35 + Math.sin(t * 2 + i) * 0.06
      model.rotation.y = t * 0.8 + i
      if (!feet || Math.hypot(feet.x - spot.pos[0], feet.z - spot.pos[2]) > PICKUP_REACH) return
      // medkits, bandages and inhalers go in the backpack; armor and helmets apply at once
      if (spot.kind === 'medkit' || spot.kind === 'bandage' || spot.kind === 'inhaler') {
        if (!stowItem(spot.kind)) return
        backAt.current[i] = t + PICKUP_RESPAWN_SEC
        sfx.play('switch')
        setHud({ pickup: { label: `${PICKUP_INFO[spot.kind].label.split(' ')[0]} → backpack`, at: performance.now() } })
        return
      }
      const fx = pickupEffect(spot.kind, getHud().hp, hasHelmet())
      if (!fx) return
      if (fx.heal > 0) heal(fx.heal, fx.cap)
      if (fx.helmet) setHelmet(true)
      if (fx.boost) startBoost(fx.boost)
      backAt.current[i] = t + PICKUP_RESPAWN_SEC
      sfx.play('switch')
      setHud({ pickup: { label: PICKUP_INFO[spot.kind].label, at: performance.now() }, ...(fx.helmet ? { helmet: true } : {}) })
    })
  })
  return (
    <group>
      {PICKUP_SPOTS.map((spot, i) => (
        <group key={i} ref={(g) => { items.current[i] = g }} position={spot.pos}>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} raycast={noRay} onUpdate={(o) => o.layers.set(FX_LAYER)}>
            <ringGeometry args={[0.35, 0.5, 24]} />
            <meshBasicMaterial color={PICKUP_INFO[spot.kind].color} transparent opacity={0.55} depthWrite={false} />
          </mesh>
          <group>
            <PickupModel kind={spot.kind} />
          </group>
        </group>
      ))}
    </group>
  )
}
