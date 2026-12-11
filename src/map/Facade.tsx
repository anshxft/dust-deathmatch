import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { chunkedIfHeavy } from './chunks'
import type { FacadePiece } from './detail'
import { LOW_QUALITY } from './materials'
import { SNOW } from './theme'

/** Apartment facade kit made by scripts/blender/facade.py from Poly Haven's CC0 pack. */
export const FACADE_MODEL = '/models/kit/facade.glb'
const noRay = () => {}

const light = new WeakMap<THREE.Material, THREE.Material>()
/** Weaker GPUs draw the kit with Lambert shading: it halves what these meshes cost, and they look nearly the same. */
export function facadeMaterial(material: THREE.Material): THREE.Material {
  if (!LOW_QUALITY) return material
  let cheap = light.get(material)
  if (!cheap) {
    const { name, map, color } = material as THREE.MeshStandardMaterial
    cheap = new THREE.MeshLambertMaterial({ name, map, color })
    light.set(material, cheap)
  }
  return cheap
}

/** The snow map's building trim: one instanced draw per mesh (and per map chunk when heavy). */
export function FacadeSet({ pieces }: { pieces: FacadePiece[] }) {
  const { scene } = useGLTF(FACADE_MODEL)
  const parts = useMemo(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const meshes: THREE.InstancedMesh[] = []
    for (const node of new Set(pieces.map((p) => p.node))) {
      const list = pieces.filter((p) => p.node === node)
      scene.getObjectByName(node)?.traverse((o) => {
        const { geometry, material, isMesh } = o as THREE.Mesh
        if (!isMesh) return
        const tris = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3
        for (const group of chunkedIfHeavy(list, (p) => [p.pos[0], p.pos[2]], tris)) {
          const im = new THREE.InstancedMesh(geometry, facadeMaterial(material as THREE.Material), group.length)
          group.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(...p.pos), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.sx, p.sy, p.sz))))
          im.castShadow = node === 'F_Crown'
          im.receiveShadow = true
          im.raycast = noRay // decoration: never stops a bullet or a bot's sight
          im.computeBoundingSphere()
          meshes.push(im)
        }
      })
    }
    return meshes
  }, [scene, pieces])
  return (
    <>
      {parts.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  )
}

if (SNOW) useGLTF.preload(FACADE_MODEL)
