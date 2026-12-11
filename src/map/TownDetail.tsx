import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { WINDMILL_HUB, WINDMILL_YAW } from './windmill'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { townDetail, type Grime, type KitKind, type KitPiece, type Lean, type Pane, type Post, type Sign } from './detail'
import type { Board } from './stairLook'
import { Doors } from './Doors'
import type { Solid, Vec3 } from './building'
import { groundScatter, type Scatter } from './scatter'
import { CACTUS, TOWN_SOLIDS } from './town'
import { SNOW } from './theme'
import { useGLTF } from '@react-three/drei'
import { WAGON_SIZE } from './districts'
import { ColorBatch } from './TownMap'
import { useSurfaceMaterial } from './materials'
import { buildRoof } from './roofGeometry'
import { chunked, chunkedIfHeavy } from './chunks'
import { Icicles } from './Icicles'
import { FacadeSet } from './Facade'

export const BARREL = '#6b4a2e'
/** Wagon bodies are 2 × 1.6 × 4 boxes (either orientation); wheels sit on their long sides. */
export const isWagon = (s: { size: number[] }) => s.size[1] === WAGON_SIZE[1] && s.size[0] * s.size[2] === WAGON_SIZE[0] * WAGON_SIZE[2]
const WAGONS = TOWN_SOLIDS.filter(isWagon).map(
  (s) => ({ x: s.pos[0], z: s.pos[2], alongX: s.size[0] > s.size[2] }),
)
const noRay = () => {}

/** Collider boxes that are drawn as Blender props instead (TownMap skips them). */
const CRATE = '#8a6a44'
const WOOD = '#a88a64'
const ADOBE = '#c4a27a'
const dims = (s: { size: number[] }) => [...s.size].sort((a, b) => a - b).map((v) => Math.round(v * 100) / 100).join()
export const isCrate = (s: Solid) => s.color === CRATE && s.size[0] === s.size[1] && s.size[1] === s.size[2]
export const isTrough = (s: Solid) => s.color === WOOD && (dims(s) === '0.8,0.9,2.2' || dims(s) === '1.2,1.4,2')
export const isWell = (s: Solid) => s.color === ADOBE && dims(s) === '1,2,2' && s.size[1] === 1
/** Model sizes in metres (building_kit.py): crate 1.2 cube, trough 1 m cube long along x. */
const CRATE_M = 1.2
function propPieces(): KitPiece[] {
  const out: KitPiece[] = []
  for (const s of TOWN_SOLIDS) {
    const base: [number, number, number] = [s.pos[0], s.pos[1] - s.size[1] / 2, s.pos[2]]
    if (isCrate(s)) {
      const k = s.size[0] / CRATE_M
      out.push({ kind: 'crate', pos: base, yaw: (Math.abs(Math.round(s.pos[0] + s.pos[2])) % 4) * (Math.PI / 2), sx: k, sy: k, sz: k })
    } else if (isTrough(s)) {
      const alongX = s.size[0] >= s.size[2]
      out.push({ kind: 'trough', pos: base, yaw: alongX ? 0 : Math.PI / 2, sx: alongX ? s.size[0] : s.size[2], sy: s.size[1], sz: alongX ? s.size[2] : s.size[0] })
    } else if (isWell(s)) out.push({ kind: 'well', pos: base, yaw: 0, sx: 1, sy: 1 })
  }
  return out
}

/** Porch post from Blender (scripts/blender/building_kit.py): plinth, 1 m shaft scaled to height, capital + knee braces. */
const POST_MODEL = '/models/kit/porch_post.glb'
const POST_FOOT_H = 0.15
const POST_HEAD_H = 0.06
const POST_TRIM = '#5a4532'

