import { useLayoutEffect, useMemo, useRef } from 'react'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { HIDDEN, type Solid } from './building'
import { CACTUS, TOWN_BARRIERS, TOWN_BOUNDS, TOWN_SOLIDS } from './town'
import { DECOR_SOLIDS } from './decorSolids'
import { roadAlpha } from './road'
import { TownDetail, BARREL, isCrate, isTrough, isWagon, isWell } from './TownDetail'
import { surfaceFor, useSurfaceMaterial } from './materials'
import { isPenetrable } from '../weapons/wallbang'
import { terrainHeight } from './terrain'
import { isBale } from './barn'
import { isIronFence, isWoodFence } from './fences'
import { DrawDistance } from './DrawDistance'
import { isSandbagWall, Sandbags } from './Sandbags'
import { Forest } from './Forest'
import { SnowPiles } from './SnowPiles'
import { dressSnow, snowTexture } from './snowGround'
import { Modern } from './Modern'
import { SNOW } from './theme'

const GROUND_SIZE = 900
const GROUND_SEGS = 150

const unitBox = new THREE.BoxGeometry(1, 1, 1)

/** All solids of one colour drawn as a single instanced mesh (one draw call per colour). */
/** Decoration batches cast shadows only if some piece is at least this big (m). */
const SHADOW_MIN_M = 2.5

export function ColorBatch({ color, solids, decor = false, facade = false }: { color: string; solids: Solid[]; decor?: boolean; facade?: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  // lighten the grey-box colour so it tints the texture instead of darkening it
  // small decoration (bottles, rails, bars, furniture) never shows a shadow worth a second draw in the shadow map
  const castsShadow = useMemo(() => !decor || solids.some((s) => Math.max(...s.size) >= SHADOW_MIN_M), [decor, solids])
  const tint = useMemo(() => '#' + new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.55).getHexString(), [color])
  const material = useSurfaceMaterial(facade ? 'facade' : surfaceFor(color), tint)
  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const mat = new THREE.Matrix4()
    solids.forEach((s, i) => {
      mat.compose(new THREE.Vector3(...s.pos), new THREE.Quaternion(), new THREE.Vector3(...s.size))
      m.setMatrixAt(i, mat)
      // per-piece shade so neighbouring houses don't read as one copy-pasted colour
      const h = Math.sin(Math.round(s.pos[0] / 11) * 12.9898 + Math.round(s.pos[2] / 11) * 78.233) * 43758.5453
      const v = 0.84 + (h - Math.floor(h)) * 0.24
      // cold light adds a touch of blue; the desert varies warm
      m.setColorAt(i, SNOW ? new THREE.Color(v * 0.94, v * 0.98, v) : new THREE.Color(v, v * (0.97 + (h * 7 - Math.floor(h * 7)) * 0.05), v * 0.95))
    })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingBox()
    m.computeBoundingSphere()
    // decorations have no colliders, so they must not stop bullets or bot sight either
    if (decor) m.raycast = () => {}
    else {
      m.userData.penetrable = solids.map(isPenetrable)
      m.userData.surface = surfaceFor(color) // bullet impacts pick dust / splinters / sparks from it
    }
  }, [solids, decor, color])
  return (
    <instancedMesh ref={mesh} args={[unitBox, material, solids.length]} castShadow={castsShadow} receiveShadow />
  )
}

const ROAD_W = 16

/** Snow map: thin plastered walls wear the apartment pack's terracotta plaster; cover blocks and trim keep their own. */
const isFacadeWall = (s: Solid) => SNOW && surfaceFor(s.color) === 'plaster' && Math.min(s.size[0], s.size[2]) <= 0.5

/** The ground's own sand texture (same world UVs, so the grain runs straight through) with a feathered alpha mask. */
function useRoadMaterial(): THREE.MeshStandardMaterial {
  const mat = useSurfaceMaterial(SNOW ? 'slush' : 'sand', SNOW ? '#d6d6d6' : '#b89670', 1)
  return useMemo(() => {
    const [w, h] = [64, 1024]
    const data = new Uint8Array(w * h * 4)
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data.fill(Math.round(255 * roadAlpha(x / (w - 1), y / (h - 1))), (y * w + x) * 4, (y * w + x) * 4 + 4)
    const mask = new THREE.DataTexture(data, w, h)
    mask.magFilter = mask.minFilter = THREE.LinearFilter
    mask.needsUpdate = true
    mat.alphaMap = mask
    mat.transparent = true
    mat.depthWrite = false
    return mat
  }, [mat])
}

