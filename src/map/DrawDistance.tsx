import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { renderBudget } from '../scene/renderBudget'

/**
 * Draw distance: the town's map chunks (instanced trim, props, boxes, ground clutter) farther from the camera than
 * the quality's budget are not drawn at all; the haze is thick there, so nothing visibly pops. Collisions and
 * bullets are untouched (physics is separate, raycasts ignore visibility). Always drawn: the mesa, the ground, and
 * anything huge. Starts after the static shadow map is made, so the whole town still casts its shadows.
 */
const START_FRAME = 120 // the shadow map renders over the first 90 frames (Atmosphere's StaticShadows)
const EVERY = 4 // frames between checks: walking 100 m takes seconds, so this is plenty
const ALWAYS = new Set(['mesa', 'ground'])
const HUGE_M = 80 // bounding radius above which a mesh is drawn regardless (sky-wide or town-wide things)

type Item = { obj: THREE.Object3D; centre: THREE.Vector3; radius: number }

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
    out.push({ obj: m, centre: s.center, radius: s.radius })
  })
  return out
}

export function DrawDistance() {
  const scene = useThree((s) => s.scene)
  const st = useRef<{ frame: number; items: Item[] | null }>({ frame: 0, items: null })
  useFrame(({ camera }) => {
    const s = st.current
    s.frame += 1
    if (s.frame < START_FRAME || s.frame % EVERY) return
    if (!s.items) s.items = collect(scene)
    const max = renderBudget.drawDistance
    const p = camera.position
    for (const it of s.items) it.obj.visible = it.centre.distanceTo(p) - it.radius < max
  })
  return null
}
