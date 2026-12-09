import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Face coverings for the soldier, so the bots don't all share one face. Cloth is a shell lifted off the soldier's own
 * face triangles (same skin weights, so it follows the head), cut to shape by a painted texture. All lengths are
 * metres in the Head bone's bind frame: +y up, +z forward; chin -0.035, mouth 0.008, nose 0.042, eyes 0.078,
 * helmet brim 0.105.
 */

export type MaskKind = 'balaclava' | 'bandana' | 'skull' | 'shemagh' | 'gas'

/** Who wears what, by bot index (null = bare face). Seven long, so it never lines up with the nine bot colours. */
export const BOT_MASKS: readonly (MaskKind | null)[] = ['skull', null, 'bandana', 'balaclava', 'gas', null, 'shemagh']

/** The cloth stands this far off the skin. */
const GAP = 0.004
/** Painted area: arc length round the head (at radius R) by height. */
const R = 0.1
const Y0 = -0.135
const Y1 = 0.11

/** The face and neck triangles of `src`, pushed out by GAP, with cylindrical UVs round the head. */
export function maskShell(src: THREE.BufferGeometry, toHead: THREE.Matrix4, bones: readonly number[]): THREE.BufferGeometry {
  const { position, normal, skinIndex, skinWeight } = src.attributes
  const v = new THREE.Vector3()
  const key = (i: number) => `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`
  // a corner has one copy per UV seam: push every copy the same way or the shell cracks open
  const push = new Map<string, THREE.Vector3>()
  for (let i = 0; i < position.count; i += 1) {
    const k = key(i)
    push.set(k, (push.get(k) ?? new THREE.Vector3()).add(v.fromBufferAttribute(normal, i)))
  }
  const ride = (i: number) => {
    let w = 0
    for (let c = 0; c < 4; c += 1) if (bones.includes(skinIndex.getComponent(i, c))) w += skinWeight.getComponent(i, c)
    return w
  }
  // judged by the triangle's middle: judging corner by corner leaves ragged holes in the big neck triangles
  const onFace = (ids: number[]) => {
    const m = new THREE.Vector3()
    for (const i of ids) m.add(v.fromBufferAttribute(position, i).applyMatrix4(toHead))
    m.divideScalar(3)
    const w = (ride(ids[0]) + ride(ids[1]) + ride(ids[2])) / 3
    // low on the neck the skin also rides the spine: take it by shape there, keeping inside the collar
    if (m.y < -0.045) return w >= 0.1 && m.y > Y0 && Math.abs(m.x) < 0.07 && m.z > -0.11 && m.z < 0.11
    // the helmet is part of the same mesh: stay inside its sides, under its brim and below its back
    const underBrim = m.y < 0.1 || (m.y < 0.12 && m.z < 0.135)
    return w >= 0.4 && Math.abs(m.x) < 0.095 && underBrim && (m.z > -0.02 || m.y < 0.05)
  }
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const si: number[] = []
  const sw: number[] = []
  const count = src.index ? src.index.count : position.count
  for (let t = 0; t < count; t += 3) {
    const ids = [0, 1, 2].map((j) => (src.index ? src.index.getX(t + j) : t + j))
    if (!onFace(ids)) continue
    const us = ids.map((i) => {
      v.fromBufferAttribute(position, i).applyMatrix4(toHead)
      return Math.atan2(v.x, v.z) / (Math.PI * 2) + 0.5
    })
    const wraps = Math.max(...us) - Math.min(...us) > 0.5 // the triangle straddles the back of the head
    ids.forEach((i, j) => {
      const n = push.get(key(i))!.clone().normalize()
      v.fromBufferAttribute(position, i).applyMatrix4(toHead)
      uv.push(wraps && us[j] < 0.5 ? us[j] + 1 : us[j], (v.y - Y0) / (Y1 - Y0))
      v.fromBufferAttribute(position, i).addScaledVector(n, GAP)
      pos.push(v.x, v.y, v.z)
      nor.push(n.x, n.y, n.z)
      for (let c = 0; c < 4; c += 1) {
        si.push(skinIndex.getComponent(i, c))
        sw.push(skinWeight.getComponent(i, c))
      }
    })
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
  return geo
}

type G = CanvasRenderingContext2D

function shape(g: G, color: string, points: [number, number][]) {
  g.fillStyle = color
  g.beginPath()
  for (const [s, y] of points) g.lineTo(s, y)
  g.fill()
}

function oval(g: G, color: string, s: number, y: number, rs: number, ry: number) {
  g.fillStyle = color
  g.beginPath()
  g.ellipse(s, y, rs, ry, 0, 0, Math.PI * 2)
  g.fill()
}

const fill = (g: G, color: string, from: number, to: number) => {
  g.fillStyle = color
  g.fillRect(-0.35, from, 0.7, to - from)
}

/** Speckle and horizontal creases, only over what is already painted. */
function weave(g: G, folds: number) {
  g.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < 2600; i += 1) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.16)'
    g.fillRect(((i * 0.7548777) % 1) * 0.64 - 0.32, Y0 + ((i * 0.5698403) % 1) * (Y1 - Y0), 0.0025, 0.0018)
  }
  g.lineCap = 'round'
  for (let i = 0; i < folds; i += 1) {
    const y = -0.06 + (i / folds) * 0.095
    g.strokeStyle = 'rgba(0,0,0,0.28)'
    g.lineWidth = 0.004
    g.beginPath()
    g.moveTo(-0.12, y + 0.016)
    g.quadraticCurveTo(0, y - 0.012, 0.12, y + 0.016)
    g.stroke()
  }
  g.globalCompositeOperation = 'source-over'
}

