import { useLayoutEffect, useMemo, useRef } from 'react'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import type { Solid } from './building'
import { TOWN_BOUNDS, TOWN_SOLIDS } from './town'

const unitBox = new THREE.BoxGeometry(1, 1, 1)

/** All solids of one colour drawn as a single instanced mesh (one draw call per colour). */
function ColorBatch({ color, solids }: { color: string; solids: Solid[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const mat = new THREE.Matrix4()
    solids.forEach((s, i) => {
      mat.compose(new THREE.Vector3(...s.pos), new THREE.Quaternion(), new THREE.Vector3(...s.size))
      m.setMatrixAt(i, mat)
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingBox()
    m.computeBoundingSphere()
  }, [solids])
  return (
    <instancedMesh ref={mesh} args={[unitBox, undefined, solids.length]} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.9} />
    </instancedMesh>
  )
}

export function TownMap() {
  const batches = useMemo(() => {
    const byColor = new Map<string, Solid[]>()
    TOWN_SOLIDS.forEach((s) => byColor.set(s.color, [...(byColor.get(s.color) ?? []), s]))
    return [...byColor.entries()]
  }, [])
  const spanX = TOWN_BOUNDS.maxX - TOWN_BOUNDS.minX + 10
  const spanZ = TOWN_BOUNDS.maxZ - TOWN_BOUNDS.minZ + 10

  return (
    <group name="world">
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[spanX / 2, 0.5, spanZ / 2]} position={[0, -0.5, 0]} />
        {TOWN_SOLIDS.map((s, i) => (
          <CuboidCollider key={i} args={[s.size[0] / 2, s.size[1] / 2, s.size[2] / 2]} position={s.pos} />
        ))}
      </RigidBody>
      <mesh rotation-x={-Math.PI / 2} receiveShadow name="ground">
        <planeGeometry args={[spanX, spanZ]} />
        <meshStandardMaterial color="#cdb48e" roughness={1} />
      </mesh>
      {/* street strip, slightly darker */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[14, TOWN_BOUNDS.maxZ - TOWN_BOUNDS.minZ]} />
        <meshStandardMaterial color="#b89a72" roughness={1} />
      </mesh>
      {batches.map(([color, solids]) => (
        <ColorBatch key={color} color={color} solids={solids} />
      ))}
    </group>
  )
}
