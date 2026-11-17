import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BrightnessContrast, EffectComposer, HueSaturation, Noise, Sepia, Vignette } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import * as THREE from 'three'
import { FX_LAYER } from '../weapons/hitscan'
import { TOWN_BOUNDS } from '../map/town'
import { QUALITY, wrapAround, type Quality } from './atmosphereConfig'

/** Late-afternoon sun, low in the west, throwing long shadows down the main street. */
const SUN_DIR = new THREE.Vector3(-0.8, 0.17, 0.42).normalize()
const WIND = new THREE.Vector3(3.2, 0.15, 1.1) // m/s, blowing east-south-east
const HAZE = '#e2b47f'
const DUST_HALF = 30

const skyVertex = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const skyFragment = `
uniform vec3 horizon;
uniform vec3 mid;
uniform vec3 zenith;
uniform vec3 sunDir;
uniform vec3 sunColor;
varying vec3 vDir;
void main() {
  float h = max(vDir.y, 0.0);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.18, h));
  col = mix(col, zenith, smoothstep(0.18, 0.7, h));
  float sun = max(dot(normalize(vDir), sunDir), 0.0);
  col += sunColor * (pow(sun, 8.0) * 0.35 + pow(sun, 400.0) * 1.5);
  gl_FragColor = vec4(col, 1.0);
}`

/** Dusty golden-hour gradient sky with a soft sun glow (replaces a physical sky, which read too blue). */
function SkyDome() {
  const uniforms = useMemo(
    () => ({
      horizon: { value: new THREE.Color('#f2b878') },
      mid: { value: new THREE.Color('#dca46c') },
      zenith: { value: new THREE.Color('#9aa6a8') },
      sunDir: { value: SUN_DIR.clone() },
      sunColor: { value: new THREE.Color('#ffd09a') },
    }),
    [],
  )
  return (
    <mesh scale={450} frustumCulled={false} onUpdate={(o) => o.layers.set(FX_LAYER)}>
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
  const sunPos = SUN_DIR.clone().multiplyScalar(90)
  return (
    <>
      <hemisphereLight args={['#ffd9a8', '#5c4632', 0.75]} />
      <ambientLight intensity={0.15} color="#ffcf9a" />
      <directionalLight position={sunPos} intensity={3.1} color="#ffb56b" castShadow shadow-mapSize={[shadowMap, shadowMap]} shadow-bias={-0.0004} shadow-normalBias={0.03}>
        <orthographicCamera attach="shadow-camera" args={[-75, 75, 75, -75, 1, 220]} />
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
      <pointsMaterial map={dot} alphaTest={0.01} size={0.09} color="#e9c995" transparent opacity={0.45} depthWrite={false} sizeAttenuation />
    </points>
  )
}

function Tumbleweeds({ count }: { count: number }) {
  const group = useRef<THREE.Group>(null)
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: TOWN_BOUNDS.minX + 5 + Math.random() * 30,
        z: -40 + (80 / Math.max(1, count - 1)) * i,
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

function PostFx() {
  return (
    <EffectComposer multisampling={0}>
      <Sepia intensity={0.28} />
      <HueSaturation saturation={-0.08} hue={0.02} />
      <BrightnessContrast brightness={0.02} contrast={0.08} />
      <Vignette offset={0.32} darkness={0.55} />
      <Noise opacity={0.06} blendFunction={BlendFunction.SOFT_LIGHT} />
    </EffectComposer>
  )
}

export function Atmosphere({ quality }: { quality: Quality }) {
  const q = QUALITY[quality]
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fogExp2 attach="fog" args={[HAZE, 0.013]} />
      <SkyDome />
      <Lights shadowMap={q.shadowMap} />
      <StaticShadows />
      <Dust count={q.dust} />
      <Tumbleweeds count={q.tumbleweeds} />
      {q.postFx && <PostFx />}
    </>
  )
}
