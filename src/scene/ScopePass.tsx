import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getHud, useHud } from '../ui/hudStore'
import { isGlass, SCOPE_ZOOM } from '../game/scopes'
import { lensFov, lensRadius, risen, scopePose, scopeView } from '../weapons/scopeView'

/** The world around the scope is drawn this many times smaller per side, then smeared. */
const SHRINK = 4
/**
 * ...and only now and then: it costs as many draw calls as a normal frame, while the lens runs at full rate. Seconds
 * between redraws while the view turns or walks (lower this if the surroundings look choppy), and while it is still.
 */
const REDRAW_MOVING = 0.066
const REDRAW_STILL = 0.25

const blurShader = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D map;
    uniform vec2 texel;
    uniform float amount;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(map, vUv).rgb * 2.0;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398;
        vec2 d = vec2(cos(a), sin(a)) * texel * amount;
        c += texture2D(map, vUv + d * (i % 2 == 0 ? 1.0 : 1.9)).rgb;
      }
      gl_FragColor = vec4(c / 10.0 * (1.0 - 0.18 * min(amount, 1.0)), 1.0);
    }`,
}

/** Made once and kept: building the blur shader again on every aim made the first scoped frame stall. */
function makeResources() {
  const material = new THREE.ShaderMaterial({
    ...blurShader,
    uniforms: { map: { value: null }, texel: { value: new THREE.Vector2() }, amount: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  return {
    material,
    quad,
    screen: new THREE.Camera(),
    lens: new THREE.PerspectiveCamera(),
    copy: null as THREE.FramebufferTexture | null,
    drawnAt: -1,
    from: new THREE.Vector3(),
    facing: new THREE.Quaternion(),
  }
}
let shared: ReturnType<typeof makeResources> | null = null
const resources = () => (shared ??= makeResources())

/**
 * Moves the scope art every frame, for every optic: it swings in with the pose, then only the housing breathes, trails
 * behind a turn and jumps on a shot, so the reticle stays on the aim point.
 */
function Art() {
  const camera = useThree((s) => s.camera)
  const lag = useMemo(() => ({ turn: new THREE.Euler(0, 0, 0, 'YXZ'), yaw: 0, pitch: 0, x: 0, y: 0 }), [])

  useEffect(() => {
    const html = document.documentElement
    html.classList.add('scoped')
    scopeView.kick = 0
    lag.turn.setFromQuaternion(camera.quaternion)
    lag.yaw = lag.turn.y
    lag.pitch = lag.turn.x
    return () => html.classList.remove('scoped')
  }, [lag, camera])

  useFrame(({ size, clock }, delta) => {
    const optic = getHud().scoped
    if (!optic) return
    const r = lensRadius(size.width, size.height, optic)
    document.documentElement.style.setProperty('--scope-r', `${r}px`)
    if (scopeView.root) scopeView.root.style.transform = scopePose(scopeView.t, r).css

    const dt = Math.min(delta, 0.05)
    lag.turn.setFromQuaternion(camera.quaternion)
    const dYaw = Math.atan2(Math.sin(lag.turn.y - lag.yaw), Math.cos(lag.turn.y - lag.yaw))
    const dPitch = lag.turn.x - lag.pitch
    lag.yaw = lag.turn.y
    lag.pitch = lag.turn.x
    const trail = (v: number) => THREE.MathUtils.clamp(v, -0.09, 0.09)
    const ease = Math.min(1, dt * 11)
    lag.x += (trail((dYaw / Math.max(dt, 0.001)) * 0.035) - lag.x) * ease
    lag.y += (trail((dPitch / Math.max(dt, 0.001)) * 0.035) - lag.y) * ease
    const kick = scopeView.kick
    scopeView.kick = Math.max(0, kick - dt * 7)
    const t = clock.elapsedTime
    const x = lag.x * r + Math.sin(t * 1.3) * 1.8
    const y = (lag.y + 0.09 * kick * kick) * r + Math.sin(t * 2.1) * 1.3
    if (scopeView.body) scopeView.body.style.transform = `translate(${x}px, ${y}px) scale(${1 + 0.05 * kick * kick})`
  })
  return null
}

/**
 * Draws the frame while a magnifying scope is up: the world blurred (rendered small), then the lens in the middle of the
 * screen from a second, narrow camera that sits exactly where the main one is, so the lens centre is where bullets go.
 * Both go straight to the screen (the blur by way of a copy), so no material needs a second shader variant.
 */
function Lens() {
  const gl = useThree((s) => s.gl)
  const res = resources()

  useEffect(() => {
    res.drawnAt = -1
  }, [res])

  // a priority above 0 takes the frame over from r3f for as long as this is mounted
  useFrame(({ scene, camera, size, clock }) => {
    const main = camera as THREE.PerspectiveCamera
    const { width: w, height: h } = size
    const dpr = gl.getPixelRatio()
    const toneMapping = gl.toneMapping
    gl.toneMapping = THREE.CustomToneMapping // the post chain (switched off now) leaves it at none

    const bw = Math.max(1, Math.floor((w * dpr) / SHRINK))
    const bh = Math.max(1, Math.floor((h * dpr) / SHRINK))
    if (!res.copy || res.copy.image.width !== bw || res.copy.image.height !== bh) {
      res.copy?.dispose()
      res.copy = new THREE.FramebufferTexture(bw, bh)
      res.copy.minFilter = res.copy.magFilter = THREE.LinearFilter
      res.drawnAt = -1
    }
    const moved = main.quaternion.angleTo(res.facing) > 0.004 || main.position.distanceToSquared(res.from) > 0.01
    const backdrop = res.drawnAt < 0 || clock.elapsedTime - res.drawnAt > (moved ? REDRAW_MOVING : REDRAW_STILL)
    if (backdrop) {
      res.drawnAt = clock.elapsedTime
      res.from.copy(main.position)
      res.facing.copy(main.quaternion)
      gl.setViewport(0, 0, bw / dpr, bh / dpr)
      gl.setScissor(0, 0, bw / dpr, bh / dpr)
      gl.setScissorTest(true)
      gl.render(scene, main)
      gl.copyFramebufferToTexture(res.copy)
    }

    const up = risen(scopeView.t)
    gl.setScissorTest(false)
    gl.setViewport(0, 0, w, h)
    res.material.uniforms.map.value = res.copy
    res.material.uniforms.texel.value.set(1 / bw, 1 / bh)
    res.material.uniforms.amount.value = 0.4 + 1.1 * up
    gl.render(res.quad, res.screen)

    const optic = getHud().scoped
    const r = lensRadius(w, h, optic ?? '4x')
    const pose = scopePose(scopeView.t, r)
    const rr = r * pose.scale
    const left = w / 2 + pose.x - rr
    const bottom = h / 2 - pose.y - rr
    const lens = res.lens
    lens.position.copy(main.position)
    lens.quaternion.copy(main.quaternion)
    lens.layers.mask = main.layers.mask
    lens.near = main.near
    lens.far = main.far
    lens.aspect = 1
    lens.fov = lensFov(main.fov, optic ? SCOPE_ZOOM[optic] : 1, rr * 2, h)
    lens.updateProjectionMatrix()
    gl.setViewport(left, bottom, rr * 2, rr * 2)
    gl.setScissor(left, bottom, rr * 2, rr * 2)
    gl.setScissorTest(true)
    // the backdrop render already moved every object this frame: walking 5000 of them twice buys nothing
    scene.matrixWorldAutoUpdate = !backdrop
    gl.render(scene, lens)
    scene.matrixWorldAutoUpdate = true
    gl.setScissorTest(false)
    gl.setViewport(0, 0, w, h)
    gl.toneMapping = toneMapping
  }, 2)
  return null
}

export function ScopePass() {
  const gl = useThree((s) => s.gl)
  const optic = useHud((s) => s.scoped)
  useEffect(() => {
    const res = resources()
    const toneMapping = gl.toneMapping
    gl.toneMapping = THREE.CustomToneMapping // the variant the scoped frame draws
    gl.compile(res.quad, res.screen)
    gl.toneMapping = toneMapping
  }, [gl])
  return (
    <>
      {optic && <Art />}
      {isGlass(optic) && <Lens />}
    </>
  )
}
