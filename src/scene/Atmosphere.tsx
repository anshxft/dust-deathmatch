import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, Noise, Sepia, SMAA, ToneMapping, Vignette, wrapEffect } from '@react-three/postprocessing'
import { Environment } from '@react-three/drei'
import { BlendFunction, Effect, EffectAttribute, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { FX_LAYER } from '../weapons/hitscan'
import { sfx } from '../audio/sfx'
import { TOWN_BOUNDS } from '../map/town'
import { QUALITY, stormFogDensity, stormVisibility, wrapAround, type Quality } from './atmosphereConfig'
import { patchFogChunks, SKY_HAZE_GLSL, SUN_DIR } from './fogChunks'
import { renderBudget } from './renderBudget'

// height fog + sun-tinted aerial perspective for every material, before anything compiles
patchFogChunks()

const WIND = new THREE.Vector3(3.2, 0.15, 1.1) // m/s, blowing east-south-east
const HAZE = '#e2b47f'
/** Well inside the camera's 500 m far plane from any viewpoint, since the dome follows the camera. */
const SKY_RADIUS = 400
const DUST_HALF = 30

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
  // high cirrus: streaky wisps drifting with the wind, lit warm where the sun is behind them
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.08);
    uv = vec2(uv.x * 0.45 + uv.y * 0.2, uv.y * 1.4 - uv.x * 0.1);
    float c = fbm(uv * 1.3 + vec2(time * 0.006, time * 0.002));
    c = smoothstep(0.52, 0.86, c) * smoothstep(0.03, 0.3, d.y) * 0.6;
    float lit = pow(max(dot(d, sunDir), 0.0), 3.0);
    col = mix(col, mix(vec3(0.94, 0.86, 0.76), vec3(1.25, 1.0, 0.72), lit), c);
  }
  float sun = max(dot(d, sunDir), 0.0);
  col += sunColor * (pow(sun, 8.0) * 0.35 + pow(sun, 400.0) * 1.5);
  gl_FragColor = vec4(col, 1.0);
}`

/** Dusty golden-hour gradient sky with a soft sun glow (replaces a physical sky, which read too blue). */
function SkyDome() {
  const uniforms = useMemo(
    () => ({
      haze: { value: new THREE.Color(HAZE) },
      mid: { value: new THREE.Color('#dca46c') },
      zenith: { value: new THREE.Color('#9aa6a8') },
      sunDir: { value: SUN_DIR.clone() },
      sunColor: { value: new THREE.Color('#ffd09a') },
      time: { value: 0 },
    }),
    [],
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

/** The town never moves, so the sun's shadow map is rendered once (plus a few frames while things load). */
function StaticShadows() {
  const gl = useThree((s) => s.gl)
  const frames = useRef(0)
  useFrame(() => {
    if (frames.current > 90) return
    frames.current += 1
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
  })
  return null
}

function Lights({ shadowMap }: { shadowMap: number }) {
  const sunPos = SUN_DIR.clone().multiplyScalar(170)
  return (
    <>
      <hemisphereLight args={['#ffd9a8', '#5c4632', 0.45]} />
      <ambientLight intensity={0.15} color="#ffcf9a" />
      <directionalLight position={sunPos} intensity={3.1} color="#ffb56b" castShadow shadow-mapSize={[shadowMap, shadowMap]} shadow-bias={-0.0004} shadow-normalBias={0.03}>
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

const CLOUDS = 12
const CLOUD_HALF = 25

/** Big, faint dust clouds rolling along the ground with the wind. */
const GUST_PUFFS = 12
const GUST_EVERY: [number, number] = [8, 14]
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
          <spriteMaterial map={dot} color="#dcb07c" transparent opacity={0} depthWrite={false} />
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
          <spriteMaterial map={dot} color="#e6c08e" transparent opacity={0.2} depthWrite={false} />
        </sprite>
      ))}
    </group>
  )
}

function Dust({ count }: { count: number }) {
  const dot = useMemo(makeSoftDot, [])
  const points = useRef<THREE.Points>(null)
  const camera = useThree((s) => s.camera)
  const { positions, speeds } = useMemo(() => {
    const p = new Float32Array(count * 3)
    const s = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      p[i * 3] = (Math.random() - 0.5) * DUST_HALF * 2
      p[i * 3 + 1] = Math.random() * 12
      p[i * 3 + 2] = (Math.random() - 0.5) * DUST_HALF * 2
      s[i] = 0.5 + Math.random()
    }
    return { positions: p, speeds: s }
  }, [count])

  useFrame((state, rawDt) => {
    const pts = points.current
    if (!pts) return
    const dt = Math.min(rawDt, 1 / 20)
    const t = state.clock.elapsedTime
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    const cx = camera.position.x
    const cz = camera.position.z
    for (let i = 0; i < count; i += 1) {
      const k = speeds[i]
      const gust = 1 + 0.6 * Math.sin(t * 0.7 + i * 0.13)
      arr[i * 3] = wrapAround(arr[i * 3] + WIND.x * k * gust * dt, cx, DUST_HALF)
      arr[i * 3 + 1] = wrapAround(arr[i * 3 + 1] + (WIND.y + Math.sin(t * 1.3 + i) * 0.25) * dt, 6, 6)
      arr[i * 3 + 2] = wrapAround(arr[i * 3 + 2] + WIND.z * k * gust * dt, cz, DUST_HALF)
    }
    attr.needsUpdate = true
  })

  return (
    <points ref={points} frustumCulled={false} onUpdate={(o) => o.layers.set(FX_LAYER)}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial map={dot} alphaTest={0.01} size={0.1} color="#e9c995" transparent opacity={0.45} depthWrite={false} sizeAttenuation />
    </points>
  )
}

function Tumbleweeds({ count }: { count: number }) {
  const group = useRef<THREE.Group>(null)
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: TOWN_BOUNDS.minX + 5 + Math.random() * 60,
        z: TOWN_BOUNDS.minZ + 20 + ((TOWN_BOUNDS.maxZ - TOWN_BOUNDS.minZ - 40) / Math.max(1, count - 1)) * i,
        speed: 2.5 + Math.random() * 2,
        r: 0.35 + Math.random() * 0.25,
        phase: Math.random() * 10,
      })),
    [count],
  )
  useFrame((state, rawDt) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(rawDt, 1 / 20)
    const t = state.clock.elapsedTime
    g.children.forEach((child, i) => {
      const s = seeds[i]
      s.x += WIND.x * 0.9 * s.speed * 0.3 * dt
      s.z += WIND.z * 0.3 * dt
      if (s.x > TOWN_BOUNDS.maxX - 3) s.x = TOWN_BOUNDS.minX + 3
      if (s.z > TOWN_BOUNDS.maxZ - 3) s.z = TOWN_BOUNDS.minZ + 3
      const hop = Math.abs(Math.sin(t * s.speed + s.phase)) * 0.45
      child.position.set(s.x, s.r + hop, s.z)
      child.rotation.z -= (s.speed * dt) / s.r
      child.rotation.x += dt * 0.7
    })
  })
  return (
    <group ref={group} onUpdate={(o) => o.traverse((c) => c.layers.set(FX_LAYER))}>
      {seeds.map((s, i) => (
        <mesh key={i} scale={s.r}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color="#9b7b4f" wireframe />
        </mesh>
      ))}
    </group>
  )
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
}`

