import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Sparkles, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { BotModel, type BotLook } from '../bots/BotModel'
import { botGunUrl, holdDebug, holdStats } from '../bots/rifleHold'
import { PRIMARIES, usePref } from '../game/loadoutPref'
import { useWorldReady } from '../game/worldReady'
import { SUN_DIR } from './fogChunks'

/** Every gun the loadout offers is fetched up front so switching never blanks the soldier. */
PRIMARIES.forEach((g) => useGLTF.preload(botGunUrl(g)))

/** Low ready: rifle in both hands, muzzle angled down about 40 degrees, not aiming. */
const IDLE: BotLook = { anim: 'idle', flash: 0, muzzle: 0, speed: 0, turn: 0, twist: 0, reverse: false, upperAim: true, aimPitch: -0.7, crouch: false, reloading: false, hitAt: 0, hitHead: false }
/** Every CHECK_EVERY seconds he looks the rifle over for CHECK_SEC. */
const CHECK_EVERY = 11
const CHECK_SEC = 2.4
/** Only guns with a magazine get the check; the left hand stays on a shotgun or lever action. */
const MAG_GUNS = new Set(['rifle', 'm4', 'smg', 'tommy', 'lmg'])
/** Stage numbers (m): camera at chest height, a touch low, standing back so head to boots fills ~70% of the screen. */
const CAM_Y = 1.15
const TARGET_Y = 0.92
const CAM_Z = 4.1
/** Shifts the soldier a little left of the screen's middle. */
const CAM_X = 0.3
const PARALLAX_X = 0.25
const PARALLAX_Y = 0.1
/** Soldier's resting yaw (rad): nearly facing the camera, like a lobby pose. */
const BASE_YAW = Math.PI + 0.85
/** Drag-to-orbit limit (rad, each way) and how fast the soldier eases back after release. */
const ORBIT_MAX = 0.6
const ORBIT_RETURN = 2.5
/** Head turn toward the viewer (rad, ~10 degrees), how far the mouse can pull it either way, and how long after the last move it goes back to centre. */
const HEAD_BASE = 0.17
const HEAD_MOUSE = 0.35
const HEAD_IDLE_SEC = 3

/** Which way a positive head twist turns him, relative to the screen. */
const HEAD_SIGN = 1
const params = new URLSearchParams(window.location.search)
/** Debug / review views: ?hold draws (?hold=clean hides them) the attachment points and IK targets, ?yaw=<deg> turns the soldier (front 0, side 90, 3/4 45). */
const DEBUG = params.has('hold')
/** Read every frame in debug so a review script can turn him with history.replaceState, no reload. */
const yawOverride = () => {
  const y = DEBUG ? new URLSearchParams(window.location.search).get('yaw') : null
  return y === null ? null : (Number(y) * Math.PI) / 180
}
/** ?cam=hands (with ?hold): the camera moves in on the chest so the hands and the gun can be reviewed up close. */
const handsCam = () => (DEBUG ? new URLSearchParams(window.location.search).get('cam') : null)
holdDebug.on = DEBUG
if (DEBUG) (window as unknown as { holdStats: typeof holdStats }).holdStats = holdStats

const MARK_COLORS: Record<string, string> = { stock: '#ff3030', grip: '#30ff60', foregrip: '#3090ff', muzzle: '#ffe030', rightHandIK: '#ff30ff', leftHandIK: '#30ffff', rightPalm: '#ffffff', leftPalm: '#ff8000' }

/** Small coloured balls on every attachment point and IK target (only with ?hold). */
function DebugMarks() {
  const refs = useRef<Record<string, THREE.Mesh | null>>({})
  useFrame(() => {
    for (const [k, m] of Object.entries(refs.current)) {
      const p = holdDebug.pts[k]
      if (m && p) m.position.copy(p)
    }
  })
  return (
    <>
      {Object.entries(MARK_COLORS).map(([k, c]) => (
        <mesh key={k} ref={(m) => void (refs.current[k] = m)} renderOrder={10}>
          <sphereGeometry args={[0.022, 12, 12]} />
          <meshBasicMaterial color={c} depthTest={false} />
        </mesh>
      ))}
    </>
  )
}

/** Soft dark pool under the boots, drawn once: the contact shadow that makes the feet read as planted. */
const BLOB = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62)
    grad.addColorStop(0, 'rgba(20,10,4,0.85)')
    grad.addColorStop(0.5, 'rgba(20,10,4,0.45)')
    grad.addColorStop(1, 'rgba(20,10,4,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
  }
  return new THREE.CanvasTexture(c)
})()

