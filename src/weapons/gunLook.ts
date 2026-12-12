import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Turns the flat-colour low-poly gun pack into something that reads as real kit up close:
 * gunmetal with wear and scratches, oiled wood with grain, matte polymer, softened edges.
 */

/** Seeded so every gun gets the same wear pattern each load. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296
}

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, srgb: boolean): THREE.Texture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (!g) return null
  draw(g, rng(7))
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function blob(g: CanvasRenderingContext2D, x: number, y: number, rad: number, inner: string) {
  const grd = g.createRadialGradient(x, y, 0, x, y, rad)
  grd.addColorStop(0, inner)
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd
  g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
}

/** A coated lens seen from outside: deep blue-black middle, the coloured sheen of the coating, two glints. */
const LENS = canvasTex(256, (g) => {
  g.fillStyle = '#03070d'
  g.fillRect(0, 0, 256, 256)
  const coat = g.createRadialGradient(150, 160, 10, 128, 128, 128)
  coat.addColorStop(0, '#04101c')
  coat.addColorStop(0.55, '#0c3550')
  coat.addColorStop(0.78, '#1f7f86')
  coat.addColorStop(0.9, '#4b2d7a')
  coat.addColorStop(1, '#05070b')
  g.fillStyle = coat
  g.beginPath()
  g.arc(128, 128, 128, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(190,235,255,0.85)'
  g.lineCap = 'round'
  g.lineWidth = 14
  g.beginPath()
  g.arc(128, 128, 82, Math.PI * 1.08, Math.PI * 1.42)
  g.stroke()
  blob(g, 176, 178, 22, 'rgba(160,215,255,0.8)')
}, true)

/** Roughness for metal: mid-grey base, shiny worn scuffs and fine scratches, a little grime. */
const METAL_ROUGH = canvasTex(256, (g, r) => {
  g.fillStyle = '#8a8a8a'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2200; i += 1) {
    const v = Math.round(110 + r() * 70)
    g.fillStyle = `rgb(${v},${v},${v})`
    g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2)
  }
  for (let i = 0; i < 140; i += 1) {
    const v = Math.round(40 + r() * 50) // scratches polish the finish
    g.strokeStyle = `rgba(${v},${v},${v},${0.35 + r() * 0.4})`
    g.lineWidth = 0.6 + r() * 0.8
    const x = r() * 256
    const y = r() * 256
    const a = r() * Math.PI
    const l = 6 + r() * 30
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    g.stroke()
  }
  for (let i = 0; i < 18; i += 1) blob(g, r() * 256, r() * 256, 20 + r() * 30, 'rgba(70,70,70,0.45)')
}, false)

