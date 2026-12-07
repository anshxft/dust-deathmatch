import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FX_LAYER } from './hitscan'
import { glow, soft, type Pool } from './particles'

/** Soft lumpy puff: a few overlapping radial blobs, so smoke doesn't read as perfect circles. */
function puffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const blob = (x: number, y: number, rad: number, a: number) => {
      const grad = g.createRadialGradient(x, y, 0, x, y, rad)
      grad.addColorStop(0, `rgba(255,255,255,${a})`)
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 64, 64)
    }
    blob(32, 32, 30, 0.85)
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      blob(32 + Math.cos(a) * 9, 32 + Math.sin(a) * 9, 14 + (i % 3) * 3, 0.35)
    }
  }
  return new THREE.CanvasTexture(c)
}

const VERT = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iColor;
  attribute vec2 iSizeRot;
  varying vec4 vColor;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vColor = iColor;
    float c = cos(iSizeRot.y);
    float s = sin(iSizeRot.y);
    vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iSizeRot.x;
    vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
    mvPosition.xy += p; // camera-facing quad
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
const FRAG = /* glsl */ `
  uniform sampler2D map;
  varying vec4 vColor;
  varying vec2 vUv;
  #include <fog_pars_fragment>
  void main() {
    float a = texture2D(map, vUv).a * vColor.a;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor.rgb, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

type Draw = { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; pos: Float32Array; col: Float32Array; sr: Float32Array }

function makeDraw(pool: Pool, map: THREE.Texture, additive: boolean): Draw {
  const geo = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  geo.index = quad.index
  geo.setAttribute('position', quad.attributes.position)
  geo.setAttribute('uv', quad.attributes.uv)
  const pos = new Float32Array(pool.cap * 3)
  const col = new Float32Array(pool.cap * 4)
  const sr = new Float32Array(pool.cap * 2)
  for (const [name, arr, n] of [['iPos', pos, 3], ['iColor', col, 4], ['iSizeRot', sr, 2]] as const) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage))
  }
  geo.instanceCount = 0
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    // additive glow skips fog: fog would add the storm colour on top of the fire
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
    fog: !additive,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  mat.uniforms.map.value = map
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.layers.set(FX_LAYER)
  mesh.renderOrder = additive ? 3 : 2
  mesh.raycast = () => {}
  return { mesh, geo, pos, col, sr }
}

/** Copy live particles into the instance buffers: eased growth, colour fade, fade-in / fade-out alpha. */
function upload(pool: Pool, d: Draw, fadeIn: number): void {
  let n = 0
  for (let i = 0; i < pool.cap; i += 1) {
    const t = i * 4
    const age = pool.time[t]
    const life = pool.time[t + 1]
    if (age >= life) continue
    const u = age / life
    const ease = 1 - (1 - u) * (1 - u)
    const c = i * 6
    d.pos.set(pool.pos.subarray(i * 3, i * 3 + 3), n * 3)
    d.col[n * 4] = pool.col[c] + (pool.col[c + 3] - pool.col[c]) * u
    d.col[n * 4 + 1] = pool.col[c + 1] + (pool.col[c + 4] - pool.col[c + 1]) * u
    d.col[n * 4 + 2] = pool.col[c + 2] + (pool.col[c + 5] - pool.col[c + 2]) * u
    d.col[n * 4 + 3] = pool.shape[t + 2] * Math.min(1, u / fadeIn) * (1 - u)
    d.sr[n * 2] = pool.shape[t] + (pool.shape[t + 1] - pool.shape[t]) * ease
    d.sr[n * 2 + 1] = pool.shape[t + 3] + age * 0.3
    n += 1
  }
  d.geo.instanceCount = n
  if (n === 0) return
  for (const name of ['iPos', 'iColor', 'iSizeRot']) {
    const a = d.geo.getAttribute(name) as THREE.InstancedBufferAttribute
    a.clearUpdateRanges()
    a.addUpdateRange(0, n * a.itemSize)
    a.needsUpdate = true
  }
}

/** Draws the shared particle pools (see particles.ts): two draw calls for every effect in the match. */
export function ParticleLayer() {
  const { scene } = useThree()
  const draws = useMemo(() => {
    const map = puffTexture()
    return { glow: makeDraw(glow, map, true), soft: makeDraw(soft, map, false) }
  }, [])
  useEffect(() => {
    scene.add(draws.glow.mesh, draws.soft.mesh)
    return () => {
      scene.remove(draws.glow.mesh, draws.soft.mesh)
    }
  }, [scene, draws])
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20)
    glow.step(dt)
    soft.step(dt)
    upload(glow, draws.glow, 0.02)
    upload(soft, draws.soft, 0.12)
  })
  return null
}
