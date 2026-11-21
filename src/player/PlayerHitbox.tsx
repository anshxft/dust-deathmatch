import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { PlayerHandle } from './Player'

/** Invisible body/head boxes that follow the player so bots' shots can hit them. */
export function PlayerHitbox({ player }: { player: RefObject<PlayerHandle | null> }) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    const pl = player.current
    const g = group.current
    if (!pl || !g) return
    if (pl.isDead()) {
      g.position.set(0, -200, 0)
      return
    }
    g.position.copy(pl.getFeet())
    g.scale.y = pl.isProne() ? 0.3 : pl.isCrouching() ? 0.72 : 1
  })
  return (
    <group ref={group}>
      <mesh position={[0, 0.85, 0]} userData={{ targetId: 'player', part: 'body' }}>
        <boxGeometry args={[0.6, 1.3, 0.45]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <mesh position={[0, 1.65, 0]} userData={{ targetId: 'player', part: 'head' }}>
        <boxGeometry args={[0.3, 0.3, 0.3]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
    </group>
  )
}