const PAINT: Record<MaskKind, (g: G) => void> = {
  balaclava(g) {
    fill(g, '#1b1c1e', Y0, 0.108)
    weave(g, 3)
    // eye slit with a stitched hem
    oval(g, '#34363a', 0, 0.079, 0.068, 0.021)
    g.globalCompositeOperation = 'destination-out'
    oval(g, '#000', 0, 0.079, 0.062, 0.016)
    g.globalCompositeOperation = 'source-over'
  },
  bandana(g) {
    // outlaw's kerchief: over the nose, tied behind, point hanging down the throat
    const red = '#8f2b22'
    shape(g, red, [[-0.32, 0.052], [-0.06, 0.056], [0, 0.064], [0.06, 0.056], [0.32, 0.052], [0.32, 0.032], [0.11, 0.012], [0, -0.082], [-0.11, 0.012], [-0.32, 0.032]])
    weave(g, 4)
    g.globalCompositeOperation = 'source-atop'
    for (let row = 0; row < 7; row += 1)
      for (let i = -9; i <= 9; i += 1) oval(g, '#e8d9bd', i * 0.022 + (row % 2) * 0.011, -0.06 + row * 0.018, 0.0028, 0.0028)
    g.globalCompositeOperation = 'source-over'
  },
  skull(g) {
    shape(g, '#141414', [[-0.32, 0.055], [-0.05, 0.062], [0, 0.07], [0.05, 0.062], [0.32, 0.055], [0.32, Y0], [-0.32, Y0]])
    weave(g, 0)
    const bone = '#d8d3c4'
    // cheekbones, nose hole, two rows of teeth
    shape(g, bone, [[-0.07, 0.054], [-0.025, 0.05], [-0.036, 0.034], [-0.062, 0.028]])
    shape(g, bone, [[0.07, 0.054], [0.025, 0.05], [0.036, 0.034], [0.062, 0.028]])
    shape(g, bone, [[0, 0.056], [-0.014, 0.03], [0, 0.036], [0.014, 0.03]])
    g.fillStyle = bone
    for (let i = -4; i < 4; i += 1) {
      const s = i * 0.0115 + 0.0012
      const drop = Math.abs(i + 0.5) * 0.0012
      g.fillRect(s, 0.006 + drop, 0.009, 0.016 - drop)
      g.fillRect(s, -0.014 + drop, 0.009, 0.016 - drop)
    }
    shape(g, bone, [[-0.048, -0.018], [-0.03, -0.024], [0, -0.028], [0.03, -0.024], [0.048, -0.018], [0.02, -0.044], [-0.02, -0.044]])
  },
  shemagh(g) {
    // desert scarf wrapped over nose, jaw and neck, woven with a dark check
    shape(g, '#b3995f', [[-0.32, 0.066], [-0.04, 0.052], [0.02, 0.058], [0.32, 0.07], [0.32, Y0], [-0.32, Y0]])
    g.globalCompositeOperation = 'source-atop'
    g.fillStyle = 'rgba(52,44,30,0.75)'
    for (let s = -0.32; s < 0.32; s += 0.017) g.fillRect(s, Y0, 0.004, Y1 - Y0)
    for (let y = Y0; y < Y1; y += 0.017) g.fillRect(-0.32, y, 0.64, 0.004)
    g.globalCompositeOperation = 'source-over'
    weave(g, 6)
  },
  gas(g) {
    // black rubber facepiece; the lenses and filter are real parts (gasParts)
    shape(g, '#222527', [[-0.075, 0.1], [0.075, 0.1], [0.092, 0.06], [0.07, -0.01], [0.03, -0.05], [-0.03, -0.05], [-0.07, -0.01], [-0.092, 0.06]])
    g.fillStyle = '#222527'
    g.fillRect(-0.32, 0.06, 0.64, 0.012) // straps round the head
    g.fillRect(-0.32, 0.012, 0.64, 0.012)
    weave(g, 0)
  },
}

