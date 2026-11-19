import { useMemo } from 'react'
import * as THREE from 'three'
import { townDetail, type Grime, type Roof, type Sign } from './detail'
import { TOWN_SOLIDS } from './town'
import { WAGON_SIZE } from './districts'
import { ColorBatch } from './TownMap'
import { useSurfaceMaterial } from './materials'

export const BARREL = '#6b4a2e'
/** Wagon bodies are 2 × 1.6 × 4 boxes (either orientation); wheels sit on their long sides. */
const WAGONS = TOWN_SOLIDS.filter((s) => s.size[1] === WAGON_SIZE[1] && s.size[0] * s.size[2] === WAGON_SIZE[0] * WAGON_SIZE[2]).map(
  (s) => ({ x: s.pos[0], z: s.pos[2], alongX: s.size[0] > s.size[2] }),
)
const noRay = () => {}

function roofGeometry(r: Roof): THREE.BufferGeometry {
  // triangle in the x/y plane, extruded along z
  const shape = new THREE.Shape([new THREE.Vector2(-r.w / 2, 0), new THREE.Vector2(r.w / 2, 0), new THREE.Vector2(0, r.rise)])
  const g = new THREE.ExtrudeGeometry(shape, { depth: r.d, bevelEnabled: false })
  g.translate(0, 0, -r.d / 2)
  return g
}

function signTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#3b2616'
    ctx.fillRect(0, 0, 512, 128)
    ctx.strokeStyle = '#c99a52'
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, 492, 108)
    ctx.fillStyle = '#ecd29a'
    ctx.font = 'bold 64px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 256, 68, 470)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Two grime stamps side by side in one canvas: [0] dirt rising from the ground, [1] rain streaks. */
function grimeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')
  if (ctx) {
    const base = ctx.createLinearGradient(0, 256, 0, 0)
    base.addColorStop(0, 'rgba(45,30,18,0.75)')
    base.addColorStop(0.45, 'rgba(60,42,25,0.3)')
    base.addColorStop(1, 'rgba(60,42,25,0)')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 260; i += 1) {
      ctx.fillStyle = `rgba(40,28,16,${Math.random() * 0.12})`
      const r = 3 + Math.random() * 14
      ctx.beginPath()
      ctx.arc(Math.random() * 256, 140 + Math.random() * 116, r, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 18; i += 1) {
      const x = 256 + 20 + Math.random() * 216
      const g = ctx.createLinearGradient(0, 0, 0, 256)
      g.addColorStop(0, 'rgba(35,25,15,0.45)')
      g.addColorStop(1, 'rgba(35,25,15,0)')
      ctx.fillStyle = g
      ctx.fillRect(x, 0, 2 + Math.random() * 6, 80 + Math.random() * 176)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function GrimeLayer({ items, kind, map }: { items: Grime[]; kind: 0 | 1; map: THREE.Texture }) {
  const list = useMemo(() => items.filter((g) => g.kind === kind), [items, kind])
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * 0.5 + kind * 0.5)
    return g
  }, [kind])
  const ref = (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const mat = new THREE.Matrix4()
    list.forEach((g, i) => {
      mat.compose(new THREE.Vector3(...g.pos), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.yaw), new THREE.Vector3(g.w, g.h, 1))
      m.setMatrixAt(i, mat)
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }
  return (
    <instancedMesh ref={ref} args={[geo, undefined, list.length]} raycast={noRay} receiveShadow>
      <meshStandardMaterial map={map} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} roughness={1} />
    </instancedMesh>
  )
}

function SignBoard({ sign }: { sign: Sign }) {
  const map = useMemo(() => signTexture(sign.text), [sign.text])
  return (
    <group position={sign.pos} rotation-y={sign.yaw}>
      <mesh raycast={noRay} castShadow>
        <boxGeometry args={[3.2, 0.8, 0.08]} />
        <meshStandardMaterial attach="material-0" color="#3b2616" />
        <meshStandardMaterial attach="material-1" color="#3b2616" />
        <meshStandardMaterial attach="material-2" color="#3b2616" />
        <meshStandardMaterial attach="material-3" color="#3b2616" />
        <meshStandardMaterial attach="material-4" map={map} roughness={0.8} />
        <meshStandardMaterial attach="material-5" map={map} roughness={0.8} />
      </mesh>
    </group>
  )
}

export function TownDetail() {
  const { boxes, roofs, signs, grime } = useMemo(townDetail, [])
  const grimeMap = useMemo(grimeTexture, [])
  const iron = useSurfaceMaterial('iron', '#b59a82', 0.7)
  const planks = useSurfaceMaterial('planks', '#c9ab8a')
  const roofGeos = useMemo(() => roofs.map(roofGeometry), [roofs])
  const barrels = useMemo(() => TOWN_SOLIDS.filter((s) => s.color === BARREL), [])

  return (
    <group name="decor">
      {[...new Set(boxes.map((b) => b.color))].map((c) => (
        <ColorBatch key={c} color={c} solids={boxes.filter((b) => b.color === c)} decor />
      ))}
      {roofs.map((r, i) => (
        <mesh key={i} geometry={roofGeos[i]} material={iron} position={r.pos} rotation-y={Math.PI / 2 * (r.alongX ? 1 : 0)} castShadow receiveShadow raycast={noRay} />
      ))}
      <GrimeLayer items={grime} kind={0} map={grimeMap} />
      <GrimeLayer items={grime} kind={1} map={grimeMap} />
      {signs.map((s) => (
        <SignBoard key={s.text} sign={s} />
      ))}
      {barrels.map((b, i) => (
        <mesh key={i} position={b.pos} material={planks} castShadow receiveShadow raycast={noRay}>
          <cylinderGeometry args={[b.size[0] / 2, b.size[0] / 2 * 0.9, b.size[1], 14]} />
        </mesh>
      ))}
      {WAGONS.flatMap(({ x, z, alongX }) =>
        [-1.05, 1.05].flatMap((side) =>
          [-1.3, 1.3].map((along) => (
            <mesh key={`${x}${z}${side}${along}`} position={alongX ? [x + along, 0.5, z + side] : [x + side, 0.5, z + along]} rotation-y={alongX ? 0 : Math.PI / 2} castShadow raycast={noRay}>
              <torusGeometry args={[0.45, 0.06, 6, 16]} />
              <meshStandardMaterial color="#3a2a1c" roughness={0.9} />
            </mesh>
          )),
        ),
      )}
    </group>
  )
}
