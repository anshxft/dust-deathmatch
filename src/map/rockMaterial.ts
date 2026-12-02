import { useMemo } from 'react'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { LOW_QUALITY } from './materials'

/**
 * The mesa's rock: three real scanned surfaces (Poly Haven, CC0) blended by triplanar projection, so no slope
 * stretches them -
 *   cliff  `cliff_side`               layered sandstone, on steep faces
 *   scree  `red_laterite_soil_stones` red stony ground, on the talus and the caprock
 *   cave   `rock_face_03`             hewn rock, wherever the rock overhangs (tunnels, the cavern)
 * The mesh's baked vertex colour (strata beds, desert varnish) tints it, and its `_occl` attribute (share of sky
 * the rock blocks, mesa.py) picks the cave rock and dims the ambient light underground.
 */

const SETS = ['cliff_side', 'red_laterite_soil_stones', 'rock_face_03'] as const
/** World metres per texture tile, per set. */
const TILE = [7, 3, 3.5]

const VERT_HEAD = /* glsl */ `
attribute float _occl;
varying vec3 vRockP;
varying vec3 vRockN;
varying float vOccl;
`
const VERT_BODY = /* glsl */ `
vRockP = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRockN = normalize(mat3(modelMatrix) * objectNormal);
vOccl = _occl;
`

const FRAG_HEAD = /* glsl */ `
varying vec3 vRockP;
varying vec3 vRockN;
varying float vOccl;
uniform sampler2D rockDiff[3];
uniform sampler2D rockNor[3];
uniform sampler2D rockArm[3];
uniform vec3 rockTile;
uniform float rockNormalScale;
vec3 rockN;
vec4 rockArmSample;
float rockAO;

// Only the projections and rock sets that actually show at a pixel are sampled (weights under ~3% are dropped and
// the rest renormalised): typically one set on one or two axes, ~6 fetches instead of 36. Texture gradients come
// from derivatives taken outside the branches (textureGrad), so mip selection stays right inside them.
vec3 dPx;
vec3 dPy;

vec4 triAlbedo(sampler2D t, vec3 p, vec3 w, float tile) {
  vec4 c = vec4(0.0);
  if (w.x > 0.0) c += textureGrad(t, p.zy, dPx.zy / tile, dPy.zy / tile) * w.x;
  if (w.y > 0.0) c += textureGrad(t, p.xz, dPx.xz / tile, dPy.xz / tile) * w.y;
  if (w.z > 0.0) c += textureGrad(t, p.xy, dPx.xy / tile, dPy.xy / tile) * w.z;
  return c;
}
// triplanar normal map, UDN blend (Ben Golus, "Normal Mapping for a Triplanar Shader"), as a world-space offset
vec3 triNormal(sampler2D t, vec3 p, vec3 w, vec3 n, float tile) {
  vec3 o = vec3(0.0);
  if (w.x > 0.0) { vec2 s = (textureGrad(t, p.zy, dPx.zy / tile, dPy.zy / tile).xy * 2.0 - 1.0) * rockNormalScale; o += vec3(0.0, s.y, s.x) * w.x; }
  if (w.y > 0.0) { vec2 s = (textureGrad(t, p.xz, dPx.xz / tile, dPy.xz / tile).xy * 2.0 - 1.0) * rockNormalScale; o += vec3(s.x, 0.0, s.y) * w.y; }
  if (w.z > 0.0) { vec2 s = (textureGrad(t, p.xy, dPx.xy / tile, dPy.xy / tile).xy * 2.0 - 1.0) * rockNormalScale; o += vec3(s.x, s.y, 0.0) * w.z; }
  return o;
}
vec3 dropSmall(vec3 w) {
  w = max(w - 0.03, 0.0);
  return w / max(w.x + w.y + w.z, 1e-4);
}
`

