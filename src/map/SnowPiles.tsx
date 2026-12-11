import { useMemo } from 'react'
import * as THREE from 'three'
import { chunked } from './chunks'
import { isBale } from './barn'
import { isSandbagWall } from './Sandbags'
import { BARREL, isCrate } from './TownDetail'
import { TOWN_SOLIDS } from './town'
import { FOOTPRINTS, rng } from './snowGround'

/** Snow lying on things: low drifts banked against the buildings and caps on crates, barrels, bales and sandbags. Decoration only. */

type Pile = { x: number; y: number; z: number; sx: number; sy: number; sz: number }

function piles(): Pile[] {
  const r = rng(611)
  const out: Pile[] = []
  for (const f of FOOTPRINTS) {
    for (const [along, out_, alongX] of [[f.hw, -f.hd, true], [f.hw, f.hd, true], [f.hd, -f.hw, false], [f.hd, f.hw, false]] as const) {
      for (let a = -along + r(); a < along; a += 1.2 + r() * 2.2) {
        const off = out_ + Math.sign(out_) * 0.15
        const len = 0.7 + r() * 1.1
        const deep = 0.35 + r() * 0.3
        out.push({ x: f.x + (alongX ? a : off), y: 0, z: f.z + (alongX ? off : a), sx: alongX ? len : deep, sy: 0.1 + r() * 0.12, sz: alongX ? deep : len })
      }
    }
  }
  for (const s of TOWN_SOLIDS) {
    if (!(isCrate(s) || isBale(s) || isSandbagWall(s) || s.color === BARREL)) continue
    out.push({ x: s.pos[0], y: s.pos[1] + s.size[1] / 2, z: s.pos[2], sx: s.size[0] * 0.52, sy: 0.07, sz: s.size[2] * 0.52 })
  }
  return out
}

export function SnowPiles() {
  const meshes = useMemo(() => {
    const geo = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2) // upper half only
    const mat = new THREE.MeshStandardMaterial({ color: '#eef4fc', roughness: 0.9 })
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    return chunked(piles(), (p) => [p.x, p.z]).map((group) => {
      const im = new THREE.InstancedMesh(geo, mat, group.length)
      group.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.sx, p.sy, p.sz))))
      im.receiveShadow = true
      im.raycast = () => {}
      im.userData.maxDist = 80
      im.computeBoundingSphere()
      return im
    })
  }, [])
  return (
    <>
      {meshes.map((im, i) => (
        <primitive key={i} object={im} />
      ))}
    </>
  )
}