/** Town kit from Blender (scripts/blender/building_kit.py --openings): trim, shutters, cornices, chimney crowns, props. */
const OPENINGS_MODEL = '/models/kit/town.glb'
const KIT_MESH: Record<KitKind, string[]> = {
  window: ['win_casing'],
  sash: ['win_sash'],
  door: ['door_casing'],
  shutter: ['shutter', 'shutter_iron'],
  cornice: ['cornice'],
  bracket: ['cornice_bracket'],
  chimney: ['chimney_crown', 'chimney_cap'],
  crate: ['crate_wood', 'crate_iron'],
  trough: ['trough_wood', 'trough_iron', 'trough_water'],
  lamppost: ['lamppost_wood', 'lamppost_iron'],
  lantern: ['lantern_frame', 'lantern_glass'],
  well: ['well_stone', 'well_wood', 'well_roof', 'well_iron'],
  balustrade: ['balustrade'],
  barn: ['barn_walls', 'barn_trim', 'barn_roof', 'barn_frame', 'barn_stone', 'barn_iron', 'barn_hay'],
  haybale: ['haybale', 'haybale_twine'],
  vault: ['vault_steel', 'vault_brass', 'vault_gold', 'vault_sacks'],
  fence: ['fence'],
  fencepost: ['fence_post'],
  ironfence: ['ironfence'],
  ironpost: ['ironfence_post'],
  headstone: ['headstone'],
  cross: ['cross'],
  grave: ['gravemound', 'gravemound_stones'],
  deadtree: ['deadtree'],
  windmill: ['windmill_wood', 'windmill_iron'],
  boxcar: ['boxcar_body', 'boxcar_iron', 'boxcar_roof', 'boxcar_walk'],
}
/** Kinds that cast shadows (small trim never shows one at range). */
const SHADOWED = new Set<KitKind>(['cornice', 'door', 'chimney', 'crate', 'trough', 'lamppost', 'well', 'balustrade', 'barn', 'haybale', 'vault', 'headstone', 'deadtree', 'windmill', 'boxcar'])
const tintOf = (c: string) => '#' + new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.55).getHexString()

/** Every kit piece of the town: one instanced draw per mesh, painted like the trim it replaced. */
function KitSet({ pieces }: { pieces: KitPiece[] }) {
  const { scene } = useGLTF(OPENINGS_MODEL)
  const trim = useSurfaceMaterial('planks', tintOf(POST_TRIM))
  const shutter = useSurfaceMaterial('planks', tintOf('#6b4f36'))
  const iron = useSurfaceMaterial('metal', '#6a625a', 0.7)
  const brick = useSurfaceMaterial('brick')
  const concrete = useSurfaceMaterial('plaster', '#b8b2a6')
  const crateWood = useSurfaceMaterial('planks', tintOf(CRATE))
  const troughWood = useSurfaceMaterial('planks', tintOf('#7a6248'))
  const stone = useSurfaceMaterial('rock', '#d6c8b4')
  const roofWood = useSurfaceMaterial('planks', tintOf('#5e4a38'))
  const lumber = useSurfaceMaterial('lumber')
  const barnRed = useSurfaceMaterial('planks', '#e0806a')
  const cream = useSurfaceMaterial('planks', '#f4eedc')
  const shingles = useSurfaceMaterial('planks', '#8a847a')
  const hay = useSurfaceMaterial('lumber', '#f2d27a')
  const sacking = useSurfaceMaterial('plaster', '#cdb894')
  const oldWood = useSurfaceMaterial('lumber', '#b0a490')
  const bark = useSurfaceMaterial('lumber', '#7d746a')
  const graveStone = useSurfaceMaterial('plaster', '#a19c93') // grey limestone (the rock texture is red laterite)
  const dirt = useSurfaceMaterial('sand', '#a5855f')
  const boxcarRed = useSurfaceMaterial('planks', '#c97a60')
  const special = useMemo(
    () => ({
      water: new THREE.MeshStandardMaterial({ color: '#23302c', roughness: 0.06, metalness: 0.2, envMapIntensity: 1.2 }),
      glow: new THREE.MeshStandardMaterial({ color: '#ffd08a', emissive: '#ffb347', emissiveIntensity: 2.2, roughness: 0.3, transparent: true, opacity: 0.92 }),
      steel: new THREE.MeshStandardMaterial({ color: '#5c6066', metalness: 0.85, roughness: 0.38 }),
      brass: new THREE.MeshStandardMaterial({ color: '#c9a04a', metalness: 1, roughness: 0.3 }),
      gold: new THREE.MeshStandardMaterial({ color: '#e8b830', metalness: 1, roughness: 0.22 }),
      blackIron: new THREE.MeshStandardMaterial({ color: '#2a2826', metalness: 0.6, roughness: 0.5 }),
    }),
    [],
  )
  const parts = useMemo(() => {
    const byMesh: Record<string, THREE.Material> = {
      shutter,
      shutter_iron: iron,
      chimney_crown: brick,
      chimney_cap: concrete,
      crate_wood: crateWood,
      crate_iron: iron,
      trough_wood: troughWood,
      trough_iron: iron,
      trough_water: special.water,
      lamppost_iron: iron,
      lantern_frame: iron,
      lantern_glass: special.glow,
      well_stone: stone,
      well_roof: roofWood,
      well_iron: iron,
      barn_walls: barnRed,
      barn_trim: cream,
      barn_roof: shingles,
      barn_frame: lumber,
      barn_stone: stone,
      barn_iron: iron,
      barn_hay: hay,
      haybale: hay,
      haybale_twine: troughWood,
      vault_steel: special.steel,
      vault_brass: special.brass,
      vault_gold: special.gold,
      vault_sacks: sacking,
      fence: oldWood,
      fence_post: oldWood,
      ironfence: special.blackIron,
      ironfence_post: special.blackIron,
      headstone: graveStone,
      cross: oldWood,
      gravemound: dirt,
      gravemound_stones: stone,
      deadtree: bark,
      windmill_wood: oldWood,
      windmill_iron: iron,
      boxcar_body: boxcarRed,
      boxcar_iron: special.blackIron,
      boxcar_roof: iron,
      boxcar_walk: lumber,
    }
    const matFor = (mesh: string) => byMesh[mesh] ?? trim
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    return (Object.keys(KIT_MESH) as KitPiece['kind'][]).flatMap((kind) => {
      const list = pieces.filter((p) => p.kind === kind)
      if (!list.length) return []
      return KIT_MESH[kind].flatMap((name) => {
        const geo = (scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry
        if (!geo) return []
        // heavy sets: one draw per map chunk (frustum culls the ones behind you, DrawDistance the far ones);
        // light sets stay one draw, as splitting them only adds draw calls
        const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3
        return chunkedIfHeavy(list, (p) => [p.pos[0], p.pos[2]], tris).map((group) => {
          const im = new THREE.InstancedMesh(geo, matFor(name), group.length)
          group.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(...p.pos), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.sx, p.sy, p.sz ?? 1))))
          // small trim: its shadow never reads at range, so only the big pieces draw into the shadow map
          im.castShadow = SHADOWED.has(kind) && name !== 'lantern_glass' && name !== 'trough_water'
          im.receiveShadow = true
          im.raycast = noRay
          im.computeBoundingSphere()
          return im
        })
      })
    })
  }, [scene, trim, shutter, iron, brick, concrete, crateWood, troughWood, stone, roofWood, lumber, special, pieces])
  return (
    <>
      {parts.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  )
}