const textures = new Map<MaskKind, THREE.CanvasTexture>()

function texture(kind: MaskKind): THREE.CanvasTexture {
  const made = textures.get(kind)
  if (made) return made
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 192
  const g = c.getContext('2d')!
  const sx = c.width / (Math.PI * 2 * R)
  const sy = c.height / (Y1 - Y0)
  g.setTransform(sx, 0, 0, -sy, c.width / 2, Y1 * sy) // draw in metres, y up, face in the middle
  PAINT[kind](g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  textures.set(kind, t)
  return t
}

/** Goggle lenses in rubber rims, a valve and a screw-in filter, merged per material, in the Head bone's frame. */
function gasParts(): THREE.Mesh[] {
  const disc = (r: number, depth: number, x: number, y: number, z: number, yaw: number, pitch = 0) =>
    new THREE.CylinderGeometry(r, r, depth, 16)
      .rotateX(Math.PI / 2 + pitch)
      .rotateY(yaw)
      .translate(x, y, z)
  const rubber = mergeGeometries([
    disc(0.027, 0.02, -0.033, 0.077, 0.121, -0.28),
    disc(0.027, 0.02, 0.033, 0.077, 0.121, 0.28),
    disc(0.024, 0.03, 0, 0.018, 0.13, 0, 0.2), // exhale valve
  ])
  // filter canister on the left cheek, away from the rifle stock: drab can, two raised ribs
  const can = mergeGeometries(
    [
      [0.029, 0.042, 0],
      [0.032, 0.007, -0.008],
      [0.032, 0.007, 0.012],
    ].map(([r, depth, along]) => disc(r, depth, 0.036 + along * 0.5, -0.004 - along * 0.24, 0.14 + along * 0.83, 0.55, 0.25)),
  )
  const glass = mergeGeometries([disc(0.021, 0.004, -0.036, 0.077, 0.1305, -0.28), disc(0.021, 0.004, 0.036, 0.077, 0.1305, 0.28)])
  return [
    new THREE.Mesh(rubber, new THREE.MeshStandardMaterial({ color: '#17191b', roughness: 0.65 })),
    new THREE.Mesh(glass, new THREE.MeshStandardMaterial({ color: '#c8952e', roughness: 0.12, metalness: 0.5 })),
    new THREE.Mesh(can, new THREE.MeshStandardMaterial({ color: '#535a3c', roughness: 0.5, metalness: 0.35 })),
  ]
}

const shells = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()

/** Put a covering on a (cloned) soldier. Call before the model's meshes are set up, so they get the same treatment. */
export function wearMask(root: THREE.Object3D, kind: MaskKind): void {
  let body: THREE.SkinnedMesh | undefined
  const bodies: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
      body ??= o as THREE.SkinnedMesh
      bodies.push(o as THREE.SkinnedMesh)
    }
  })
  if (!body?.parent) return
  const { bones, boneInverses } = body.skeleton
  const head = bones.findIndex((b) => b.name === 'Head')
  if (head < 0) return
  let shell = shells.get(body.geometry)
  if (!shell) {
    // the soldier is one mesh per material (skin, helmet, vest, gloves, uniform) over shared vertices: the shell needs every triangle
    const all = new THREE.BufferGeometry()
    for (const [k, a] of Object.entries(body.geometry.attributes)) all.setAttribute(k, a)
    all.setIndex(bodies.flatMap((m) => Array.from(m.geometry.index?.array ?? [])))
    const toHead = boneInverses[head].clone().multiply(body.bindMatrix)
    const neck = bones.findIndex((b) => /^neck/i.test(b.name))
    shell = maskShell(all, toHead, [head, neck])
    shells.set(body.geometry, shell)
  }
  const cloth = new THREE.SkinnedMesh(
    shell,
    new THREE.MeshStandardMaterial({ map: texture(kind), alphaTest: 0.5, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }),
  )
  cloth.position.copy(body.position)
  cloth.quaternion.copy(body.quaternion)
  cloth.scale.copy(body.scale)
  body.parent.add(cloth)
  cloth.bind(body.skeleton, body.bindMatrix)
  const parts = kind === 'gas' ? gasParts() : []
  for (const part of parts) bones[head].add(part)
  for (const m of [cloth, ...parts]) m.userData.mask = true
}
