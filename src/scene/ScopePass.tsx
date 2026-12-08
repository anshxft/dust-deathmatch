import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getHud, useHud } from '../ui/hudStore'
import { SCOPE_ZOOM } from '../game/scopes'
import { lensFov, lensRadius, risen, scopeView } from '../weapons/scopeView'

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

/**
 * Draws the frame while a scope is up: the world blurred (rendered small), then the lens in the middle of the screen
 * from a second, narrow camera that sits exactly where the main one is, so the lens centre is where bullets go.
 * Both go straight to the screen (the blur by way of a copy), so no material needs a second shader variant.
 */
function Lens() {
  const gl = useThree((s) => s.gl)
  const res = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      ...blurShader,
      uniforms: { map: { value: null }, texel: { value: new THREE.Vector2() }, amount: { value: 0 } },
      depthTest: false,
      depthWrite: false,
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    quad.frustumCulled = false
    return { material, quad, screen: new THREE.Camera(), lens: new THREE.PerspectiveCamera(), copy: null as THREE.FramebufferTexture | null, drawnAt: -1, from: new THREE.Vector3(), facing: new THREE.Quaternion() }
  }, [])

  useEffect(() => {
    const html = document.documentElement
    html.classList.add('scoped')
    return () => {
      html.classList.remove('scoped')
      res.copy?.dispose()
      res.copy = null
      res.material.dispose()
      res.quad.geometry.dispose()
    }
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

    const r = lensRadius(w, h)
    const drop = (1 - up) * h * 0.6
    const lens = res.lens
    lens.position.copy(main.position)
    lens.quaternion.copy(main.quaternion)
    lens.layers.mask = main.layers.mask
    lens.near = main.near
    lens.far = main.far
    lens.aspect = 1
    const optic = getHud().scoped
    lens.fov = lensFov(main.fov, optic ? SCOPE_ZOOM[optic] : 1, r * 2, h)
    lens.updateProjectionMatrix()
    gl.setViewport(w / 2 - r, h / 2 - r - drop, r * 2, r * 2)
    gl.setScissor(w / 2 - r, h / 2 - r - drop, r * 2, r * 2)
    gl.setScissorTest(true)
    // the backdrop render already moved every object this frame: walking 5000 of them twice buys nothing
    scene.matrixWorldAutoUpdate = !backdrop
    gl.render(scene, lens)
    scene.matrixWorldAutoUpdate = true
    gl.setScissorTest(false)
    gl.setViewport(0, 0, w, h)
    gl.toneMapping = toneMapping

    // the art moves with the lens in the same frame; only the housing sways, so the reticle stays on the aim point
    document.documentElement.style.setProperty('--scope-r', `${r}px`)
    if (scopeView.root) scopeView.root.style.transform = `translateY(${drop}px)`
    const t = clock.elapsedTime
    if (scopeView.body) scopeView.body.style.transform = `translate(${Math.sin(t * 1.3) * 1.8}px, ${Math.sin(t * 2.1) * 1.3}px)`
  }, 2)
  return null
}

export function ScopePass() {
  const on = useHud((s) => s.scoped !== null)
  return on ? <Lens /> : null
}
