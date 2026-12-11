import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
// @ts-expect-error three ships this simplifier without type declarations
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
import { BUDGET, renderBudget } from '../scene/renderBudget'

/**
 * Draw distance: the town's map chunks (instanced trim, props, boxes, ground clutter) farther from the camera than
 * the quality's budget are not drawn at all; the haze is thick there, so nothing visibly pops. Collisions and
 * bullets are untouched (physics is separate, raycasts ignore visibility). Always drawn: the ground and
 * anything huge. Starts after the static shadow map is made, so the whole town still casts its shadows.
 *
 * Level of detail: heavy decor chunks farther than LOD_M swap to a simplified copy of their mesh. Only meshes that
 * ignore raycasts are swapped, so nothing a bullet or a bot's line of sight can hit ever changes shape.
 */
const START_FRAME = 20 // frames after the town mounts: the shadow map is baked in the first 10 (Atmosphere's StaticShadows)
const EVERY = 4 // frames between checks: walking 100 m takes seconds, so this is plenty
const ALWAYS = new Set(['ground'])
const HUGE_M = 80 // bounding radius above which a mesh is drawn regardless (sky-wide or town-wide things)

const LOD_M = 22
const LOD_MIN_TRIS = 400
const LOD_KEEP = 0.3 // share of the triangles the far copy aims for
const LOD_ERROR = 0.06 // how far the surface may move, as a share of the mesh's size

type Item = { obj: THREE.Mesh; centre: THREE.Vector3; radius: number; near: THREE.BufferGeometry; far: THREE.BufferGeometry | null; reach: number }

/** Below high quality, decoration is dropped once it is this many times its own size away (a 1 m thing at 70 m is a few pixels). */
const REACH_PER_M = 70
const MIN_REACH = 35

/** How far off a chunk of decoration is still worth drawing, going by the biggest piece in it. */
function reachOf(im: THREE.InstancedMesh): number {
  if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere()
  const m = new THREE.Matrix4()
  let scale = 0
  for (let i = 0; i < im.count; i += 1) {
    im.getMatrixAt(i, m)
    scale = Math.max(scale, m.getMaxScaleOnAxis())
  }
  return Math.max(MIN_REACH, (im.geometry.boundingSphere?.radius ?? Infinity) * scale * REACH_PER_M)
}

const farCopies = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>()

/** The same vertices with far fewer triangles, or null when the mesh is already light. */
function farCopy(geo: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const cached = farCopies.get(geo)
  if (cached !== undefined) return cached
  let far: THREE.BufferGeometry | null = null
  const index = geo.index
  if (ready && index && index.count / 3 >= LOD_MIN_TRIS) {
    const pos = geo.attributes.position
    const xyz = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i += 1) xyz.set([pos.getX(i), pos.getY(i), pos.getZ(i)], i * 3)
    const target = Math.floor((index.count * LOD_KEEP) / 3) * 3
    const [kept] = MeshoptSimplifier.simplify(new Uint32Array(index.array), xyz, 3, target, LOD_ERROR) as [Uint32Array, number]
    if (kept.length < index.count * 0.8) {
      far = new THREE.BufferGeometry()
      for (const [name, attr] of Object.entries(geo.attributes)) far.setAttribute(name, attr)
      far.setIndex(new THREE.BufferAttribute(kept, 1))
      far.boundingSphere = geo.boundingSphere
    }
  }
  farCopies.set(geo, far)
  return far
}

function collect(scene: THREE.Scene): Item[] {
  const world = scene.getObjectByName('world')
  if (!world) return []
  world.updateMatrixWorld(true)
  const out: Item[] = []
  world.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || !m.visible || !m.frustumCulled || ALWAYS.has(m.name)) return
    let sphere: THREE.Sphere | null
    if ((m as THREE.InstancedMesh).isInstancedMesh) {
      const im = m as THREE.InstancedMesh
      if (!im.boundingSphere) im.computeBoundingSphere()
      sphere = im.boundingSphere
    } else {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
      sphere = m.geometry.boundingSphere
    }
    if (!sphere) return
    const s = sphere.clone().applyMatrix4(m.matrixWorld)
    if (s.radius > HUGE_M) return
    const decorOnly = (m as THREE.InstancedMesh).isInstancedMesh && m.raycast !== THREE.InstancedMesh.prototype.raycast
    const reach = decorOnly ? reachOf(m as THREE.InstancedMesh) : Infinity
    out.push({ obj: m, centre: s.center, radius: s.radius, near: m.geometry, far: decorOnly ? farCopy(m.geometry) : null, reach })
  })
  return out
}

let ready = false
void MeshoptSimplifier.ready.then(() => (ready = true))

export function DrawDistance() {
  const scene = useThree((s) => s.scene)
  const st = useRef<{ frame: number; items: Item[] | null }>({ frame: 0, items: null })
  useFrame(({ camera }) => {
    const s = st.current
    if (!s.frame && !scene.getObjectByName('world')) return
    s.frame += 1
    if (s.frame < START_FRAME || s.frame % EVERY) return
    if (!s.items) {
      if (MeshoptSimplifier.supported && !ready) return
      s.items = collect(scene)
    }
    const max = renderBudget.drawDistance
    const p = camera.position
    for (const it of s.items) {
      const d = it.centre.distanceTo(p) - it.radius
      const reach = max < BUDGET.high.drawDistance ? it.reach : max // high quality draws everything
      it.obj.visible = d < Math.min(max, reach, it.obj.userData.maxDist ?? max) // small clutter sets a shorter range
      if (it.far) it.obj.geometry = d > LOD_M ? it.far : it.near
    }
  })
  return null
}