/** A few vultures riding the thermals high over town: dark silhouettes gliding in wide circles, a slow flap now and
 * then. Pure atmosphere; never shot, never in the way. */
const VULTURES = 3
function Vultures() {
  const birds = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ color: '#1e1814', roughness: 0.9, side: THREE.DoubleSide })
    // a wing: a long tapered blade with ragged primaries at the tip
    const wing = new THREE.Shape([new THREE.Vector2(0, 0.12), new THREE.Vector2(1.0, 0.1), new THREE.Vector2(1.35, -0.05), new THREE.Vector2(1.2, -0.12), new THREE.Vector2(0, -0.2)])
    const wingGeo = new THREE.ShapeGeometry(wing).rotateX(-Math.PI / 2)
    const bodyGeo = new THREE.CapsuleGeometry(0.12, 0.7, 3, 6).rotateX(Math.PI / 2)
    return Array.from({ length: VULTURES }, (_, i) => {
      const bird = new THREE.Group()
      const left = new THREE.Mesh(wingGeo, mat)
      const right = new THREE.Mesh(wingGeo, mat)
      right.scale.x = -1
      bird.add(new THREE.Mesh(bodyGeo, mat), left, right)
      bird.traverse((o) => {
        ;(o as THREE.Mesh).raycast = () => {}
        o.layers.set(FX_LAYER)
      })
      return { bird, left, right, r: 30 + i * 9, h: 48 + i * 6, speed: 0.11 - i * 0.015, phase: i * 2.1, cx: -10 + i * 14, cz: 6 - i * 10 }
    })
  }, [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    for (const b of birds) {
      const a = t * b.speed + b.phase
      b.bird.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(a * 0.7) * 2, b.cz + Math.sin(a) * b.r)
      // face along the circle and bank into the turn
      b.bird.rotation.set(0, -a, 0.28)
      // mostly gliding; every so often a few slow, heavy flaps
      const flap = Math.sin(t * 0.9 + b.phase) > 0.85 ? Math.sin(t * 7 + b.phase) * 0.45 : 0.06
      b.left.rotation.z = flap
      b.right.rotation.z = -flap
    }
  })
  return (
    <>
      {birds.map((b, i) => (
        <primitive key={i} object={b.bird} />
      ))}
    </>
  )
}