/** The windmill's wheel (its own mesh in the kit), turning slowly in the desert wind about its hub. */
function WindWheel() {
  const { scene } = useGLTF(OPENINGS_MODEL)
  const iron = useSurfaceMaterial('metal', '#6a625a', 0.7)
  const geometry = useMemo(() => (scene.getObjectByName('windwheel') as THREE.Mesh | undefined)?.geometry, [scene])
  const spin = useRef<THREE.Mesh>(null)
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.z += dt * WHEEL_RAD_PER_S
  })
  if (!geometry) return null
  return (
    <group position={WINDMILL_HUB} rotation-y={WINDMILL_YAW}>
      <mesh ref={spin} geometry={geometry} material={iron} castShadow />
    </group>
  )
}
const WHEEL_RAD_PER_S = 1.4

/** All porch posts as three instanced draws (foot, shaft, head), in the trim's planed-wood finish. */
function PostSet({ posts }: { posts: Post[] }) {
  const { scene } = useGLTF(POST_MODEL)
  const tint = useMemo(() => '#' + new THREE.Color(POST_TRIM).lerp(new THREE.Color('#ffffff'), 0.55).getHexString(), [])
  const wood = useSurfaceMaterial('planks', tint)
  const parts = useMemo(() => {
    const geo = (name: string) => (scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    // part -> where it sits on a post and how tall it is drawn
    const place: Array<[string, (p: Post) => [number, number]]> = [
      ['post_foot', (p) => [p.pos[1], 1]],
      ['post_shaft', (p) => [p.pos[1] + POST_FOOT_H, p.h - POST_FOOT_H - POST_HEAD_H]],
      ['post_head', (p) => [p.pos[1] + p.h, 1]],
    ]
    return place.flatMap(([name, at]) => {
      const g = geo(name)
      if (!g) return []
      const im = new THREE.InstancedMesh(g, wood, posts.length)
      posts.forEach((p, i) => {
        const [y, sy] = at(p)
        // knee braces run along the beam: the model's braces lie on its x axis
        m.compose(new THREE.Vector3(p.pos[0], y, p.pos[2]), q.setFromAxisAngle(up, p.alongX ? 0 : Math.PI / 2), new THREE.Vector3(1, sy, 1))
        im.setMatrixAt(i, m)
      })
      im.castShadow = true
      im.receiveShadow = true
      im.raycast = noRay
      im.computeBoundingSphere()
      return [im]
    })
  }, [scene, wood, posts])
  return (
    <>
      {parts.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  )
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
/** Cacti and barrel are cut from the CC0 "Old West Town" pack (scripts/extract-props.mjs); wagons are ours (scripts/blender/props.py). Feet at y=0, centred. */
const WAGON_MODELS = ['wagon_covered', 'wagon_a', 'wagon_b'].map((n) => `/models/props/${n}.glb`)
const BARREL_MODEL = '/models/props/barrel.glb'
const CACTI = ['cactus_a', 'cactus_b', 'cactus_c'].map((n) => `/models/props/${n}.glb`)
/** source barrel is 0.70 m tall */
const BARREL_H = 0.7

type Placement = { pos: [number, number, number]; yaw: number; scale: number }

/** Instanced prop model: one draw call per sub-mesh per map chunk, so the chunks behind you or far off are skipped. */
function PropSet({ url, at }: { url: string; at: Placement[] }) {
  const { scene } = useGLTF(url)
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true)
    const out: THREE.InstancedMesh[] = []
    const place = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3
      for (const group of chunkedIfHeavy(at, (p) => [p.pos[0], p.pos[2]], tris)) {
        const im = new THREE.InstancedMesh(o.geometry, o.material, group.length)
        group.forEach((p, i) => {
          place.compose(new THREE.Vector3(...p.pos), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.scale, p.scale, p.scale))
          im.setMatrixAt(i, place.clone().multiply(o.matrixWorld))
        })
        im.castShadow = true
        im.receiveShadow = true
        im.raycast = noRay
        im.computeBoundingSphere()
        out.push(im)
      }
    })
    return out
  }, [scene, at])
  return (
    <>
      {parts.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  )
}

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
  const w = sign.w ?? 3.2
  return (
    <group position={sign.pos} rotation-y={sign.yaw}>
      <mesh raycast={noRay} castShadow>
        <boxGeometry args={[w, w / 4, 0.08]} />
        {/* one material for all faces: one draw call per sign instead of six (the thin edges barely show the text) */}
        <meshStandardMaterial map={map} roughness={0.8} />
      </mesh>
    </group>
  )
}

