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

vec4 tri(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
}
// triplanar normal map, UDN blend (Ben Golus, "Normal Mapping for a Triplanar Shader")
vec3 triNormal(sampler2D t, vec3 p, vec3 w, vec3 n) {
  vec3 tx = texture2D(t, p.zy).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(t, p.xz).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(t, p.xy).xyz * 2.0 - 1.0;
  tx.xy *= rockNormalScale; ty.xy *= rockNormalScale; tz.xy *= rockNormalScale;
  tx = vec3(tx.xy + n.zy, n.x);
  ty = vec3(ty.xy + n.xz, n.y);
  tz = vec3(tz.xy + n.xy, n.z);
  return normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
}
`

// after color_fragment: albedo, ARM and the perturbed world normal from the three sets
const FRAG_ALBEDO = /* glsl */ `
{
  vec3 n = normalize(vRockN);
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z);
  float cliff = smoothstep(0.32, 0.62, 1.0 - n.y);
  float cave = smoothstep(0.55, 0.9, vOccl);
  vec3 p0 = vRockP / rockTile.x, p1 = vRockP / rockTile.y, p2 = vRockP / rockTile.z;
  vec4 a = mix(mix(tri(rockDiff[1], p1, w), tri(rockDiff[0], p0, w), cliff), tri(rockDiff[2], p2, w), cave);
  diffuseColor.rgb *= a.rgb * mix(1.0, 0.7, vOccl);
  rockArmSample = mix(mix(tri(rockArm[1], p1, w), tri(rockArm[0], p0, w), cliff), tri(rockArm[2], p2, w), cave);
  #ifdef ROCK_NORMALS
    vec3 nw = normalize(mix(mix(triNormal(rockNor[1], p1, w, n), triNormal(rockNor[0], p0, w, n), cliff), triNormal(rockNor[2], p2, w, n), cave));
  #else
    vec3 nw = n;
  #endif
  rockN = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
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
