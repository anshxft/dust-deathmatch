/** The south square's cover, stacked sandbags in place of a flat box. One instanced draw; the collider is unchanged. */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import type { Solid } from './building'
import { LOW_QUALITY } from './materials'

const COVER_SIZE = [6, 2, 1.2]
export const isSandbagWall = (s: Solid) => s.size.every((v, i) => v === COVER_SIZE[i])

const ROWS = 8
const PER_ROW = 10
const DEEP = 2

/** A filled bag: a sphere squared off, 1 m on each side before scaling. */
function bagGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 12, 8)
  const p = g.attributes.position
  const square = (v: number, k: number) => Math.sign(v) * Math.abs(v * 2) ** k * 0.5
  for (let i = 0; i < p.count; i += 1) p.setXYZ(i, square(p.getX(i), 0.45), square(p.getY(i), 0.6), square(p.getZ(i), 0.5))
  g.computeVertexNormals()
  return g
}

/** Brick-bonded rows filling the solid's volume, so what stops a bullet is what is seen. */
function bagMatrices({ pos, size }: Solid): THREE.Matrix4[] {
  const [w, h, d] = [size[0] / PER_ROW, size[1] / ROWS, size[2] / DEEP]
  const out: THREE.Matrix4[] = []
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const wob = (n: number) => ((Math.sin(n * 91.7) * 43758.5453) % 1) * 0.5
  for (let row = 0; row < ROWS; row += 1) {
    const shifted = row % 2 === 1
    for (let i = 0; i < PER_ROW + (shifted ? 1 : 0); i += 1) {
      const from = Math.max(0, i * w - (shifted ? w / 2 : 0))
      const to = Math.min(size[0], (i + 1) * w - (shifted ? w / 2 : 0))
      for (let k = 0; k < DEEP; k += 1) {
        const n = out.length
        q.setFromEuler(e.set(wob(n) * 0.1, wob(n + 1) * 0.14, wob(n + 2) * 0.08))
        const at = new THREE.Vector3(pos[0] - size[0] / 2 + (from + to) / 2, pos[1] - size[1] / 2 + (row + 0.5) * h, pos[2] - size[2] / 2 + (k + 0.5) * d)
        out.push(new THREE.Matrix4().compose(at, q, new THREE.Vector3((to - from) * 1.1, h * 1.22, d * 1.05)))
      }
    }
  }
  return out
}

export function Sandbags({ solid }: { solid: Solid }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const [grain, weave] = useTexture(['/textures/sand_01_diff.jpg', '/textures/kit_fabric_nor.jpg'])
  const geometry = useMemo(bagGeometry, [])
  const material = useMemo(() => {
    const map = grain.clone()
    map.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({ color: '#b7a57c', map, normalMap: LOW_QUALITY ? null : weave, roughness: 0.95 })
  }, [grain, weave])
  const matrices = useMemo(() => bagMatrices(solid), [solid])
  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    matrices.forEach((mat, i) => {
      m.setMatrixAt(i, mat)
      const v = 0.78 + Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 0.3
      m.setColorAt(i, new THREE.Color(v, v, v * 0.96))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingBox()
    m.computeBoundingSphere()
    m.userData.surface = 'sand'
  }, [matrices])
  return <instancedMesh ref={mesh} args={[geometry, material, matrices.length]} castShadow receiveShadow />
}