const UNIT = new THREE.BoxGeometry(1, 1, 1)
const LEAN_T = 0.08

/** Lean-to porch roofs: thin boards tilted down from the wall to the posts, one instanced draw call. */
function LeanSet({ leans, material }: { leans: Lean[]; material: THREE.Material }) {
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(UNIT, material, leans.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    leans.forEach((l, i) => {
      // local x runs along the wall, local z points out from it; tilt about x so the outer edge drops
      const out = l.side === 'e' ? [1, 0] : l.side === 'w' ? [-1, 0] : l.side === 's' ? [0, 1] : [0, -1]
      const yaw = Math.atan2(out[0], out[1])
      q.setFromEuler(new THREE.Euler(l.pitch, yaw, 0, 'YXZ'))
      im.setMatrixAt(i, m.compose(new THREE.Vector3(...l.pos), q, new THREE.Vector3(l.len, LEAN_T, l.depth)))
    })
    im.castShadow = true
    im.receiveShadow = true
    im.raycast = noRay
    im.computeBoundingSphere()
    return im
  }, [leans, material])
  return <primitive object={mesh} />
}

/** Grass blades for one tuft: a ring of thin leaning cones merged into a single geometry. */
function tuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = []
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2
    const h = 0.35 + (i % 3) * 0.12
    const g = new THREE.ConeGeometry(0.025, h, 3)
    g.translate(0, h / 2, 0)
    g.rotateZ(0.35 + (i % 2) * 0.2)
    g.rotateY(a)
    g.translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05)
    blades.push(g)
  }
  return mergeGeometries(blades)
}

