import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import * as THREE from 'three'
import { useSurfaceMaterial } from './materials'

/** The mesa and its mine (scripts/blender/mesa.py): sandstone rock you can shoot, climb by the trail and walk inside. */
const MESA_MODEL = '/models/kit/mesa.glb'

export function Mesa() {
  const { scene } = useGLTF(MESA_MODEL)
  const rock = useSurfaceMaterial('rock', '#e3b48a')
  const { look, hit } = useMemo(() => {
    const geo = (name: string) => (scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry
    const col = geo('mesa_col')
    geo('mesa')?.computeBoundsTree() // bullets and bot sight lines raycast the rock (see hitscan.ts)
    return {
      look: geo('mesa'),
      hit: col?.index ? { pos: col.attributes.position.array as Float32Array, idx: new Uint32Array(col.index.array) } : null,
    }
  }, [scene])
  if (!look) return null
  return (
    <>
      <mesh geometry={look} material={rock} castShadow receiveShadow name="mesa" />
      {hit && (
        <RigidBody type="fixed" colliders={false}>
          <TrimeshCollider args={[hit.pos, hit.idx]} />
        </RigidBody>
      )}
    </>
  )
}

useGLTF.preload(MESA_MODEL)
