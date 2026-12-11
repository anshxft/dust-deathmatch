import * as THREE from 'three'
import { DEPOT } from './compound'
import { LANDMARKS, DISTRICT_BUILDINGS, TOWN_BOUNDS, TOWN_BUILDINGS, TOWN_SPAWNS } from './town'

/**
 * What lies on the snow: drifts and dips, packed paths, wagon ruts, footprints and dirt patches, baked once into one
 * small texture over the play area and read by the ground shader. Visual only: the ground stays flat to walk on.
 * Channels: R, G = surface slope along x and z (128 is flat), B = packed snow, A = dirt showing through.
 */
const SIZE = 1024
const SPAN = TOWN_BOUNDS.maxX - TOWN_BOUNDS.minX
const PX = SPAN / SIZE // metres per texel
/** Slope that fills a whole channel step: bigger flattens the relief. */
const MAX_SLOPE = 0.9

export const FOOTPRINTS = [...TOWN_BUILDINGS.map((b) => b.def), ...DISTRICT_BUILDINGS, ...LANDMARKS.buildings, DEPOT].map((d) => ({ x: d.x, z: d.z, hw: d.w / 2, hd: d.d / 2 }))

export function rng(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const hash = (x: number, z: number) => {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return h - Math.floor(h)
}
function noise(x: number, z: number): number {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const u = (x - xi) * (x - xi) * (3 - 2 * (x - xi))
  const v = (z - zi) * (z - zi) * (3 - 2 * (z - zi))
  const a = hash(xi, zi)
  const b = hash(xi + 1, zi)
  const c = hash(xi, zi + 1)
  const d = hash(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

export function bakeSnowGround(): Uint8Array {
  const height = new Float32Array(SIZE * SIZE) // metres
  const packed = new Float32Array(SIZE * SIZE) // 0..1
  const r = rng(303)

  // wind drifts: long soft mounds, stretched along x
  for (let j = 0; j < SIZE; j += 1) {
    for (let i = 0; i < SIZE; i += 1) {
      const x = i * PX
      const z = j * PX
      height[j * SIZE + i] = noise(x * 0.16, z * 0.34) * 0.34 + noise(x * 0.55, z * 0.8) * 0.09 + noise(x * 2.3, z * 2.3) * 0.018
    }
  }

  /** Press a round mark into the snow at world (x, z): flattens drifts towards `level` and packs it. */
  const stamp = (x: number, z: number, radius: number, level: number, pack: number, strength: number) => {
    const ci = (x - TOWN_BOUNDS.minX) / PX
    const cj = (z - TOWN_BOUNDS.minZ) / PX
    const n = Math.ceil(radius / PX)
    for (let j = Math.max(0, Math.floor(cj) - n); j <= Math.min(SIZE - 1, Math.ceil(cj) + n); j += 1) {
      for (let i = Math.max(0, Math.floor(ci) - n); i <= Math.min(SIZE - 1, Math.ceil(ci) + n); i += 1) {
        const t = 1 - Math.hypot(i - ci, j - cj) / (radius / PX)
        if (t <= 0) continue
        const k = Math.min(1, t * 2.2)
        const at = j * SIZE + i
        height[at] = Math.min(height[at], height[at] + (level - height[at]) * k * strength)
        packed[at] = Math.max(packed[at], pack * k)
      }
    }
  }
  /** Walk a wobbly line from a to b, calling `at` every `step` metres with the point and the direction. */
  const along = (ax: number, az: number, bx: number, bz: number, step: number, at: (x: number, z: number, dx: number, dz: number, n: number) => void) => {
    const len = Math.hypot(bx - ax, bz - az) || 1
    const dx = (bx - ax) / len
    const dz = (bz - az) / len
    for (let n = 0; n * step <= len; n += 1) {
      const s = n * step
      const wobble = (noise(s * 0.12, ax) - 0.5) * 2.4
      at(ax + dx * s - dz * wobble, az + dz * s + dx * wobble, dx, dz, n)
    }
  }

  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  // trodden paths: from every spawn to the main street
  const paths = TOWN_SPAWNS.map((s) => [s.pos[0], s.pos[2], 0, s.pos[2] + (r() - 0.5) * 24] as const)
  for (const [ax, az, bx, bz] of paths) along(ax, az, bx, bz, 0.35, (x, z) => stamp(x, z, 1.1, 0.12, 0.5, 0.8))
  // wagon ruts: two pairs down the main street and one pair across
  for (const [ax, az, bx, bz] of [[-2.2, minZ, -2.2, maxZ], [2.6, maxZ, 2.6, minZ], [minX, 4, maxX, 4]] as const) {
    along(ax, az, bx, bz, 0.18, (x, z, dx, dz) => {
      stamp(x, z, 1.7, 0.18, 0.35, 0.35)
      for (const side of [-0.75, 0.75]) stamp(x - dz * side, z + dx * side, 0.26, 0.04, 0.95, 0.9)
    })
  }
  // footprints: left, right, left along the paths and a few wanderers
  const walks = [
    ...paths,
    ...Array.from({ length: 60 }, () => {
      const x = minX + r() * SPAN
      const z = minZ + r() * SPAN
      return [x, z, x + (r() - 0.5) * 30, z + (r() - 0.5) * 30] as const
    }),
  ]
  for (const [ax, az, bx, bz] of walks) {
    along(ax + 0.4, az + 0.4, bx, bz, 0.62, (x, z, dx, dz, n) => {
      const side = n % 2 ? 0.17 : -0.17
      for (const toe of [0, 0.13]) stamp(x - dz * side + dx * toe, z + dx * side + dz * toe, 0.25, -0.02, 1, 0.9)
    })
  }

  const data = new Uint8Array(SIZE * SIZE * 4)
  const slope = (d: number) => Math.round(128 + 127 * Math.max(-1, Math.min(1, d / MAX_SLOPE)))
  for (let j = 0; j < SIZE; j += 1) {
    for (let i = 0; i < SIZE; i += 1) {
      const at = j * SIZE + i
      // the rim stays flat and clean: the texture clamps, so it would smear to the horizon
      const edge = i < 2 || j < 2 || i > SIZE - 3 || j > SIZE - 3
      const dx = edge ? 0 : (height[at + 1] - height[at - 1]) / (2 * PX)
      const dz = edge ? 0 : (height[at + SIZE] - height[at - SIZE]) / (2 * PX)
      const x = i * PX
      const z = j * PX
      const dirt = edge ? 0 : Math.max(0, Math.min(1, (noise(x * 0.11 + 40, z * 0.11) * 0.7 + noise(x * 0.9, z * 0.9) * 0.3 + packed[at] * 0.16 - 0.63) * 7))
      data.set([slope(dx), slope(dz), edge ? 0 : Math.round(packed[at] * 255), Math.round(dirt * 255)], at * 4)
    }
  }
  return data
}

/** Teach a ground material to read the baked detail, and to glitter where the snow is untouched. */
export function dressSnow(mat: THREE.MeshStandardMaterial, tex: THREE.DataTexture) {
  if (mat.userData.snow) return // React runs the caller twice in development: patching twice breaks the shader
  mat.userData.snow = true
  const before = mat.onBeforeCompile
  const key = mat.customProgramCacheKey()
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer)
    shader.uniforms.uSnowMap = { value: tex }
    shader.vertexShader = 'varying vec3 vSnowW;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vSnowW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader =
      'varying vec3 vSnowW;\nuniform sampler2D uSnowMap;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  vec4 snowD = texture2D(uSnowMap, (vSnowW.xz - vec2(${TOWN_BOUNDS.minX.toFixed(1)}, ${TOWN_BOUNDS.minZ.toFixed(1)})) / ${SPAN.toFixed(1)});
  vec2 snowSlope = (snowD.rg * 255.0 - 128.0) / 127.0 * ${MAX_SLOPE.toFixed(2)};
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.58, 0.72), snowD.b);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.095, 0.065) * (0.6 + diffuseColor.g), snowD.a * 0.85);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(-snowSlope.x, 0.0, -snowSlope.y, 0.0)).xyz);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  {
    // glitter: a few 2 cm flakes catch the light, which ones depends on where you look from
    vec2 cell = floor(vSnowW.xz * 45.0);
    float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    float twinkle = fract(h * 91.7 + dot(normalize(vViewPosition), vec3(11.0, 7.0, 5.0)));
    totalEmissiveRadiance += step(0.994, h) * step(0.8, twinkle) * (1.0 - snowD.b) * (1.0 - snowD.a) * smoothstep(22.0, 4.0, length(vViewPosition)) * vec3(1.6, 1.8, 2.2);
  }`,
        )
  }
  mat.customProgramCacheKey = () => `${key}-snow`
}

let cached: THREE.DataTexture | undefined

/** Baked once: the town re-renders every time one of its models finishes loading, and a bake takes seconds. */
export function snowTexture(): THREE.DataTexture {
  if (cached) return cached
  const tex = new THREE.DataTexture(bakeSnowGround(), SIZE, SIZE)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  cached = tex
  return tex
}