/** Stones and dry grass on the ground: two instanced draws for the whole town. */
function GroundScatter() {
  const meshes = useMemo(() => {
    const { pebbles, tufts } = groundScatter()
    const place = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Scatter[], shadows: boolean) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length)
      const m = new THREE.Matrix4()
      const q = new THREE.Quaternion()
      const up = new THREE.Vector3(0, 1, 0)
      list.forEach((s, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(...s.pos), q.setFromAxisAngle(up, s.yaw), new THREE.Vector3(...s.scale))))
      im.castShadow = shadows
      im.receiveShadow = true
      im.raycast = noRay
      im.computeBoundingSphere()
      return im
    }
    const stone = new THREE.MeshStandardMaterial({ color: SNOW ? '#8a8d92' : '#8f7b63', roughness: 0.95, flatShading: true })
    const grass = new THREE.MeshStandardMaterial({ color: SNOW ? '#aab0a2' : '#8a7f55', roughness: 1, side: THREE.DoubleSide })
    // per map chunk, so the renderer culls the ground clutter that is out of view
    const at = (s: Scatter): [number, number] => [s.pos[0], s.pos[2]]
    const pebble = new THREE.IcosahedronGeometry(1, 0)
    const tuft = tuftGeometry()
    return [...chunked(pebbles, at).map((g) => place(pebble, stone, g, false)), ...chunked(tufts, at).map((g) => place(tuft, grass, g, true))]
  }, [])
  return (
    <>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  )
}

/** Hanging oil lamps: a short chain and a glowing glass body (emissive, no real light: lights cost frames). */
function LampSet({ lamps }: { lamps: Vec3[] }) {
  const parts = useMemo(() => {
    const chain = new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.6, metalness: 0.6 })
    const rod = new THREE.InstancedMesh(UNIT, chain, lamps.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    lamps.forEach((p, i) => {
      rod.setMatrixAt(i, m.compose(new THREE.Vector3(p[0], p[1] + 0.4, p[2]), q, new THREE.Vector3(0.03, 0.5, 0.03)))
    })
    rod.raycast = noRay
    rod.computeBoundingSphere()
    return [rod]
  }, [lamps])
  return (
    <>
      {parts.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  )
}

/** Window glass: dark, glossy and a little see-through, so windows stop reading as holes. */
function PaneSet({ panes }: { panes: Pane[] }) {
  const mesh = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ color: '#2c3a40', roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.55, envMapIntensity: 1.4 })
    const im = new THREE.InstancedMesh(UNIT, mat, panes.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    panes.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(...p.pos), q, new THREE.Vector3(...p.size))))
    im.raycast = noRay
    im.computeBoundingSphere()
    return im
  }, [panes])
  return <primitive object={mesh} />
}

/** The staircases' treads, stringers and rails: two instanced draws (light treads, dark framing). */
function StairSet({ boards }: { boards: Board[] }) {
  const tread = useSurfaceMaterial('planks', '#d9c3a0')
  const frame = useSurfaceMaterial('planks', '#8a6f52')
  const meshes = useMemo(() => {
    const at = new THREE.Object3D()
    const geo = new THREE.BoxGeometry(1, 1, 1)
    return [false, true].map((dark) => {
      const list = boards.filter((b) => b.dark === dark)
      const im = new THREE.InstancedMesh(geo, dark ? frame : tread, list.length)
      list.forEach((b, i) => {
        at.position.set(...b.pos)
        at.rotation.x = b.pitch
        at.scale.set(...b.size)
        at.updateMatrix()
        im.setMatrixAt(i, at.matrix)
      })
      im.castShadow = true
      im.receiveShadow = true
      im.computeBoundingSphere()
      im.raycast = () => {}
      return im
    })
  }, [boards, tread, frame])
  return meshes.map((m, i) => <primitive key={i} object={m} />)
}

