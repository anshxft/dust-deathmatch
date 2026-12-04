import { useMemo } from 'react'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { detectQuality } from '../scene/atmosphereConfig'

export type Surface = 'planks' | 'plaster' | 'sand' | 'gravel' | 'rock' | 'iron' | 'floor' | 'metal' | 'brick' | 'lumber'

const FILES: Record<Surface, string> = {
  planks: 'kit_siding', // lap siding modelled and baked in Blender (scripts/blender/building_kit.py)
  plaster: 'plastered_wall',
  sand: 'sand_01',
  gravel: 'gravelly_sand',
  rock: 'red_laterite_soil_stones',
  iron: 'kit_tin', // corrugated roofing modelled and baked in Blender (building_kit.py --tin)
  floor: 'wood_floor',
  metal: 'rusty_metal_02',
  brick: 'kit_brick', // building_kit.py --brick
  lumber: 'kit_lumber', // fresh-sawn pine, building_kit.py --lumber
}

/** World metres covered by one texture tile. */
const TILE_M: Record<Surface, number> = { planks: 2, plaster: 3, sand: 4, gravel: 3, rock: 4, iron: 2, floor: 2, metal: 1.5, brick: 1, lumber: 1 }
/** Weaker GPUs (start-up quality below high) skip the normal and roughness/AO maps: one texture read a pixel, not three. */
export const LOW_QUALITY = detectQuality() !== 'high'
/** Surfaces whose ARM map carries real metalness (blue channel). */
const METALS = new Set<Surface>(['metal', 'iron'])

/**
 * Box-projected world UVs: each face samples the texture by its world position along the two axes
 * it spans, so stretched instanced boxes keep a constant texel density. Normal maps work because
 * three builds the tangent frame from screen-space derivatives of these UVs.
 */
function applyBoxUv(mat: THREE.MeshStandardMaterial, tile: number) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTile = { value: 1 / tile }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTile;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        mat4 boxM = modelMatrix;
        #ifdef USE_INSTANCING
          boxM = modelMatrix * instanceMatrix;
        #endif
        vec3 boxP = (boxM * vec4(position, 1.0)).xyz;
        vec3 boxN = abs(normalize(mat3(boxM) * normal));
        vec2 boxUv = boxN.x > boxN.y && boxN.x > boxN.z ? boxP.zy : (boxN.y > boxN.z ? boxP.xz : boxP.xy);
        boxUv *= uTile;
        #ifdef USE_MAP
          vMapUv = boxUv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = boxUv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = boxUv;
        #endif
        #ifdef USE_AOMAP
          vAoMapUv = boxUv;
        #endif`,
      )
  }
  mat.customProgramCacheKey = () => `boxuv-${tile}`
}

/**
 * Textured surface. With `boxUv` (default) the texture is projected from world position, so any box keeps a constant
 * texel density; without it the geometry's own UVs are used, in tiles (a roof's corrugations must run down its slope).
 */
export function useSurfaceMaterial(surface: Surface, tint = '#ffffff', roughness = 0.95, boxUv = true): THREE.MeshStandardMaterial {
  const base = `/textures/${FILES[surface]}`
  // ARM = Poly Haven packed map: R ambient occlusion, G roughness (B metal, unused)
  const [diff, nor, arm] = useTexture([`${base}_diff.jpg`, `${base}_nor.jpg`, `${base}_arm.jpg`])
  return useMemo(() => {
    for (const t of [diff, nor, arm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = LOW_QUALITY ? 1 : 8
    }
    diff.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshStandardMaterial({
      map: diff,
      normalMap: LOW_QUALITY ? null : nor,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: LOW_QUALITY ? null : arm,
      aoMap: LOW_QUALITY ? null : arm,
      aoMapIntensity: 0.8,
      // ARM's blue channel is metalness, which three reads from the B of metalnessMap
      metalnessMap: METALS.has(surface) && !LOW_QUALITY ? arm : null,
      metalness: METALS.has(surface) ? (LOW_QUALITY ? 0.5 : 1) : 0,
      color: tint,
      roughness,
    })
    if (boxUv) applyBoxUv(mat, TILE_M[surface])
    return mat
  }, [diff, nor, arm, surface, tint, roughness, boxUv])
}

/** Which texture a grey-box colour gets. Unknown colours fall back to planks. */
export function surfaceFor(color: string): Surface {
  const c = color.toLowerCase()
  if (c === '#c4a27a') return 'plaster'
  if (c === '#8e7a64') return 'rock'
  if (c === '#9a8670' || c === '#7d6a52' || c === '#8c7a62') return 'floor'
  if (c === '#4a4038') return 'iron'
  if (c === '#3a3632') return 'metal' // stoves, safes, jail bars (interiors.ts)
  if (c === '#6e5c48' || c === '#4f4740') return 'gravel' // wheel ruts (street.ts)
  if (c === '#8a5a44') return 'brick' // chimneys (detail.ts)
  if (c === '#d4b48a') return 'lumber'
  if (c === '#6b737b' || c === '#5d646b' || c === '#8d959c' || c === '#d1a93a' || c === '#b9bec2') return 'iron' // oil works galvanised steel (landmarks.ts)
  return 'planks'
}
