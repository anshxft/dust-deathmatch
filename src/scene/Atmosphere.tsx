import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { Environment } from '@react-three/drei'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { FX_LAYER } from '../weapons/hitscan'
import { sfx } from '../audio/sfx'
import { gustLevel, isIndoors, weather, windUniforms } from './weather'
import { TOWN_BOUNDS } from '../map/town'
import { QUALITY, stormFogDensity, stormVisibility, wrapAround, type Quality } from './atmosphereConfig'
import { GRADE, patchFogChunks, SKY_HAZE_GLSL, SUN_DIR } from './fogChunks'
import { renderBudget } from './renderBudget'

// height fog + sun-tinted aerial perspective for every material, before anything compiles
patchFogChunks()

const WIND = new THREE.Vector3(3.2, -0.9, 1.1) // m/s, blowing east-south-east
const HAZE = '#cfe0ef'
/** Well inside the camera's 500 m far plane from any viewpoint, since the dome follows the camera. */
const SKY_RADIUS = 400

/**
 * The far country: a snowy mountain range with two ridges of pine forest in front, each paler the farther away. It is
 * painted on the sky (the haze would swallow real geometry that far out), and baked once into a panorama: working it
 * out for every sky pixel every frame cost several milliseconds on an integrated GPU.
 * Panorama: x is the compass angle, y is the view direction's height from FAR_LOW to FAR_LOW + FAR_SPAN.
 */
const FAR_LOW = -0.05
const FAR_SPAN = 0.5
const farFragment = `
uniform vec3 haze;
varying vec2 vUv;
${SKY_HAZE_GLSL}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float skyline(vec2 c, float scale, float seed) {
  return vnoise(c * scale + seed) * 0.62 + vnoise(c * scale * 2.7 + seed) * 0.26 + vnoise(c * scale * 7.3 + seed) * 0.12;
}
vec4 farCountry(vec3 d, vec3 air) {
  vec4 col = vec4(0.0); // premultiplied: alpha is how much of the sky is hidden
  vec2 c = normalize(d.xz);
  float az = atan(c.y, c.x);
  float peak = 0.12 + pow(skyline(c, 3.1, 11.0), 2.0) * 0.4;
  if (d.y < peak) {
    // snow on the upper slopes, bare rock in gullies that run downhill
    float gully = vnoise(vec2(az * 38.0 + vnoise(vec2(az * 11.0, d.y * 24.0)) * 3.0, d.y * 20.0));
    float snow = smoothstep(0.3, 0.62, gully * 0.7 + (d.y / peak - 0.45));
    float lit = 0.5 + 0.5 * smoothstep(0.35, 0.65, vnoise(vec2(az * 17.0 - d.y * 40.0, 3.0)));
    vec3 rock = mix(vec3(0.17, 0.24, 0.36), vec3(0.28, 0.36, 0.48), lit);
    vec3 mountain = mix(rock, mix(vec3(0.55, 0.66, 0.84), vec3(0.98, 0.98, 1.0), lit), snow);
    float edge = smoothstep(peak, peak - 0.003, d.y);
    col = vec4(mix(mountain, air, 0.14 + 0.62 * smoothstep(0.21, 0.08, d.y)), 1.0) * edge;
  }
  for (int k = 0; k < 2; k++) {
    float near = float(k);
    float trees = 150.0 - near * 55.0; // trees per radian round the horizon
    float cell = floor(az * trees);
    float spike = max(0.0, 1.0 - abs(fract(az * trees) - 0.5) * 2.2) * (0.35 + 0.65 * hash(vec2(cell, near)));
    float top = 0.145 - near * 0.045 + skyline(c, 4.0 + near * 2.0, 30.0 + near * 17.0) * 0.075 + spike * (0.014 + near * 0.012);
    if (d.y < top) {
      vec3 pine = mix(vec3(0.17, 0.26, 0.35), vec3(0.07, 0.12, 0.15), near);
      pine = mix(pine, vec3(0.62, 0.71, 0.83), step(0.72, vnoise(vec2(az * 260.0, d.y * 330.0))) * 0.6); // snow caught in the boughs
      col = vec4(mix(pine, air, 0.32 - near * 0.16 + 0.45 * smoothstep(0.1, 0.02, d.y)), 1.0);
    }
  }
  return col;
}
void main() {
  float a = (vUv.x - 0.5) * 6.2831853;
  float y = ${FAR_LOW.toFixed(3)} + vUv.y * ${FAR_SPAN.toFixed(3)};
  float r = sqrt(1.0 - y * y);
  vec3 d = vec3(cos(a) * r, y, sin(a) * r);
  gl_FragColor = farCountry(d, hazeColor(d, haze));
}`

