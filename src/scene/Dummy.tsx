import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { registerTarget } from '../weapons/targets'
import { DEAD_LAYER, SHOOTABLE_LAYER } from '../weapons/hitscan'

type Props = { id: string; position: [number, number, number] }

const MAX_HP = 100
const RESPAWN_SEC = 3
const baseColor = new THREE.Color('#6d7f8f')
const hitColor = new THREE.Color('#d94a3a')

export function Dummy({ id, position }: Props) {
  const group = useRef<THREE.Group>(null)
  const body = useRef<THREE.Mesh>(null)
  const head = useRef<THREE.Mesh>(null)
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const hp = useRef(MAX_HP)
  const deadFor = useRef(-1)
  const flash = useRef(0)

  useEffect(
    () =>
      registerTarget(id, (damage) => {
        if (deadFor.current >= 0) return 'ignored'
        hp.current -= damage
        flash.current = 0.12
        if (hp.current > 0) return 'hit'
        deadFor.current = 0
        body.current?.layers.set(DEAD_LAYER)
        head.current?.layers.set(DEAD_LAYER)
        return 'kill'
      }),
    [id],
  )

  useFrame((_, dt) => {
    const g = group.current
    if (!g || !mat.current) return
    flash.current = Math.max(0, flash.current - dt)
    mat.current.color.copy(flash.current > 0 ? hitColor : baseColor)

    if (deadFor.current >= 0) {
      deadFor.current += dt
      g.rotation.x = Math.max(-Math.PI / 2, g.rotation.x - dt * 6)
      if (deadFor.current >= RESPAWN_SEC) {
        deadFor.current = -1
        hp.current = MAX_HP
        g.rotation.x = 0
        body.current?.layers.set(SHOOTABLE_LAYER)
        head.current?.layers.set(SHOOTABLE_LAYER)
      }
    }
  })

  return (
    <group ref={group} position={position}>
      <mesh ref={body} position={[0, 0.95, 0]} userData={{ targetId: id, part: 'body' }} castShadow>
        <boxGeometry args={[0.55, 1.3, 0.35]} />
        <meshStandardMaterial ref={mat} color={baseColor} />
      </mesh>
      <mesh ref={head} position={[0, 1.8, 0]} userData={{ targetId: id, part: 'head' }} castShadow>
        <boxGeometry args={[0.28, 0.3, 0.28]} />
        <meshStandardMaterial color="#c9a27a" />
      </mesh>
    </group>
  )
}
