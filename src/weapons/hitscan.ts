import * as THREE from 'three'
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh'

// Enable BVH-accelerated raycasts for every mesh.
THREE.Mesh.prototype.raycast = acceleratedRaycast
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree

export type Hit = {
  point: THREE.Vector3
  normal: THREE.Vector3 | null
  distance: number
  targetId: string | null
  isHead: boolean
  /** thin wooden solids the bullet passed through */
  wallbangs: number
  /** texture surface of the world piece hit (map/materials), undefined for ground and hitboxes */
  surface?: string
}

/** Layer 0 holds shootable world + hitboxes; viewmodel and effects live on other layers. */
export const SHOOTABLE_LAYER = 0
export const VIEWMODEL_LAYER = 1
export const FX_LAYER = 2
/** Hitboxes of dead dummies: still rendered, never shot. */
export const DEAD_LAYER = 3
export const RENDER_LAYERS = [SHOOTABLE_LAYER, VIEWMODEL_LAYER, FX_LAYER, DEAD_LAYER] as const

const raycaster = new THREE.Raycaster()
raycaster.layers.set(SHOOTABLE_LAYER)

export function castShot(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  world: THREE.Object3D[],
  maxDist = 300,
  ignoreTargetId?: string,
  maxPierces = 0,
): Hit | null {
  raycaster.set(origin, dir.clone().normalize())
  raycaster.far = maxDist
  let wallbangs = 0
  const pierced = new Set<string>()
  const first = raycaster.intersectObjects(world, true).find((h) => {
    if (!(h.object as THREE.Mesh).isMesh) return false
    if (ignoreTargetId && h.object.userData.targetId === ignoreTargetId) return false
    // instanced world batches mark which instances are thin wood (see map/TownMap)
    const key = `${h.object.id}:${h.instanceId}`
    if (pierced.has(key)) return false
    const thin = (h.object.userData.penetrable as boolean[] | undefined)?.[h.instanceId ?? -1]
    if (thin && wallbangs < maxPierces) {
      wallbangs += 1
      pierced.add(key)
      return false
    }
    return true
  })
  if (!first) return null
  const data = first.object.userData as { targetId?: string; part?: string; surface?: string }
  return {
    point: first.point.clone(),
    normal: first.face ? first.face.normal.clone().transformDirection(first.object.matrixWorld) : null,
    distance: first.distance,
    targetId: data.targetId ?? null,
    isHead: data.part === 'head',
    wallbangs,
    surface: data.surface,
  }
}

/** Random direction inside a cone of half-angle `spread` (radians) around `dir`. */
export function applySpread(dir: THREE.Vector3, spread: number, rand: () => number): THREE.Vector3 {
  const d = dir.clone().normalize()
  if (spread <= 0) return d
  const angle = spread * Math.sqrt(rand())
  const around = rand() * Math.PI * 2
  const helper = Math.abs(d.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
  const u = new THREE.Vector3().crossVectors(d, helper).normalize()
  const v = new THREE.Vector3().crossVectors(d, u)
  const offset = u.multiplyScalar(Math.cos(around)).add(v.multiplyScalar(Math.sin(around))).multiplyScalar(Math.tan(angle))
  return d.add(offset).normalize()
}