/** Heat shimmer: far ground wobbles like air over hot sand; near things and the sky stay steady. */
const heatFragment = `
uniform float time;
void mainUv(inout vec2 uv) {
  float d = readDepth(uv);
  if (d >= 0.9999) return;
  float dist = -getViewZ(d);
  float k = smoothstep(45.0, 160.0, dist);
  uv.x += sin(uv.y * 260.0 + time * 7.0) * 0.0011 * k;
  uv.y += sin(uv.x * 190.0 + time * 5.3) * 0.0005 * k;
}`
class HeatHazeImpl extends Effect {
  constructor() {
    super('HeatHaze', heatFragment, { attributes: EffectAttribute.DEPTH, uniforms: new Map([['time', new THREE.Uniform(0)]]) })
  }
  update(_r: THREE.WebGLRenderer, _i: THREE.WebGLRenderTarget, dt: number) {
    const t = this.uniforms.get('time')
    if (t) t.value += dt
  }
}
const HeatHaze = wrapEffect(HeatHazeImpl)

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
                color: { value: new THREE.Color('#e6b57c') },
                dark: { value: new THREE.Color('#7a5638') },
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
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = stormFogDensity(edge, renderBudget.fog)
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

/**
 * The post chain. `lite` keeps the single pass that sets the look (bloom, tone mapping, grading, vignette, grain) and
 * drops the full-screen passes that cost the most: heat haze (needs its own pass), ambient occlusion and SMAA.
 */
function PostFx({ mode }: { mode: 'full' | 'lite' | 'grade' }) {
  if (mode !== 'full') {
    // lite: one pass for the look (bloom's blur chain on top); grade: the same pass without bloom
    return (
      <EffectComposer multisampling={0}>
        {mode === 'lite' ? <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.45} /> : <></>}
        <ToneMapping mode={ToneMappingMode.AGX} />
        <Sepia intensity={0.12} />
        <HueSaturation saturation={0.04} hue={0.02} />
        <BrightnessContrast brightness={0.04} contrast={0.12} />
        <Vignette offset={0.32} darkness={0.55} />
        <Noise opacity={0.06} blendFunction={BlendFunction.SOFT_LIGHT} />
      </EffectComposer>
    )
  }
  return (
    <EffectComposer multisampling={0}>
      <HeatHaze />
      {/* contact shadows in corners and where walls meet the ground */}
      <N8AO aoRadius={1.6} distanceFalloff={1.2} intensity={2.2} color="#2a1c10" halfRes quality="performance" aoSamples={4} denoiseSamples={2} />
      {/* only the brightest things glow: lamp glass, sun glints on metal, muzzle flashes */}
      <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.45} />
      {/* filmic highlights instead of clipped whites (the composer turns the renderer's tone mapping off) */}
      <ToneMapping mode={ToneMappingMode.AGX} />
      <Sepia intensity={0.12} />
      <HueSaturation saturation={0.04} hue={0.02} />
      <BrightnessContrast brightness={0.04} contrast={0.12} />
      <Vignette offset={0.32} darkness={0.55} />
      <Noise opacity={0.06} blendFunction={BlendFunction.SOFT_LIGHT} />
      {/* smooth edges: the composer renders without MSAA */}
      <SMAA />
    </EffectComposer>
  )
}

/** `shadowQuality` stays at the start-up level: the shadow map is rendered once, so resizing it later would blank it. */
export function Atmosphere({ quality, shadowQuality = quality }: { quality: Quality; shadowQuality?: Quality }) {
  const q = QUALITY[quality]
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fogExp2 attach="fog" args={[HAZE, 0.0075]} />
      <SkyDome />
      {/* real desert sky light for ambient + reflections (Poly Haven 'Goegap', CC0); not shown as background */}
      <Environment files="/hdri/goegap_1k.hdr" environmentIntensity={0.45} />
      <Lights shadowMap={QUALITY[shadowQuality].shadowMap} />
      <StaticShadows />
      <DustStorm />
      <Dust count={q.dust} />
      <DustClouds />
      <DustGust />
      <Tumbleweeds count={q.tumbleweeds} />
      <Vultures />
      <PostFx mode={q.postFx} />
    </>
  )
}