/** Albedo multiplier for metal: near white with darker grime and lighter worn spots. */
const METAL_ALBEDO = canvasTex(256, (g, r) => {
  g.fillStyle = '#d8d8d8'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 26; i += 1) blob(g, r() * 256, r() * 256, 14 + r() * 34, r() > 0.6 ? 'rgba(255,255,255,0.35)' : 'rgba(90,80,70,0.35)')
  for (let i = 0; i < 1600; i += 1) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.08})`
    g.fillRect(r() * 256, r() * 256, 2, 2)
  }
}, true)

/** Oiled walnut: long wavy grain with darker late-wood lines and the odd knot. */
const WOOD = canvasTex(256, (g, r) => {
  g.fillStyle = '#7a4a2a'
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 1) {
    const w = Math.sin(y * 0.09) * 0.5 + Math.sin(y * 0.023 + 1.3) * 0.5
    const v = 0.5 + 0.5 * Math.sin(y * 0.55 + w * 6)
    g.fillStyle = `rgba(40,20,8,${0.08 + v * 0.22})`
    g.fillRect(0, y, 256, 1)
  }
  for (let i = 0; i < 900; i += 1) {
    g.fillStyle = `rgba(30,15,5,${r() * 0.25})`
    g.fillRect(r() * 256, r() * 256, 6 + r() * 26, 1)
  }
  for (let i = 0; i < 3; i += 1) {
    const x = r() * 256
    const y = r() * 256
    g.strokeStyle = 'rgba(40,18,6,0.12)'
    for (let k = 10; k > 0; k -= 1) {
      g.beginPath()
      g.ellipse(x, y, k * 2.4, k * 0.9, 0, 0, Math.PI * 2)
      g.stroke()
    }
  }
}, true)

type Look = { color: string; metal: number; rough: number; kind: 'metal' | 'wood' | 'polymer' | 'glass' | 'glow' }

/** Pack material name -> real finish. */
const LOOKS: Record<string, Look> = {
  Black: { color: '#3b3d41', metal: 0.35, rough: 0.62, kind: 'polymer' },
  Black2: { color: '#2f3134', metal: 0.3, rough: 0.66, kind: 'polymer' },
  Grey: { color: '#3b3d40', metal: 0.4, rough: 0.58, kind: 'polymer' },
  DarkMetal: { color: '#666a70', metal: 0.88, rough: 0.42, kind: 'metal' },
  Metal: { color: '#9a9ea4', metal: 0.92, rough: 0.36, kind: 'metal' },
  LightMetal: { color: '#8c9096', metal: 0.95, rough: 0.3, kind: 'metal' },
  Blued: { color: '#3c4350', metal: 0.9, rough: 0.32, kind: 'metal' }, // deep blue-black gun bluing
  CaseHardened: { color: '#5e5a55', metal: 0.9, rough: 0.34, kind: 'metal' }, // mottled grey frame
  Brass: { color: '#b08a3e', metal: 1, rough: 0.3, kind: 'metal' },
  Wood: { color: '#8a4a30', metal: 0, rough: 0.5, kind: 'wood' },
  DarkWood: { color: '#6e4e36', metal: 0, rough: 0.48, kind: 'wood' },
  Green: { color: '#5b6646', metal: 0.1, rough: 0.7, kind: 'polymer' }, // OD-green chassis
  Shell: { color: '#8a1e1e', metal: 0.05, rough: 0.45, kind: 'polymer' }, // red plastic shotshell hulls
  Glass: { color: '#0d1a1c', metal: 0.2, rough: 0.05, kind: 'glass' },
  Dot: { color: '#ff2a1a', metal: 0, rough: 1, kind: 'glow' }, // red-dot reticle
}

const cache = new Map<string, THREE.MeshStandardMaterial>()
function finish(name: string): THREE.MeshStandardMaterial {
  const hit = cache.get(name)
  if (hit) return hit
  const l = LOOKS[name] ?? LOOKS.DarkMetal
  const m = new THREE.MeshStandardMaterial({ name, color: l.color, metalness: l.metal, roughness: l.rough, envMapIntensity: 0.9 })
  if (l.kind === 'metal' || l.kind === 'polymer') {
    m.map = METAL_ALBEDO
    m.roughnessMap = METAL_ROUGH
    m.roughness = l.rough * 1.3 // the map averages ~0.55; this keeps the overall finish where the table says
  } else if (l.kind === 'glass' && LENS) {
    // lit from inside a little, so the lens still reads as glass in shade and against snow
    m.color.set('#ffffff')
    m.map = LENS
    m.emissive.set('#ffffff')
    m.emissiveMap = LENS
    m.emissiveIntensity = 0.35
    m.envMapIntensity = 0.5
  } else if (l.kind === 'wood') {
    m.map = WOOD
    m.color.multiplyScalar(1.25)
  } else if (l.kind === 'glow') {
    m.emissive.set(l.color)
    m.emissiveIntensity = 3
  }
  cache.set(name, m)
  return m
}

/** Box-projected UVs (the pack ships without UVs): each face maps the two axes it faces least. */
function boxUv(geo: THREE.BufferGeometry, density: number) {
  const p = geo.attributes.position
  const n = geo.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i += 1) {
    const ax = Math.abs(n.getX(i))
    const ay = Math.abs(n.getY(i))
    const az = Math.abs(n.getZ(i))
    const [a, b] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)]
    uv[i * 2] = a * density
    uv[i * 2 + 1] = b * density
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** A gun's glass is one mesh with a disc at each end of the scope: lay the lens picture once over each disc. */
export function lensUv(geo: THREE.BufferGeometry) {
  const p = geo.attributes.position
  geo.computeBoundingBox()
  const box = geo.boundingBox as THREE.Box3
  const midX = (box.min.x + box.max.x) / 2
  const discs = [new THREE.Box3(), new THREE.Box3()]
  const point = new THREE.Vector3()
  const discOf = (i: number) => (p.getX(i) < midX ? 0 : 1)
  for (let i = 0; i < p.count; i += 1) discs[discOf(i)].expandByPoint(point.fromBufferAttribute(p, i))
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i += 1) {
    const d = discs[discOf(i)]
    uv[i * 2] = (p.getZ(i) - d.min.z) / (d.max.z - d.min.z || 1)
    uv[i * 2 + 1] = (p.getY(i) - d.min.y) / (d.max.y - d.min.y || 1)
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

const FINISHED = new WeakMap<THREE.BufferGeometry, Map<number, THREE.BufferGeometry>>()

/** Creasing normals is slow, and the same gun is built for the hands, the bots and the floor: do each once. */
function finished(source: THREE.BufferGeometry, metresPerUnit: number, glass: boolean): THREE.BufferGeometry {
  const bySize = FINISHED.get(source) ?? new Map<number, THREE.BufferGeometry>()
  FINISHED.set(source, bySize)
  let geo = bySize.get(metresPerUnit)
  if (!geo) {
    geo = toCreasedNormals(source.clone(), Math.PI / 5)
    if (glass) lensUv(geo)
    else boxUv(geo, 6 * metresPerUnit) // ~6 texture tiles per metre of gun
    bySize.set(metresPerUnit, geo)
  }
  return geo
}

/** Re-finish every mesh of a gun-pack model in place. `metresPerUnit` converts model units to viewmodel metres. */
export function dressGun(root: THREE.Object3D, metresPerUnit: number): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    // round parts (barrels, cylinders) shade smooth, hard edges stay crisp
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    mesh.geometry = finished(mesh.geometry, metresPerUnit, mats[0].name === 'Glass')
    const dressed = mats.map((m) => finish(m.name))
    mesh.material = Array.isArray(mesh.material) ? dressed : dressed[0]
  })
}
