import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { CACTUS, TOWN_BOUNDS, TOWN_SOLIDS } from './town'
import { terrainHeight } from './terrain'
import { chunkedIfHeavy } from './chunks'
import { FACADE_MODEL, facadeMaterial } from './Facade'

/**
 * Apartment blocks (scripts/blender/facade.py) and bare oaks (scripts/blender/modern.py), standing in the ring
 * around the town and on the old cactus spots. Decoration only: no colliders, no raycasts.
 */

type Spot = { x: number; z: number; yaw: number; scale: number }
const noRay = () => {}
const rng = (seed: number) => {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** How far past the town edge the houses stand (metres to their centre), and how far apart along the edge. */
const HOUSE_OFFSET = 15
const HOUSE_GAP = 26
export const HOUSE_CLEAR_M = 9

const HOUSE_NODES = ['apt_a', 'apt_b', 'apt_c']
const TREE_MODELS = ['/models/modern/tree_bare_a.glb', '/models/modern/tree_bare_b.glb']

/** Houses on all four sides, fronts turned toward the town. */
export const HOUSE_SPOTS: Array<Spot & { model: number }> = (() => {
  const r = rng(77)
  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  const out: Array<Spot & { model: number }> = []
  const j = () => (r() - 0.5) * 6
  for (let a = minX + 8; a <= maxX - 8; a += HOUSE_GAP) {
    out.push({ x: a + j(), z: minZ - HOUSE_OFFSET - 6 + j(), yaw: 0, scale: 1.1, model: out.length % 3 }) // north, beyond the river
    out.push({ x: a + j(), z: maxZ + HOUSE_OFFSET + j(), yaw: Math.PI, scale: 1.1, model: (out.length + 1) % 3 })
  }
  for (let a = minZ + 8; a <= maxZ - 8; a += HOUSE_GAP) {
    out.push({ x: minX - HOUSE_OFFSET + j(), z: a + j(), yaw: Math.PI / 2, scale: 1.1, model: (out.length + 2) % 3 })
    out.push({ x: maxX + HOUSE_OFFSET + j(), z: a + j(), yaw: -Math.PI / 2, scale: 1.1, model: out.length % 3 })
  }
  return out
})()

/** The old cactus spots: every other one is now a bare oak (the rest stay pines, see Forest.tsx). */
export const isBareSpot = (i: number) => i % 2 === 1
const BARE_SPOTS: Spot[] = (() => {
  const r = rng(5)
  const inTown = TOWN_SOLIDS.filter((s) => s.color === CACTUS)
    .map((c, i) => ({ c, i }))
    .filter(({ i }) => isBareSpot(i))
    .map(({ c, i }): Spot => ({ x: c.pos[0], z: c.pos[2], yaw: i * 2.39, scale: 0.8 + (i % 3) * 0.12 }))
  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  const ring: Spot[] = []
  for (let n = 0; n < 50; n += 1) {
    const d = 8 + r() * 22
    const along = r()
    const side = n % 4
    const [x, z] = side === 0 ? [minX - 20 + along * 240, minZ - d - 6] : side === 1 ? [minX - 20 + along * 240, maxZ + d] : side === 2 ? [minX - d, minZ + along * 200] : [maxX + d, minZ + along * 200]
    if (HOUSE_SPOTS.some((h) => Math.hypot(h.x - x, h.z - z) < HOUSE_CLEAR_M)) continue
    ring.push({ x, z, yaw: r() * 6.28, scale: 0.8 + r() * 0.6 })
  }
  return [...inTown, ...ring]
})()

/** Every mesh of a GLB drawn as one instanced mesh, at all the given spots (one draw per material). */
function Placed({ url, node, spots, sink = 0.2 }: { url: string; node?: string; spots: Spot[]; sink?: number }) {
  const { scene } = useGLTF(url)
  const parts = useMemo(() => {
    const out: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = []
    scene.updateMatrixWorld(true)
    ;(node ? scene.getObjectByName(node) : scene)?.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) out.push({ geo: m.geometry.clone().applyMatrix4(m.matrixWorld), mat: node ? facadeMaterial(m.material as THREE.Material) : (m.material as THREE.Material) })
    })
    return out
  }, [scene, node])
  // heavy models: one draw per map chunk, so chunks behind you or far off are skipped
  const draws = useMemo(() => {
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const matrix = (s: Spot) => new THREE.Matrix4().compose(new THREE.Vector3(s.x, terrainHeight(s.x, s.z) - sink, s.z), q.setFromAxisAngle(up, s.yaw), new THREE.Vector3(s.scale, s.scale, s.scale))
    return parts.flatMap((p) => {
      const tris = (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3
      return chunkedIfHeavy(spots, (s) => [s.x, s.z], tris).map((group) => ({ ...p, matrices: group.map(matrix) }))
    })
  }, [parts, spots, sink])
  if (!spots.length) return null
  return (
    <>
      {draws.map((p, i) => (
        <instancedMesh
          key={i}
          args={[p.geo, p.mat, p.matrices.length]}
          castShadow
          receiveShadow
          ref={(im) => {
            if (!im) return
            p.matrices.forEach((mat, k) => im.setMatrixAt(k, mat))
            im.instanceMatrix.needsUpdate = true
            im.computeBoundingSphere()
            im.raycast = noRay
          }}
        />
      ))}
    </>
  )
}

export function Modern() {
  return (
    <group name="modern">
      {HOUSE_NODES.map((node, m) => (
        <Placed key={node} url={FACADE_MODEL} node={node} spots={HOUSE_SPOTS.filter((h) => h.model === m)} />
      ))}
      {TREE_MODELS.map((url, m) => (
        <Placed key={url} url={url} spots={BARE_SPOTS.filter((_, i) => i % 2 === m)} sink={0.1} />
      ))}
    </group>
  )
}

TREE_MODELS.forEach((u) => useGLTF.preload(u))
