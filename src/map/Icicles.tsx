import { useMemo } from 'react'
import * as THREE from 'three'
import { chunked } from './chunks'
import { FLOOR_H } from './building'
import type { Lean } from './detail'
import { DISTRICT_BUILDINGS, TOWN_BUILDINGS } from './town'
import { rng } from './snowGround'

/** Icicles in uneven clumps along the porch roof edges and the flat roof eaves. Decoration only. */

type Drip = { x: number; y: number; z: number; len: number }

function drips(leans: Lean[]): Drip[] {
  const r = rng(808)
  const out: Drip[] = []
  const run = (x0: number, z0: number, x1: number, z1: number, y: number) => {
    const length = Math.hypot(x1 - x0, z1 - z0)
    for (let a = r(); a < length; a += 0.6 + r() * 1.6) {
      for (let k = Math.floor(r() * 5); k >= 0; k -= 1) {
        const t = Math.min(1, (a + k * 0.09) / length)
        out.push({ x: x0 + (x1 - x0) * t, y, z: z0 + (z1 - z0) * t, len: 0.08 + r() * r() * 0.38 })
      }
    }
  }
  for (const l of leans) {
    const [ox, oz] = l.side === 'e' ? [1, 0] : l.side === 'w' ? [-1, 0] : l.side === 's' ? [0, 1] : [0, -1]
    const reach = (Math.cos(l.pitch) * l.depth) / 2
    const cx = l.pos[0] + ox * reach
    const cz = l.pos[2] + oz * reach
    const half = l.len / 2
    run(cx - Math.abs(oz) * half, cz - Math.abs(ox) * half, cx + Math.abs(oz) * half, cz + Math.abs(ox) * half, l.pos[1] - (Math.sin(l.pitch) * l.depth) / 2 - 0.03)
  }
  // the flat roof slab reaches 0.4 m past each wall (detail.ts modernTop)
  for (const d of [...TOWN_BUILDINGS.map((b) => b.def), ...DISTRICT_BUILDINGS]) {
    const y = d.floors * FLOOR_H + 0.3
    const hw = d.w / 2 + 0.38
    const hd = d.d / 2 + 0.38
    run(d.x - hw, d.z - hd, d.x + hw, d.z - hd, y)
    run(d.x - hw, d.z + hd, d.x + hw, d.z + hd, y)
    run(d.x - hw, d.z - hd, d.x - hw, d.z + hd, y)
    run(d.x + hw, d.z - hd, d.x + hw, d.z + hd, y)
  }
  return out
}

export function Icicles({ leans }: { leans: Lean[] }) {
  const meshes = useMemo(() => {
    // tip down, hanging from its root; four sides are plenty for something this thin
    const geo = new THREE.ConeGeometry(0.028, 1, 4, 1, true).rotateX(Math.PI).translate(0, -0.5, 0)
    const mat = new THREE.MeshStandardMaterial({ color: '#d6ecff', roughness: 0.15, metalness: 0.1, emissive: '#27425c' })
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    return chunked(drips(leans), (d) => [d.x, d.z]).map((group) => {
      const im = new THREE.InstancedMesh(geo, mat, group.length)
      group.forEach((d, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(d.x, d.y, d.z), q, new THREE.Vector3(0.7 + d.len, d.len, 0.7 + d.len))))
      im.raycast = () => {}
      im.userData.maxDist = 45 // too thin to see further off
      im.computeBoundingSphere()
      return im
    })
  }, [leans])
  return (
    <>
      {meshes.map((im, i) => (
        <primitive key={i} object={im} />
      ))}
    </>
  )
}