// after color_fragment: albedo, ARM and the perturbed world normal from the three sets
const FRAG_ALBEDO = /* glsl */ `
{
  dPx = dFdx(vRockP);
  dPy = dFdy(vRockP);
  vec3 n = normalize(vRockN);
  vec3 w = dropSmall(pow(abs(n), vec3(6.0)));
  float cliff = smoothstep(0.32, 0.62, 1.0 - n.y);
  float cave = smoothstep(0.55, 0.9, vOccl);
  // set weights: scree, cliff, cave
  vec3 s = dropSmall(vec3((1.0 - cliff) * (1.0 - cave), cliff * (1.0 - cave), cave));
  vec4 a = vec4(0.0);
  vec3 off = vec3(0.0);
  if (s.x > 0.0) { a += triAlbedo(rockDiff[1], vRockP / rockTile.y, w, rockTile.y) * s.x; }
  if (s.y > 0.0) { a += triAlbedo(rockDiff[0], vRockP / rockTile.x, w, rockTile.x) * s.y; }
  if (s.z > 0.0) { a += triAlbedo(rockDiff[2], vRockP / rockTile.z, w, rockTile.z) * s.z; }
  #ifdef ROCK_NORMALS
    if (s.x > 0.0) off += triNormal(rockNor[1], vRockP / rockTile.y, w, n, rockTile.y) * s.x;
    if (s.y > 0.0) off += triNormal(rockNor[0], vRockP / rockTile.x, w, n, rockTile.x) * s.y;
    if (s.z > 0.0) off += triNormal(rockNor[2], vRockP / rockTile.z, w, n, rockTile.z) * s.z;
  #endif
  diffuseColor.rgb *= a.rgb * mix(1.0, 0.7, vOccl);
  // roughness and AO from the dominant set only, on the dominant axis
  vec3 pd = s.z >= max(s.x, s.y) ? vRockP / rockTile.z : (s.y >= s.x ? vRockP / rockTile.x : vRockP / rockTile.y);
  vec2 uv = w.y >= max(w.x, w.z) ? pd.xz : (w.x >= w.z ? pd.zy : pd.xy);
  rockArmSample = s.z >= max(s.x, s.y) ? texture2D(rockArm[2], uv) : (s.y >= s.x ? texture2D(rockArm[0], uv) : texture2D(rockArm[1], uv));
  rockN = normalize((viewMatrix * vec4(normalize(n + off), 0.0)).xyz);
  rockAO = mix(1.0, rockArmSample.r, 0.85) * (1.0 - 0.75 * vOccl);
}
`

function patch(mat: THREE.MeshStandardMaterial, textures: { diff: THREE.Texture[]; nor: THREE.Texture[]; arm: THREE.Texture[] }) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.rockDiff = { value: textures.diff }
    shader.uniforms.rockNor = { value: textures.nor }
    shader.uniforms.rockArm = { value: textures.arm }
    shader.uniforms.rockTile = { value: new THREE.Vector3(...TILE) }
    shader.uniforms.rockNormalScale = { value: 1.0 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`)
    shader.fragmentShader = (LOW_QUALITY ? '' : '#define ROCK_NORMALS\n') + shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_ALBEDO}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(rockArmSample.g, 0.35, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = rockN;')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= rockAO;\nreflectedLight.indirectSpecular *= rockAO;')
  }
  mat.customProgramCacheKey = () => `mesa-rock-${LOW_QUALITY ? 'lo' : 'hi'}`
}

/** The mesa's rock material (shared by the butte and its boulders). */
export function useRockMaterial(): THREE.MeshStandardMaterial {
  const urls = SETS.flatMap((s) => [`/textures/${s}_diff.jpg`, `/textures/${s}_nor.jpg`, `/textures/${s}_arm.jpg`])
  const loaded = useTexture(urls)
  return useMemo(() => {
    for (const t of loaded) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = LOW_QUALITY ? 1 : 8
    }
    const pick = (k: number) => SETS.map((_, i) => loaded[i * 3 + k])
    const diff = pick(0)
    for (const t of diff) t.colorSpace = THREE.SRGBColorSpace
    // vertex colours carry the strata (mesa.py), around 0.5-0.9: lift the base so the textures keep their value
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, color: new THREE.Color(1.3, 1.3, 1.3) })
    patch(mat, { diff, nor: pick(1), arm: pick(2) })
    return mat
  }, [loaded])
}