function Stage() {
  const pref = usePref()
  const look = useRef<BotLook>({ ...IDLE })
  const body = useRef<THREE.Group>(null)
  const mouse = useRef({ x: 0, y: 0, at: 0 })
  const orbit = useRef({ active: false, lastX: 0, yaw: 0 })
  useEffect(() => {
    const move = (e: PointerEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.at = performance.now()
      mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1
      const o = orbit.current
      if (o.active) {
        o.yaw = THREE.MathUtils.clamp(o.yaw + (e.clientX - o.lastX) * 0.006, -ORBIT_MAX, ORBIT_MAX)
        o.lastX = e.clientX
      }
    }
    const down = (e: PointerEvent) => {
      // dragging over a button, field or panel does not turn the soldier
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
    const l = look.current
    // every CHECK_EVERY seconds the left hand drops to the magazine and back
    l.reloading = !DEBUG && MAG_GUNS.has(pref.gun) && t % CHECK_EVERY > CHECK_EVERY - CHECK_SEC
    const idle = performance.now() - mouse.current.at > HEAD_IDLE_SEC * 1000
    l.headYaw = HEAD_BASE + (idle ? 0 : HEAD_SIGN * mouse.current.x * HEAD_MOUSE)
    const o = orbit.current
    if (!o.active) o.yaw *= Math.exp(-ORBIT_RETURN * dt) // smooth return
    const k = Math.min(1, dt * 3)
    const cam = handsCam()
    if (cam) {
      // close-ups of the hands: front, from above, or from the soldier's left
      const follow = cam === 'lh' ? holdDebug.pts.leftHandIK : cam === 'rh' ? holdDebug.pts.rightHandIK : null
      if (follow) {
        // right on one hand: 0.45 m out in front of the soldier, a little above
        camera.position.set(follow.x + 0.1, follow.y + 0.2, follow.z + 0.45)
        camera.lookAt(follow)
      } else if (cam === 'top') camera.position.set(-0.2, 2.5, 0.35)
      else if (cam === 'left') camera.position.set(1.7, 1.45, 0.6)
      else camera.position.set(-0.2, 1.45, 2.0)
      if (!follow) camera.lookAt(-0.2, cam === 'top' ? 1.3 : 1.4, 0)
    } else {
      camera.position.x += (CAM_X + mouse.current.x * PARALLAX_X - camera.position.x) * k
      camera.position.y += (CAM_Y - mouse.current.y * PARALLAX_Y - camera.position.y) * k
      camera.lookAt(CAM_X, TARGET_Y, 0)
    }
    const yaw = yawOverride()
    if (body.current) body.current.rotation.y = (yaw === null ? BASE_YAW : Math.PI - yaw) + o.yaw
  })
  return (
    <>
      {/* the town's own light: same sun direction, colour and strength, same sky map, so his shadow falls like the buildings' */}
      <directionalLight
        position={SUN_DIR.clone().multiplyScalar(9).toArray()}
        intensity={3.4}
        color="#ffe8c6"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
        shadow-camera-near={1}
        shadow-camera-far={20}
      />
      {/* sky blue from above, warm sand bounce from below: tops of the helmet and shoulders go cool, legs and boots go warm */}
      <hemisphereLight args={['#9cc0ee', '#b98250', 0.5]} />
      {/* a faint cool rim from behind so the silhouette separates from the street */}
      <directionalLight position={[3.5, 2.5, -3.5]} intensity={1.6} color="#8fb8ff" />
      <Environment files="/hdri/goegap_1k.hdr" environmentIntensity={0.45} />
      <group ref={body}>
        <BotModel look={look} color="#c8553d" mask={pref.mask} gun={pref.gun} display />
        {/* one pool under each boot, drawn on the ground plane */}
        {[-0.14, 0.14].map((x) => (
          <mesh key={x} rotation-x={-Math.PI / 2} position={[x, 0.012, 0]} renderOrder={-1}>
            <planeGeometry args={[0.55, 0.8]} />
            <meshBasicMaterial map={BLOB} transparent depthWrite={false} />
          </mesh>
        ))}
        <Sparkles count={14} scale={[1.4, 0.3, 1.4]} position={[0, 0.1, 0]} size={3.5} speed={0.35} opacity={0.4} color="#d9b98a" />
      </group>
      {/* the key light's own shadow on the ground, cast to the right and back */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.006, 0]} receiveShadow>
        <planeGeometry args={[8, 8]} />
        <shadowMaterial opacity={0.45} color="#1a0f06" />
      </mesh>
      {DEBUG && params.get('hold') !== 'clean' && <DebugMarks />}
      {/* dust in the air: crisp motes around him, bigger soft ones in front (out of focus) and behind */}
      <Sparkles count={40} scale={[5, 3.5, 3]} position={[0, 1.6, 0]} size={2.5} speed={0.25} opacity={0.5} color="#ffd9a0" />
      <Sparkles count={14} scale={[6, 3, 1.5]} position={[0, 1.5, 2.2]} size={9} speed={0.2} opacity={0.18} color="#fff0d0" />
      <Sparkles count={20} scale={[7, 3, 2]} position={[0, 1.6, -2.5]} size={4} speed={0.2} opacity={0.35} color="#ffd9a0" />
    </>
  )
}

/** The big soldier on its own transparent canvas, so the town behind it can stay a flat, softly blurred picture. */
export function LobbyHero() {
  const ready = useWorldReady()
  if (!ready) return null
  return (
    <div className="pointer-events-none absolute inset-0 animate-[lobby-drift_1.2s_ease-out_both]" aria-hidden="true">
      <Canvas shadows dpr={[1, 1.5]} gl={{ toneMapping: THREE.CustomToneMapping }} camera={{ fov: 36, position: [CAM_X, CAM_Y, CAM_Z], near: 0.1, far: 40 }}>
        <Suspense fallback={null}>
          <Stage />
        </Suspense>
      </Canvas>
    </div>
  )
}
