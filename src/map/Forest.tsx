import { useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CACTUS, TOWN_BOUNDS, TOWN_SOLIDS } from './town'
import { terrainHeight } from './terrain'
import { windUniforms } from '../scene/weather'
import { HOUSE_CLEAR_M, HOUSE_SPOTS, isBareSpot } from './Modern'
import { clearAt } from './scatter'
import { chunked } from './chunks'
import { CRATE_SPOTS } from '../game/crateSpots'

/**
 * Winter dressing: snow-laden pines round the edges (and where the old cacti were), a frozen river, and low
 * undergrowth in clusters through the town. Decoration only. Nothing added inside the play area stands higher than
 * a knee, because it has no collider: anything taller would look like cover and not be.
 */

const noRay = () => {}
const SNOW = new THREE.Color('#eef4fa')
const NEEDLES = new THREE.Color('#1d3a2e')
/** Ring of forest outside the play area: from this many metres past the edge to this many (the storm wall hides what is further). */
const FOREST_FROM = 9
const FOREST_TO = 27
const FOREST_TREES = 300
/** A second, denser belt of smaller pines right at the edge of the play area. */
const EDGE_TREES = 170
const EDGE_FROM = 1.5
const EDGE_TO = 9
/** Undergrowth: clusters through the town, and how far away it stops being drawn (metres). */
const CLUSTERS = 340
const CLUTTER_DRAW_M = 70
/** The frozen river runs east-west just outside the north edge. */
const RIVER_Z = TOWN_BOUNDS.minZ - 4.5
const RIVER_W = 6

type Tree = { x: number; z: number; yaw: number; scale: number }

