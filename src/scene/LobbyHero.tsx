import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Sparkles, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { botGunUrl, makeBotGun } from '../bots/rifleHold'
import { PRIMARIES, usePref } from '../game/loadoutPref'
import { useWorldReady } from '../game/worldReady'
import { SUN_DIR } from './fogChunks'

/** Every gun the loadout offers is fetched up front so switching never blanks the stage. */
PRIMARIES.forEach((g) => useGLTF.preload(botGunUrl(g)))

/** The showcase gun is drawn this many times its real size, so it fills the middle of the screen like a weapon inspect view. */
const SHOW_SCALE = 2.0
/** Camera: level with the gun, a little to the right so the gun sits left of the menu panel. */
const CAM = new THREE.Vector3(0.15, 1.15, 3.6)
const TARGET = new THREE.Vector3(0.15, 1.1, 0)
const PARALLAX = 0.12
/** Slow rock about the vertical (rad, each way) and its speed; dragging adds to it and eases back. */
const ROCK = 0.75
const ROCK_SPEED = 0.35
const ORBIT_MAX = 1.2
const ORBIT_RETURN = 1.5
/** The gun starts side-on (butt left, muzzle right), seen from the camera. */
const SIDE_YAW = Math.PI

/** The chosen primary, centred and floating, rocking slowly under the town's own sun. */
function Showcase({ gun }: { gun: ReturnType<typeof usePref>['gun'] }) {
  const src = useGLTF(botGunUrl(gun)).scene
  const model = useMemo(() => {
    const g = makeBotGun(src, gun, null)
    g.gun.updateMatrixWorld(true)
    const len = new THREE.Box3().setFromObject(g.gun).getSize(new THREE.Vector3()).x
    // makeBotGun puts the butt at the origin: shift by half the length to turn about the middle
    const inner = new THREE.Group()
    inner.position.set(-len / 2, 0, 0)
    inner.add(g.gun)
    g.flash.visible = false
    const holder = new THREE.Group()
    holder.add(inner)
    holder.scale.setScalar(SHOW_SCALE)
    return holder
  }, [src, gun])
  const spin = useRef<THREE.Group>(null)
  const orbit = useRef({ active: false, lastX: 0, yaw: 0 })
  const mouse = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const move = (e: PointerEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1
      const o = orbit.current
      if (o.active) {
        o.yaw = THREE.MathUtils.clamp(o.yaw + (e.clientX - o.lastX) * 0.008, -ORBIT_MAX, ORBIT_MAX)
        o.lastX = e.clientX
      }
    }
    const down = (e: PointerEvent) => {
      // dragging over a button, field or panel does not turn the gun
      if ((e.target as HTMLElement).closest?.('button,input,a,aside,nav,section,[role=dialog]')) return
      orbit.current.active = true
      orbit.current.lastX = e.clientX
    }
    const up = () => void (orbit.current.active = false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])
  useFrame(({ camera, clock }, dt) => {
    const t = clock.elapsedTime
    const o = orbit.current
    if (!o.active) o.yaw *= Math.exp(-ORBIT_RETURN * dt)
    const k = Math.min(1, dt * 3)
    camera.position.x += (CAM.x + mouse.current.x * PARALLAX - camera.position.x) * k
    camera.position.y += (CAM.y - mouse.current.y * PARALLAX - camera.position.y) * k
    camera.lookAt(TARGET)
    if (spin.current) {
      spin.current.rotation.y = SIDE_YAW + Math.sin(t * ROCK_SPEED) * ROCK + o.yaw
      spin.current.rotation.z = Math.sin(t * 0.5) * 0.03
      spin.current.position.y = TARGET.y + Math.sin(t * 0.8) * 0.02
    }
  })
  return (
    <group ref={spin} position={[TARGET.x, TARGET.y, 0]}>
      <primitive object={model} />
    </group>
  )
}

function Stage() {
  const pref = usePref()
  return (
    <>
      {/* the town's own light: same sun direction, colour and strength, same sky map */}
      <directionalLight position={SUN_DIR.clone().multiplyScalar(9).toArray()} intensity={3.4} color="#ffe8c6" />
      <hemisphereLight args={['#9cc0ee', '#b98250', 0.5]} />
      <directionalLight position={[-3.5, 2.5, -3.5]} intensity={1.6} color="#8fb8ff" />
      <Environment files="/hdri/goegap_1k.hdr" environmentIntensity={0.9} />
      <Showcase gun={pref.gun} />
      <Sparkles count={40} scale={[5, 3.5, 3]} position={[0, 1.4, 0]} size={2.5} speed={0.25} opacity={0.5} color="#ffd9a0" />
      <Sparkles count={14} scale={[6, 3, 1.5]} position={[0, 1.3, 2]} size={9} speed={0.2} opacity={0.18} color="#fff0d0" />
    </>
  )
}

/** The chosen weapon on its own transparent canvas, so the town behind it can stay a flat, softly blurred picture. */
export function LobbyHero() {
  const ready = useWorldReady()
  if (!ready) return null
  return (
    <div className="pointer-events-none absolute inset-0 animate-[lobby-drift_1.2s_ease-out_both]" aria-hidden="true">
      <Canvas dpr={[1, 1.5]} gl={{ toneMapping: THREE.CustomToneMapping }} camera={{ fov: 36, position: CAM.toArray(), near: 0.1, far: 40 }}>
        <Suspense fallback={null}>
          <Stage />
        </Suspense>
      </Canvas>
    </div>
  )
}