function bakeFarCountry(gl: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(4096, 384, { type: THREE.HalfFloatType, depthBuffer: false })
  target.texture.wrapS = THREE.RepeatWrapping
  const material = new THREE.ShaderMaterial({
    uniforms: { haze: { value: new THREE.Color(HAZE) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: farFragment,
    blending: THREE.NoBlending,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  const before = gl.getRenderTarget()
  gl.setRenderTarget(target)
  gl.render(quad, new THREE.Camera())
  gl.setRenderTarget(before)
  quad.geometry.dispose()
  material.dispose()
  return target
}

const skyVertex = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const skyFragment = `
uniform vec3 haze;
uniform vec3 mid;
uniform vec3 zenith;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float time;
uniform sampler2D far;
varying vec3 vDir;
${SKY_HAZE_GLSL}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int k = 0; k < 5; k++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  // the horizon is the fog's own colour in this direction, so distant land melts into the sky without a seam
  vec3 col = mix(hazeColor(d, haze), mid, smoothstep(0.02, 0.2, h));
  col = mix(col, zenith, smoothstep(0.2, 0.75, h));
  // fair-weather cumulus: puffy white clouds drifting with the wind, bright sunlit tops and soft grey undersides
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.12) * 0.7 + vec2(time * 0.004, time * 0.0015);
    float c = fbm(uv);
    float cover = smoothstep(0.52, 0.78, c) * smoothstep(0.02, 0.16, d.y) * 0.8;
    float shade = smoothstep(0.45, 0.85, fbm(uv + sunDir.xz * 0.12));
    vec3 cloud = mix(vec3(1.05, 1.04, 1.02), vec3(0.66, 0.72, 0.82), shade * 0.7);
    col = mix(col, cloud, cover);
  }
  if (d.y > ${FAR_LOW.toFixed(3)} && d.y < ${(FAR_LOW + FAR_SPAN).toFixed(3)}) {
    vec4 land = texture2D(far, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, (d.y - ${FAR_LOW.toFixed(3)}) / ${FAR_SPAN.toFixed(3)}));
    col = col * (1.0 - land.a) + land.rgb;
  }
  float sun = max(dot(d, sunDir), 0.0);
  // shafts of light fanning out from the sun, slowly shifting
  if (sun > 0.6) {
    vec3 right = normalize(cross(sunDir, vec3(0.0, 1.0, 0.0)));
    float around = atan(dot(d, cross(right, sunDir)), dot(d, right));
    float shaft = smoothstep(0.42, 0.9, vnoise(vec2(around * 7.0 + time * 0.05, 1.0)) * 0.65 + vnoise(vec2(around * 19.0 - time * 0.08, 5.0)) * 0.35);
    col += sunColor * shaft * pow(sun, 7.0) * 0.38;
  }
  col += sunColor * (pow(sun, 3.0) * 0.12 + pow(sun, 12.0) * 0.5 + pow(sun, 90.0) * 0.7 + pow(sun, 700.0) * 0.8);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Clear midday sky: pale blue horizon to deep blue zenith, white cumulus, a bright sun. */
function SkyDome() {
  const gl = useThree((s) => s.gl)
  const far = useMemo(() => bakeFarCountry(gl), [gl])
  useEffect(() => () => far.dispose(), [far])
  const uniforms = useMemo(
    () => ({
      far: { value: far.texture },
      haze: { value: new THREE.Color(HAZE) },
      mid: { value: new THREE.Color('#86b4e4') },
      zenith: { value: new THREE.Color('#2b66b8') },
      sunDir: { value: SUN_DIR.clone() },
      sunColor: { value: new THREE.Color('#fff0d2') },
      time: { value: 0 },
    }),
    [far],
  )
  // the dome rides with the camera: fixed at the town centre, its far side went past the 500 m far plane near the
  // map edge and was clipped, showing a flat polygon of fog colour where you aimed
  const dome = useRef<THREE.Mesh>(null)
  useFrame(({ camera, clock }) => {
    dome.current?.position.copy(camera.position)
    uniforms.time.value = clock.elapsedTime
  })
  return (
    <mesh ref={dome} scale={SKY_RADIUS} frustumCulled={false} renderOrder={-1} onUpdate={(o) => o.layers.set(FX_LAYER)}>
      <sphereGeometry args={[1, 32, 16]} />
      <shaderMaterial side={THREE.BackSide} depthWrite={false} fog={false} uniforms={uniforms} vertexShader={skyVertex} fragmentShader={skyFragment} />
    </mesh>
  )
}

/** The town never moves, so the sun's shadow map is rendered once: until the world has loaded, plus 90 frames. */
/** What the scene is lit and reflected by: steel-blue overhead, pale haze at the horizon, and a bright blue-white
 * floor (the snow bouncing the sky back up), so shadows stay blue and never go black. */
function SkyLight() {
  return (
    <mesh scale={50}>
      <sphereGeometry args={[1, 32, 16]} />
      <shaderMaterial
        side={THREE.BackSide}
        vertexShader="varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
        fragmentShader="varying vec3 vP; void main(){ float h = vP.y; vec3 up = vec3(0.30,0.46,0.72); vec3 hor = vec3(0.80,0.87,0.94); vec3 down = vec3(0.62,0.72,0.86); vec3 c = h > 0.0 ? mix(hor, up, pow(h, 0.55)) : mix(hor, down, pow(-h, 0.5)); gl_FragColor = vec4(c * 1.4, 1.0); }"
      />
    </mesh>
  )
}

const SHADOW_FRAMES = 10

function StaticShadows() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const frames = useRef(0)
  useFrame(() => {
    if (frames.current > SHADOW_FRAMES) return
    // counted once the town has mounted; this all happens behind the loading screen (WorldWarmup)
    if (scene.getObjectByName('world')) frames.current += 1
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
  })
  return null
}

function Lights({ shadowMap }: { shadowMap: number }) {
  const sunPos = SUN_DIR.clone().multiplyScalar(170)
  return (
    <>
      {/* cold blue fill against a pale sun: shadows read blue-grey, and sunlit snow keeps its detail */}
      <hemisphereLight args={['#98bdee', '#c3d3ea', 0.85]} />
      <ambientLight intensity={0.12} color="#d3e2ff" />
      <directionalLight position={sunPos} intensity={4.7} color="#fff1de" castShadow shadow-mapSize={[shadowMap, shadowMap]} shadow-bias={-0.0004} shadow-normalBias={0.03}>
        <orthographicCamera attach="shadow-camera" args={[-125, 125, 125, -125, 1, 360]} />
      </directionalLight>
    </>
  )
}

function makeSoftDot(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 32, 32)
  }
  return new THREE.CanvasTexture(c)
}

const CLOUDS = 22
const CLOUD_HALF = 25

/** Big, faint dust clouds rolling along the ground with the wind. */
const GUST_PUFFS = 12
const GUST_EVERY: [number, number] = [5, 9]
const GUST_LIFE = 7
const GUST_SPEED = 9

/** Every so often a wall of dust rolls down the street with the wind, with a whistle of wind. */
function DustGust() {
  const dot = useMemo(makeSoftDot, [])
  const camera = useThree((s) => s.camera)
  const group = useRef<THREE.Group>(null)
  const gust = useRef({ next: 6, age: -1, origin: new THREE.Vector3(), dir: new THREE.Vector3() })
  const puffs = useMemo(
    () => Array.from({ length: GUST_PUFFS }, () => ({ side: (Math.random() - 0.5) * 30, lag: Math.random() * 8, h: 1 + Math.random() * 4, size: 6 + Math.random() * 8 })),
    [],
  )
  useFrame((state, rawDt) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(rawDt, 1 / 20)
    const t = state.clock.elapsedTime
    const st = gust.current
    if (st.age < 0) {
      g.visible = false
      if (t < st.next) return
      // start upwind of the player so the wall sweeps past them
      st.dir.set(WIND.x, 0, WIND.z).normalize()
      st.origin.copy(camera.position).addScaledVector(st.dir, -40).setY(0)
      st.age = 0
      sfx.play('wind', 0.9)
    }
    st.age += dt
    g.visible = true
    const fade = Math.min(1, st.age / 1.5) * Math.min(1, (GUST_LIFE - st.age) / 2)
    const across = new THREE.Vector3(-st.dir.z, 0, st.dir.x)
    g.children.forEach((c, i) => {
      const p = puffs[i]
      const s = c as THREE.Sprite
      s.position.copy(st.origin).addScaledVector(st.dir, (st.age * GUST_SPEED) - p.lag).addScaledVector(across, p.side).setY(p.h)
      s.material.opacity = 0.24 * Math.max(0, fade)
    })
    if (st.age >= GUST_LIFE) {
      st.age = -1
      st.next = t + GUST_EVERY[0] + Math.random() * (GUST_EVERY[1] - GUST_EVERY[0])
    }
  })
  return (
    <group ref={group} visible={false} onUpdate={(o) => o.traverse((c) => c.layers.set(FX_LAYER))}>
      {puffs.map((p, i) => (
        <sprite key={i} scale={[p.size * 1.6, p.size * 0.7, 1]}>
          <spriteMaterial map={dot} color="#f2f6fb" transparent opacity={0} depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
}

function DustClouds() {
  const dot = useMemo(makeSoftDot, [])
  const camera = useThree((s) => s.camera)
  const sprites = useRef<Array<THREE.Sprite | null>>([])
  const seeds = useMemo(() => Array.from({ length: CLOUDS }, () => ({
    x: (Math.random() - 0.5) * CLOUD_HALF * 2,
    z: (Math.random() - 0.5) * CLOUD_HALF * 2,
    size: 4 + Math.random() * 4,
    h: 0.4 + Math.random() * 1.1,
    k: 0.6 + Math.random() * 0.6,
  })), [])
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20)
    seeds.forEach((c, i) => {
      c.x = wrapAround(c.x + WIND.x * c.k * dt, camera.position.x, CLOUD_HALF)
      c.z = wrapAround(c.z + WIND.z * c.k * dt, camera.position.z, CLOUD_HALF)
      const s = sprites.current[i]
      if (s) s.position.set(c.x, c.h, c.z)
    })
  })
  return (
    <group onUpdate={(o) => o.traverse((c) => c.layers.set(FX_LAYER))}>
      {seeds.map((c, i) => (
        <sprite key={i} ref={(s) => { sprites.current[i] = s }} scale={[c.size * 2.2, c.size * 0.45, 1]}>
          <spriteMaterial map={dot} color="#f2f6fb" transparent opacity={0.22} depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
}

type Layer = { count: number; size: number; opacity: number; half: number; speed: number; fall: number }
/** Three depths of snow: big soft flakes close to the camera, medium flakes, and fine drifting dust far off. */
const LAYERS: Layer[] = [
  { count: 70, size: 0.34, opacity: 0.55, half: 9, speed: 1.0, fall: 1.0 },
  { count: 0, size: 0.14, opacity: 0.85, half: 30, speed: 1.0, fall: 1.0 }, // count comes from the quality level
  { count: 260, size: 0.07, opacity: 0.6, half: 55, speed: 1.3, fall: 0.5 },
]

function Dust({ layer }: { layer: Layer }) {
  const { count, half } = layer
  const dot = useMemo(makeSoftDot, [])
  const points = useRef<THREE.Points>(null)
  const camera = useThree((s) => s.camera)
  const { positions, speeds } = useMemo(() => {
    const p = new Float32Array(count * 3)
    const s = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      p[i * 3] = (Math.random() - 0.5) * half * 2
      p[i * 3 + 1] = Math.random() * 12
      p[i * 3 + 2] = (Math.random() - 0.5) * half * 2
      s[i] = 0.5 + Math.random()
    }
    return { positions: p, speeds: s }
  }, [count, half])

  useFrame((state, rawDt) => {
    const pts = points.current
    if (!pts) return
    const dt = Math.min(rawDt, 1 / 20)
    const t = state.clock.elapsedTime
    // a gust pushes the snow sideways in streaks and lifts it a little; the weather config sets how much falls
    const gust = gustLevel(t)
    const push = weather.wind * layer.speed * (1 + 2.6 * gust)
    pts.geometry.setDrawRange(0, Math.round(count * Math.min(1, weather.snowfall)))
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    const cx = camera.position.x
    const cz = camera.position.z
    for (let i = 0; i < count; i += 1) {
      const k = speeds[i]
      const sway = Math.sin(t * 0.7 + i * 0.13)
      arr[i * 3] = wrapAround(arr[i * 3] + (WIND.x * k * push + sway * 0.4) * dt, cx, half)
      arr[i * 3 + 1] = wrapAround(arr[i * 3 + 1] + (WIND.y * k * layer.fall * (0.7 + 0.5 * weather.snowfall) + Math.sin(t * 1.3 + i) * 0.25 + gust * 0.5) * dt, 6, 6)
      arr[i * 3 + 2] = wrapAround(arr[i * 3 + 2] + WIND.z * k * push * dt, cz, half)
    }
    attr.needsUpdate = true
  })

  return (
    <points ref={points} frustumCulled={false} onUpdate={(o) => o.layers.set(FX_LAYER)}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial map={dot} alphaTest={0.01} size={layer.size} color="#ffffff" transparent opacity={layer.opacity} depthWrite={false} sizeAttenuation />
    </points>
  )
}

/** Fog thickness factor: the weather's fog setting, thickening a little in each gust. */
const windFog = (t: number) => weather.fog * (1 + 0.35 * gustLevel(t))

/** Drives what the wind touches: shared clock and gust for swaying props, fog that thickens in a gust, the wind sound. */
function WindDriver({ calm }: { calm: boolean }) {
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const gust = gustLevel(t)
    windUniforms.uTime.value = t
    windUniforms.uGust.value = gust * weather.wind
    const fog = scene.fog as THREE.FogExp2 | null
    if (calm && fog && 'density' in fog) fog.density = renderBudget.fog * windFog(t) // outside the lobby DustStorm sets it, with the same factor
    const p = camera.position
    sfx.setWind(Math.min(1, weather.wind * (0.3 + 0.7 * gust)) * (calm ? 0.45 : 1), isIndoors(p.x, p.y, p.z) ? 1 : 0)
  })
  return null
}

const stormVertex = `
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`
const stormFragment = `
uniform float time;
uniform float density;
uniform float vis;
uniform vec3 color;
uniform vec3 dark;
varying vec3 vWorld;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
void main() {
  float along = vWorld.x + vWorld.z;
  vec2 p = vec2(along * 0.03 - time * 0.25, vWorld.y * 0.035 - time * 0.08);
  float n = fbm(p + fbm(p * 0.7 + time * 0.05));
  float a = clamp(density * (0.55 + n), 0.0, 1.0) * vis;
  // thick near the ground, thinning into the sky (every layer, so no hard top edge)
  a *= 1.0 - smoothstep(0.35, 0.95, vUv.y);
  // close up the sheet dissolves, so walking into it reads as dust, not a wall
  a *= smoothstep(2.0, 22.0, distance(cameraPosition, vWorld));
  // wispy holes so the layers never look like flat panels
  a *= smoothstep(0.15, 0.55, n + 0.25 * density);
  gl_FragColor = vec4(mix(dark, color, smoothstep(0.25, 0.85, n)), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Layers of rolling dust just past the map edge; the outermost one is opaque so nothing beyond shows. */
const STORM_LAYERS = [
  { out: 4, density: 0.25 },
  { out: 12, density: 0.4 },
  { out: 24, density: 0.6 },
]
const STORM_H = 70

function DustStorm() {
  // one material per layer per side (n, s, w, e) so each side fades in only when you approach it
  const mats = useMemo(
    () =>
      STORM_LAYERS.map((l) =>
        [0, 1, 2, 3].map(
          () =>
            new THREE.ShaderMaterial({
              uniforms: {
                time: { value: 0 },
                density: { value: l.density },
                vis: { value: 0 },
                color: { value: new THREE.Color('#e8eff6') },
                dark: { value: new THREE.Color('#9eb0c4') },
              },
              vertexShader: stormVertex,
              fragmentShader: stormFragment,
              transparent: true,
              depthWrite: false,
              side: THREE.DoubleSide,
              fog: false,
            }),
        ),
      ),
    [],
  )
  const meshes = useRef<Array<THREE.Mesh | null>>([])
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
    const p = camera.position
    const sideDist = [p.z - minZ, maxZ - p.z, p.x - minX, maxX - p.x]
    const vis = sideDist.map((d) => stormVisibility(d))
    mats.forEach((layer) =>
      layer.forEach((m, side) => {
        m.uniforms.time.value = t
        m.uniforms.vis.value = vis[side]
      }),
    )
    meshes.current.forEach((mesh, k) => {
      if (mesh) mesh.visible = vis[k % 4] > 0.001
    })
    const edge = Math.min(...sideDist)
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = stormFogDensity(edge, renderBudget.fog * windFog(state.clock.elapsedTime))
  })
  const { minX, maxX, minZ, maxZ } = TOWN_BOUNDS
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  return (
    <group onUpdate={(o) => o.traverse((c) => c.layers.set(FX_LAYER))}>
      {STORM_LAYERS.map((l, i) => {
        const lenX = maxX - minX + l.out * 2
        const lenZ = maxZ - minZ + l.out * 2
        const walls: Array<{ pos: [number, number, number]; yaw: number; len: number }> = [
          { pos: [cx, STORM_H / 2, minZ - l.out], yaw: 0, len: lenX },
          { pos: [cx, STORM_H / 2, maxZ + l.out], yaw: 0, len: lenX },
          { pos: [minX - l.out, STORM_H / 2, cz], yaw: Math.PI / 2, len: lenZ },
          { pos: [maxX + l.out, STORM_H / 2, cz], yaw: Math.PI / 2, len: lenZ },
        ]
        return walls.map((w, j) => (
          <mesh
            key={`${i}-${j}`}
            ref={(m) => {
              meshes.current[i * 4 + j] = m
            }}
            position={w.pos}
            rotation-y={w.yaw}
            material={mats[i][j]}
            renderOrder={10 - i}
            frustumCulled={false}
            visible={false}
          >
            <planeGeometry args={[w.len, STORM_H, 1, 1]} />
          </mesh>
        ))
      })}
    </group>
  )
}

/** The post chain (high quality only, see QUALITY). */
function PostFx() {
  return (
    <EffectComposer multisampling={0}>
      {/* contact shadows in corners and where walls meet the ground */}
      <N8AO aoRadius={1.6} distanceFalloff={1.2} intensity={2.2} color="#15181d" halfRes quality="performance" aoSamples={4} denoiseSamples={2} />
      {/* only the brightest things glow: lamp glass, sun glints on metal, muzzle flashes */}
      <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.45} />
      {/* filmic highlights instead of clipped whites (the composer turns the renderer's tone mapping off) */}
      <ToneMapping mode={ToneMappingMode.AGX} />
      <HueSaturation saturation={GRADE.saturation} hue={0} />
      <BrightnessContrast brightness={GRADE.brightness} contrast={GRADE.contrast} />
      <Vignette offset={0.32} darkness={0.55} />
      <Noise opacity={0.06} blendFunction={BlendFunction.SOFT_LIGHT} />
      {/* smooth edges: the composer renders without MSAA */}
      <SMAA />
    </EffectComposer>
  )
}

/** `shadowQuality` stays at the start-up level: the shadow map is rendered once, so resizing it later would blank it. */
/** `calm` (the lobby backdrop): no storm walls, dust clouds or gusts, so the haze never changes between frames. */
export function Atmosphere({ quality, shadowQuality = quality, fx = true, calm = false }: { quality: Quality; shadowQuality?: Quality; fx?: boolean; calm?: boolean }) {
  const q = QUALITY[quality]
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fogExp2 attach="fog" args={[HAZE, 0.0058]} />
      <SkyDome />
      {/* real desert sky light for ambient + reflections (Poly Haven 'Goegap', CC0); not shown as background */}
      <Environment resolution={64} environmentIntensity={0.55}>
        <SkyLight />
      </Environment>
      <Lights shadowMap={QUALITY[shadowQuality].shadowMap} />
      <StaticShadows />
      {!calm && <DustStorm />}
      {LAYERS.map((l, i) => (quality === 'low' && i !== 1 ? null : <Dust key={i} layer={i === 1 ? { ...l, count: q.dust } : l} />))}
      <WindDriver calm={calm} />
      {!calm && <DustClouds />}
      {!calm && <DustGust />}
      {fx && q.postFx && <PostFx />}
    </>
  )
}