function rng(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** A pine: four stacked cones, needles dark green under a heavy coat of snow (vertex colours), and a trunk. About 7 m tall. */
function pineGeometry() {
  const tiers = [
    { r: 2.0, h: 2.6, y: 1.6 },
    { r: 1.6, h: 2.3, y: 2.9 },
    { r: 1.2, h: 2.1, y: 4.1 },
    { r: 0.8, h: 1.9, y: 5.2 },
  ]
  const cones = tiers.map((t, i) => {
    const g = new THREE.ConeGeometry(t.r, t.h, 9, 1, true).translate(0, t.y + t.h / 2, 0)
    g.computeVertexNormals()
    const pos = g.attributes.position
    const nor = g.attributes.normal
    const col = new Float32Array(pos.count * 3)
    const c = new THREE.Color()
    for (let k = 0; k < pos.count; k += 1) {
      // snow on the upper faces of each tier, needles showing in streaks and along the lower rim
      const streak = 0.5 + 0.5 * Math.sin(Math.atan2(pos.getX(k), pos.getZ(k)) * 5 + i * 1.7)
      const rim = 1 - Math.min(1, (pos.getY(k) - t.y) / t.h)
      const snow = THREE.MathUtils.clamp(0.35 + 0.5 * streak - 0.45 * rim * rim + nor.getY(k) * 0.3, 0, 0.92)
      c.copy(NEEDLES).lerp(SNOW, snow)
      col.set([c.r, c.g, c.b], k * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g.toNonIndexed()
  })
  const leaves = mergeGeometries(cones)
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, 1.9, 7).translate(0, 0.95, 0)
  return { leaves, trunk }
}

/** Pine boughs move with the wind: a slow sway all the time, and a quick shiver in each gust (more the higher up). */
function swayMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniforms.uTime
    sh.uniforms.uGust = windUniforms.uGust
    sh.vertexShader = `uniform float uTime;
uniform float uGust;
` + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float sway_h = max(transformed.y - 1.5, 0.0);
      float sway_p = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      float sway = sin(uTime * 1.6 + sway_p) * 0.03 + uGust * 0.09 * sin(uTime * 5.0 + sway_p);
      transformed.x += sway * sway_h;
      transformed.z += sway * 0.5 * sway_h;`,
    )
  }
  return m
}

function Pines({ trees }: { trees: Tree[] }) {
  const { leaves, trunk, leafMat, trunkMat, matrices } = useMemo(() => {
    const { leaves, trunk } = pineGeometry()
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const matrices = trees.map((t) => m.clone().compose(new THREE.Vector3(t.x, terrainHeight(t.x, t.z) - 0.1, t.z), q.clone().setFromAxisAngle(up, t.yaw), new THREE.Vector3(t.scale, t.scale * (0.9 + (t.yaw % 0.3)), t.scale)))
    return {
      leaves,
      trunk,
      leafMat: swayMaterial(),
      trunkMat: new THREE.MeshStandardMaterial({ color: '#4a3828', roughness: 1 }),
      matrices,
    }
  }, [trees])
  const fill = (im: THREE.InstancedMesh | null) => {
    if (!im) return
    matrices.forEach((mat, i) => im.setMatrixAt(i, mat))
    im.instanceMatrix.needsUpdate = true
    im.computeBoundingSphere()
    im.raycast = noRay
  }
  return (
    <>
      <instancedMesh ref={fill} args={[leaves, leafMat, trees.length]} castShadow receiveShadow frustumCulled />
      <instancedMesh ref={fill} args={[trunk, trunkMat, trees.length]} castShadow receiveShadow frustumCulled />
    </>
  )
}

const paint = (g: THREE.BufferGeometry, color: (i: number) => THREE.Color) => {
  const col = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < g.attributes.position.count; i += 1) {
    const c = color(i)
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** A lumpy stone, bare grey on its sides with snow lying on every face that looks up. */
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i += 1) {
    // the same corner is listed once per face: derive the lump from its position so the faces stay joined
    const k = 0.78 + 0.42 * Math.abs(Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7))
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k)
  }
  g.computeVertexNormals() // not indexed, so each face keeps its own flat normal
  const n = g.attributes.normal
  const stone = new THREE.Color('#5f646b')
  return paint(g, (i) => (n.getY(i) > 0.45 ? SNOW : stone))
}

/** Thin blades fanning out from one root: straw-coloured grass, or (wider and taller) the twigs of a bare bush. */
function fanGeometry(blades: number, height: number, width: number, spread: number, base: string, tip: string, seed: number) {
  const r = rng(seed)
  const pos: number[] = []
  for (let i = 0; i < blades; i += 1) {
    const a = r() * Math.PI * 2
    const lean = r() * spread
    const h = height * (0.55 + r() * 0.45)
    const x = Math.cos(a) * r() * 0.12
    const z = Math.sin(a) * r() * 0.12
    const wx = -Math.sin(a) * width
    const wz = Math.cos(a) * width
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  const lo = new THREE.Color(base)
  const hi = new THREE.Color(tip)
  return paint(g, (i) => (i % 3 === 2 ? hi : lo))
}

/** A bare winter bush: a fan of twigs with clumps of snow caught in it. */
function bushGeometry() {
  const twigs = fanGeometry(34, 0.75, 0.018, 0.55, '#3d2f24', '#8a7563', 31)
  const r = rng(8)
  const clumps = Array.from({ length: 4 }, () => {
    const s = 0.09 + r() * 0.08
    const g = new THREE.IcosahedronGeometry(s, 0).scale(1, 0.6, 1).translate((r() - 0.5) * 0.55, 0.22 + r() * 0.3, (r() - 0.5) * 0.55)
    g.deleteAttribute('uv')
    return paint(g, () => SNOW)
  })
  return mergeGeometries([twigs, ...clumps])
}

type Bit = { x: number; z: number; yaw: number; s: number }

/** Where the undergrowth grows: clusters of a rock or two, a bush and a patch of grass, on open ground only. */
export function undergrowth(): { rocks: Bit[]; bushes: Bit[]; grass: Bit[] } {
  const r = rng(4242)
  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  const open = (x: number, z: number, margin: number) =>
    x > minX + 1 && x < maxX - 1 && z > minZ + 1 && z < maxZ - 1 && clearAt(x, z, margin) && CRATE_SPOTS.every((p) => Math.hypot(x - p[0], z - p[2]) > 2.5)
  const out = { rocks: [] as Bit[], bushes: [] as Bit[], grass: [] as Bit[] }
  const around = (list: Bit[], cx: number, cz: number, n: number, reach: number, margin: number, size: () => number) => {
    for (let i = 0; i < n; i += 1) {
      const a = r() * Math.PI * 2
      const d = r() * reach
      const x = cx + Math.cos(a) * d
      const z = cz + Math.sin(a) * d
      const s = size()
      if (open(x, z, margin)) list.push({ x, z, yaw: r() * Math.PI * 2, s })
    }
  }
  for (let made = 0, tries = 0; made < CLUSTERS && tries < CLUSTERS * 8; tries += 1) {
    const x = minX + r() * (maxX - minX)
    const z = minZ + r() * (maxZ - minZ)
    if (!open(x, z, 1.2) || Math.abs(x) < 6) continue // the main street stays clear
    made += 1
    around(out.rocks, x, z, 1 + Math.floor(r() * 3), 1.4, 0.6, () => 0.22 + r() * r() * 0.38)
    around(out.bushes, x, z, 1 + Math.floor(r() * 2), 1.8, 0.7, () => 0.65 + r() * 0.25)
    around(out.grass, x, z, 8 + Math.floor(r() * 9), 2.6, 0.3, () => 0.8 + r() * 0.7)
  }
  return out
}

function Undergrowth() {
  const meshes = useMemo(() => {
    const { rocks, bushes, grass } = undergrowth()
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
    const thin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const sets: Array<[Bit[], THREE.BufferGeometry, THREE.Material]> = [
      [rocks, rockGeometry(), solid],
      [bushes, bushGeometry(), thin],
      [grass, fanGeometry(16, 0.46, 0.022, 0.26, '#6b5a38', '#c2ac74', 19), thin],
    ]
    return sets.flatMap(([bits, geo, mat], kind) =>
      chunked(bits, (b) => [b.x, b.z]).map((group) => {
        const im = new THREE.InstancedMesh(geo, mat, group.length)
        group.forEach((b, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, kind === 0 ? b.s * 0.2 : 0, b.z), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.s, b.s, b.s))))
        im.receiveShadow = true
        im.castShadow = kind === 0
        im.raycast = noRay
        im.userData.maxDist = CLUTTER_DRAW_M
        im.computeBoundingSphere()
        return im
      }),
    )
  }, [])
  return (
    <>
      {meshes.map((im, i) => (
        <primitive key={i} object={im} />
      ))}
    </>
  )
}

/** A strip of ice that follows the ground: pale blue and glossy. */
function FrozenRiver() {
  const geo = useMemo(() => {
    const { minX, maxX } = TOWN_BOUNDS
    const len = maxX - minX + 80
    const g = new THREE.PlaneGeometry(len, RIVER_W, 100, 4).rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i)
      // a gentle S-bend, so it reads as a river and not a road
      const z = RIVER_Z + pos.getZ(i) + Math.sin(x * 0.045) * 2.2
      pos.setXYZ(i, x, terrainHeight(x, z) + 0.05, z)
    }
    g.computeVertexNormals()
    return g
  }, [])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7fb3da', roughness: 0.12, metalness: 0.15, envMapIntensity: 1.4 }), [])
  return <mesh geometry={geo} material={mat} receiveShadow raycast={noRay} />
}

export function Forest() {
  const trees = useMemo<Tree[]>(() => {
    const r = rng(2024)
    const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
    const out: Tree[] = TOWN_SOLIDS.filter((s) => s.color === CACTUS).flatMap((c, i) => (isBareSpot(i) ? [] : [{ x: c.pos[0], z: c.pos[2], yaw: i * 2.39, scale: 0.75 + (i % 4) * 0.08 }]))
    for (let n = 0; n < FOREST_TREES; n += 1) {
      const side = Math.floor(r() * 4)
      const d = FOREST_FROM + r() * (FOREST_TO - FOREST_FROM)
      const along = r()
      let x = 0
      let z = 0
      if (side === 0) [x, z] = [minX - 20 + along * (maxX - minX + 40), minZ - d]
      else if (side === 1) [x, z] = [minX - 20 + along * (maxX - minX + 40), maxZ + d]
      else if (side === 2) [x, z] = [minX - d, minZ + along * (maxZ - minZ)]
      else [x, z] = [maxX + d, minZ + along * (maxZ - minZ)]
      if (Math.abs(z - RIVER_Z) < RIVER_W / 2 + 3 && Math.abs(x) < maxX + 40) continue // keep the river clear
      if (HOUSE_SPOTS.some((h) => Math.hypot(h.x - x, h.z - z) < HOUSE_CLEAR_M)) continue // a house stands here
      out.push({ x, z, yaw: r() * 6.28, scale: 0.7 + r() * 0.7 })
    }
    // the edge belt, in clumps of up to four so it doesn't read as a planted row
    for (let n = 0; n < EDGE_TREES; ) {
      const side = Math.floor(r() * 4)
      const along = r()
      const d = EDGE_FROM + r() * (EDGE_TO - EDGE_FROM)
      const [cx, cz] =
        side === 0 ? [minX + along * (maxX - minX), minZ - d] : side === 1 ? [minX + along * (maxX - minX), maxZ + d] : side === 2 ? [minX - d, minZ + along * (maxZ - minZ)] : [maxX + d, minZ + along * (maxZ - minZ)]
      for (let k = Math.floor(r() * 4); k >= 0; k -= 1, n += 1) {
        const x = cx + (r() - 0.5) * 4
        const z = cz + (r() - 0.5) * 4
        const insideTown = x > minX - 1 && x < maxX + 1 && z > minZ - 1 && z < maxZ + 1
        if (insideTown || Math.abs(z - RIVER_Z) < RIVER_W / 2 + 2.5 || HOUSE_SPOTS.some((h) => Math.hypot(h.x - x, h.z - z) < HOUSE_CLEAR_M)) continue
        out.push({ x, z, yaw: r() * 6.28, scale: 0.45 + r() * 0.55 })
      }
    }
    return out
  }, [])
  return (
    <group name="forest">
      <Pines trees={trees} />
      <FrozenRiver />
      <Undergrowth />
    </group>
  )
}