export function TownMap() {
  const sand = useSurfaceMaterial(SNOW ? 'snow' : 'sand', SNOW ? '#ffffff' : '#e8d2b0', 1)
  const road = useRoadMaterial()
  // snow map: drifts, paths, tracks, dirt and glitter on the ground and the street
  useMemo(() => {
    if (!SNOW) return
    const tex = snowTexture()
    for (const m of [sand, road]) dressSnow(m, tex)
  }, [sand, road])
  const batches = useMemo(() => {
    const byLook = new Map<string, { color: string; facade: boolean; list: Solid[] }>()
    // barrels, cacti and wagons render as models in TownDetail; their box colliders stay
    TOWN_SOLIDS.filter((s) => s.color !== HIDDEN && !isBale(s) && !isWoodFence(s) && !isIronFence(s) && s.color !== BARREL && s.color !== CACTUS && !isWagon(s) && !isCrate(s) && !isTrough(s) && !isWell(s) && !isSandbagWall(s)).forEach((s) => {
      const facade = isFacadeWall(s)
      const key = `${s.color}${facade ? ' wall' : ''}`
      byLook.set(key, { color: s.color, facade, list: [...(byLook.get(key)?.list ?? []), s] })
    })
    // one batch per look: boxes are 12 triangles, so splitting them by map chunk would only add draw calls
    return [...byLook.entries()]
  }, [])
  // ground runs well into the dust storm so its floor never ends in view
  const spanX = TOWN_BOUNDS.maxX - TOWN_BOUNDS.minX + 600
  const spanZ = TOWN_BOUNDS.maxZ - TOWN_BOUNDS.minZ + 600
  // one ground mesh: flat town, dunes past the edge, hills on the horizon (the collider stays a flat box)
  const groundGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEGS, GROUND_SEGS).rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i += 1) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)))
    g.computeVertexNormals()
    // every bullet and bot sight line raycasts the ground: a BVH makes that ~log(n) instead of 45k triangle tests
    g.computeBoundsTree()
    return g
  }, [])

  return (
    <group name="world">
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[spanX / 2, 0.5, spanZ / 2]} position={[0, -0.5, 0]} />
        {TOWN_SOLIDS.map((s, i) => (
          <CuboidCollider key={i} args={[s.size[0] / 2, s.size[1] / 2, s.size[2] / 2]} position={s.pos} />
        ))}
        {DECOR_SOLIDS.map((s, i) => (
          <CuboidCollider key={`d${i}`} args={[s.size[0] / 2, s.size[1] / 2, s.size[2] / 2]} position={s.pos} />
        ))}
        {TOWN_BARRIERS.map((s, i) => (
          <CuboidCollider key={`b${i}`} args={[s.size[0] / 2, s.size[1] / 2, s.size[2] / 2]} position={s.pos} />
        ))}
      </RigidBody>
      <mesh geometry={groundGeo} receiveShadow name="ground">
        <primitive object={sand} attach="material" />
      </mesh>
      {/* the street: the same sand packed darker, fading out at ragged edges */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[ROAD_W, TOWN_BOUNDS.maxZ - TOWN_BOUNDS.minZ]} />
        <primitive object={road} attach="material" />
      </mesh>
      {batches.map(([key, { color, facade, list }]) => (
        <ColorBatch key={key} color={color} solids={list} facade={facade} />
      ))}
      {TOWN_SOLIDS.filter(isSandbagWall).map((s) => (
        <Sandbags key={s.pos.join()} solid={s} />
      ))}
      <TownDetail />
      {SNOW && <Forest />}
      {SNOW && <SnowPiles />}
      {SNOW && <Modern />}
      <DrawDistance />
    </group>
  )
}
