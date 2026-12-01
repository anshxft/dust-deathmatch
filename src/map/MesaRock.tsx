import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import * as THREE from 'three'
import { useRockMaterial } from './rockMaterial'

/**
 * The mesa and its mine (scripts/blender/mesa.py): a sandstone butte you can shoot, climb by its talus and trail,
 * and walk inside. Drawn from the detailed rock and boulder meshes (baked strata colour, `_occl`); collides with
 * the lighter `mesa_col`, which has the boulders in it.
 */
const MESA_MODEL = '/models/kit/mesa.glb'

export function Mesa() {
  const { scene } = useGLTF(MESA_MODEL)
  const rock = useRockMaterial()
  const { looks, hit } = useMemo(() => {
    const geo = (name: string) => (scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry
    const col = geo('mesa_col')
    const looks = ['mesa', 'mesa_boulders'].map(geo).filter((g): g is THREE.BufferGeometry => !!g)
    // bullets and bot sight lines raycast the rock (see hitscan.ts)
    for (const g of looks) g.computeBoundsTree()
    return {
      looks,
      hit: col?.index ? { pos: col.attributes.position.array as Float32Array, idx: new Uint32Array(col.index.array) } : null,
    }
  }, [scene])
  // a mesh exported without its baked colour would read black through vertexColors
  const material = useMemo(() => {
    if (looks.every((g) => g.attributes.color)) return rock
    const plain = rock.clone()
    plain.vertexColors = false
    plain.color.setScalar(0.85)
    plain.onBeforeCompile = rock.onBeforeCompile
    return plain
  }, [rock, looks])
  if (!looks.length) return null
  return (
    <>
      {looks.map((g, i) => (
        <mesh key={i} geometry={g} material={material} castShadow receiveShadow name="mesa" />
      ))}
      {hit && (
        <RigidBody type="fixed" colliders={false}>
          <TrimeshCollider args={[hit.pos, hit.idx]} />
        </RigidBody>
      )}
    </>
  )
}

useGLTF.preload(MESA_MODEL)