export function TownDetail() {
  const { boxes, roofs, signs, grime, doors, leans, panes, lamps, posts, pieces: buildingPieces, stairBoards, facade } = useMemo(townDetail, [])
  const pieces = useMemo(() => [...buildingPieces, ...propPieces()], [buildingPieces])
  const doorWood = useSurfaceMaterial('planks', '#7d8f86')
  const grimeMap = useMemo(grimeTexture, [])
  const iron = useSurfaceMaterial('iron', '#d8d4cc', 0.6)
  // roofs (under snow on the snow map) use their own UVs so the corrugations run down each slope
  const roofTin = useSurfaceMaterial(SNOW ? 'snow' : 'iron', SNOW ? '#f4f8ff' : '#d8d4cc', SNOW ? 0.9 : 0.6, false)
  const gableWood = useSurfaceMaterial('planks', '#cdbba0')
  const fasciaWood = useSurfaceMaterial('planks', tintOf(POST_TRIM))
  // every roof merged per material: three draw calls for the whole town
  const roofGeo = useMemo(() => {
    const parts = roofs.map(buildRoof)
    return {
      tin: mergeGeometries(parts.flatMap((p) => p.tin)),
      gable: mergeGeometries(parts.flatMap((p) => p.gable)),
      fascia: mergeGeometries(parts.flatMap((p) => p.fascia)),
    }
  }, [roofs])
  // the barrel model stands on its collider box's floor, scaled to the box height, each turned a little differently
  const barrelsAt = useMemo<Placement[]>(
    () =>
      TOWN_SOLIDS.filter((s) => s.color === BARREL).map((b, i) => ({
        pos: [b.pos[0], b.pos[1] - b.size[1] / 2, b.pos[2]],
        yaw: (i * 1.7) % (Math.PI * 2),
        scale: b.size[1] / BARREL_H,
      })),
    [],
  )
  // the sand map's cacti stand where the snow map plants its bare oaks
  const cactiAt = useMemo<Placement[]>(
    () => (SNOW ? [] : TOWN_SOLIDS.filter((s) => s.color === CACTUS).map((c, i) => ({ pos: [c.pos[0], 0, c.pos[2]], yaw: (i * 2.39) % (Math.PI * 2), scale: 0.9 + (i % 4) * 0.08 }))),
    [],
  )
  const wagonsAt = useMemo<Placement[]>(() => WAGONS.map(({ x, z, alongX }) => ({ pos: [x, 0, z], yaw: alongX ? Math.PI / 2 : 0, scale: 1 })), [])

  return (
    <group name="decor">
      {[...new Set(boxes.map((b) => b.color))].map((c) => (
        <ColorBatch key={c} color={c} solids={boxes.filter((b) => b.color === c)} decor />
      ))}
      <mesh geometry={roofGeo.tin} material={roofTin} castShadow receiveShadow raycast={noRay} />
      <mesh geometry={roofGeo.gable} material={gableWood} castShadow receiveShadow raycast={noRay} />
      <mesh geometry={roofGeo.fascia} material={fasciaWood} receiveShadow raycast={noRay} />
      <GrimeLayer items={grime} kind={0} map={grimeMap} />
      <GrimeLayer items={grime} kind={1} map={grimeMap} />
      {signs.map((s) => (
        <SignBoard key={`${s.text} ${s.pos.join()}`} sign={s} />
      ))}
      <PropSet url={BARREL_MODEL} at={barrelsAt} />
      <PostSet posts={posts} />
      <StairSet boards={stairBoards} />
      <WindWheel />
      <KitSet pieces={pieces} />
      <Doors doors={doors} material={doorWood} />
      <LeanSet leans={leans} material={iron} />
      {/* snow lying on the porch roofs, and icicles from their edges and the eaves */}
      {SNOW && <LeanSet leans={leans.map((l) => ({ ...l, pos: [l.pos[0], l.pos[1] + 0.09, l.pos[2]], len: l.len - 0.08, depth: l.depth - 0.12 }))} material={roofTin} />}
      {SNOW && <Icicles leans={leans} />}
      {SNOW && <FacadeSet pieces={facade} />}
      <PaneSet panes={panes} />
      <LampSet lamps={lamps} />
      <GroundScatter />
      {WAGON_MODELS.map((url, k) => (
        <PropSet key={url} url={url} at={wagonsAt.filter((_, i) => i % WAGON_MODELS.length === k)} />
      ))}
      {!SNOW && CACTI.map((url, k) => <PropSet key={url} url={url} at={cactiAt.filter((_, i) => i % CACTI.length === k)} />)}
    </group>
  )
}

useGLTF.preload(POST_MODEL)
useGLTF.preload(OPENINGS_MODEL)
