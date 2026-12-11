import { Suspense, useEffect, useRef, useState } from 'react'
import { perfStats } from './ui/perfStats'
import { getHud } from './ui/hudStore'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Bots } from './bots/Bots'
import { PlayerHitbox } from './player/PlayerHitbox'
import { Atmosphere } from './scene/Atmosphere'
import { ScopePass } from './scene/ScopePass'
import { detectQuality, gpuName, QUALITY, shortGpuName, STEP_DOWN, STEP_DOWN_BELOW, type Quality } from './scene/atmosphereConfig'
import { setRenderBudget } from './scene/renderBudget'
import { TownMap } from './map/TownMap'
import { TOWN_SPAWNS } from './map/town'
import { FpsMeter, Hud } from './ui/Hud'
import { KillFeed, LiveBoard, MatchClock, MatchOver, Scoreboard, StartMenu, TopBar } from './ui/MatchHud'
import { useLobby } from './game/boot'
import { Crates } from './game/Crates'
import { isGlass } from './game/scopes'
import { Pickups } from './game/Pickups'
import { GroundGuns } from './game/GroundGuns'
import { BountyBanner, ChainBadge, CratePrompt, CrateReveal, Toast } from './ui/ChainHud'
import { getSettings } from './ui/settings'
import { SpatialAudio } from './audio/SpatialAudio'
import { Radar } from './ui/Radar'
import { ParticleLayer } from './weapons/ParticleLayer'
import { Weapon } from './weapons/Weapon'
import { Loader } from './ui/Loader'
import { Countdown } from './ui/Countdown'
import { TouchControls } from './ui/TouchControls'
import { WorldWarmup } from './game/WorldWarmup'
import { isWorldReady } from './game/worldReady'
import { Grenades } from './weapons/Grenades'
import { Bench } from './ui/Bench'
import { hasStarted, useMatch } from './game/matchStore'

const BENCH = new URLSearchParams(window.location.search).has('bench')
const PLAYER_SPAWN_INDEX = 1
const SPAWN = TOWN_SPAWNS[PLAYER_SPAWN_INDEX].pos
const SAVED_QUALITY = getSettings().quality
const GPU = shortGpuName(gpuName())
const QUALITY_LEVEL = SAVED_QUALITY === 'auto' ? detectQuality() : SAVED_QUALITY

/** Frames slower than this read as a hitch (30 fps)... */
const HITCH_SEC = 1 / 30
/** ...and more than this share of them in a window feels like lag even when the average is fine. */
const HITCH_SHARE = 0.06
const WARMUP_SEC = 6
const WINDOW_SEC = 3

/**
 * Calls onSlow once if, over a few seconds (after loading settles), the average frame rate is below minFps or
 * (with `hitches`) too many frames hitch. Keep measuring window after window until then: a heavy fight later in the match counts.
 */
function FrameRateGuard({ onSlow, minFps, hitches }: { onSlow: () => void; minFps: number; hitches: boolean }) {
  const t = useRef({ age: 0, frames: 0, hitches: 0, time: 0, fired: false })
  useFrame((_, dt) => {
    const s = t.current
    if (s.fired || !isWorldReady() || !hasStarted()) return // the lobby's frame rate says nothing about a match
    s.age += dt
    // skip loading hitches and backgrounded tabs; a raised scope draws two views, which says nothing about the hip view
    if (s.age < WARMUP_SEC || dt > 0.5 || isGlass(getHud().scoped)) return
    s.frames += 1
    s.time += dt
    if (dt > HITCH_SEC) s.hitches += 1
    if (s.time < WINDOW_SEC) return
    if (s.frames / s.time < minFps || (hitches && s.hitches / s.frames > HITCH_SHARE)) {
      s.fired = true
      onSlow()
    }
    s.frames = 0
    s.hitches = 0
    s.time = 0
  })
  return null
}

/**
 * Feeds the HUD's frame meter: everything the renderer drew in the last frame (the scene and every post pass), so
 * three's per-render counter is summed over the frame and cleared at the start of the next.
 */
function PerfProbe({ quality }: { quality: Quality }) {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    gl.info.autoReset = false
    return () => {
      gl.info.autoReset = true
    }
  }, [gl])
  useFrame(() => {
    perfStats.calls = gl.info.render.calls
    perfStats.triangles = gl.info.render.triangles
    perfStats.quality = quality
    perfStats.gpu = GPU
    gl.info.reset()
  })
  return null
}

/** Behind the lobby the town is only a blurred backdrop: draw it ten times a second instead of every frame. */
const LOBBY_FRAME_MS = 100
function LobbyTicker() {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const id = setInterval(invalidate, LOBBY_FRAME_MS)
    return () => clearInterval(id)
  }, [invalidate])
  return null
}

/** dev only: expose the renderer and scene so frame cost and draw calls can be measured from the console */
function DevProbe() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  if (import.meta.env.DEV) Object.assign(window, { __gl: gl, __scene: scene, __camera: camera })
  return null
}

export default function App() {
  const player = useRef<PlayerHandle>(null)
  // auto mode steps down one level at a time if the frame rate sags (high -> medium: no AO, SMAA or heat haze;
  // medium -> low: no post at all, lower resolution) and never steps back up (no flip-flopping)
  const [level, setLevel] = useState<Quality>(QUALITY_LEVEL)
  const lower = STEP_DOWN[level]
  const inLobby = !useMatch(() => hasStarted())
  const lobby = useLobby() // mode, bot skill and count: the lobby changes them in place
  setRenderBudget(level) // draw distance and haze for this level (a plain store, read by the frame loop)
  const [fx, setFx] = useState(true) // only the ?bench self-test ever turns effects off
  return (
    <div className="relative h-full w-full">
    {/* in the lobby the town is a soft backdrop that drifts against the mouse (the soldier is drawn on its own canvas) */}
    <div
      className="absolute inset-0"
      style={inLobby ? { filter: 'blur(3px) brightness(0.95) saturate(1.05)', transform: 'translate(calc(var(--mx, 0) * -14px), calc(var(--my, 0) * -8px)) scale(1.08)' } : undefined}
    >
    <Canvas shadows dpr={QUALITY[level].dpr} frameloop={inLobby && !BENCH ? 'demand' : 'always'} camera={{ fov: 75, near: 0.05, far: 500 }} gl={{ toneMapping: THREE.CustomToneMapping }}>
      {inLobby && !BENCH && <LobbyTicker />}
      {/* on every setting but an explicit 'low': a choice of 'high' on a PC that can't hold it would just lag */}
      {BENCH && <Bench setFx={setFx} />}
      {!BENCH && SAVED_QUALITY !== 'low' && lower && (
        // keyed by level: each step gets a fresh measurement before it may step down again
        // high steps down below 55 fps or on stutter; medium only below 30 (low is a last resort)
        <FrameRateGuard key={level} onSlow={() => setLevel(lower)} minFps={STEP_DOWN_BELOW[level]} hitches={level === 'high'} />
      )}
      {import.meta.env.DEV && <DevProbe />}
      <PerfProbe quality={level} />
      <Atmosphere quality={level} shadowQuality={QUALITY_LEVEL} fx={fx} calm={inLobby} />
      <ScopePass />
      <Suspense fallback={null}>
        <Physics timeStep="vary">
          <TownMap />
          <Player ref={player} spawn={SPAWN} spawns={TOWN_SPAWNS} />
          <group name="targets">
            <Bots count={lobby.bots} level={lobby.level} playerSpawn={PLAYER_SPAWN_INDEX} />
            <PlayerHitbox player={player} />
          </group>
          <Grenades player={player} />
        </Physics>
        <Weapon player={player} />
        <ParticleLayer />
        <MatchClock />
        <SpatialAudio />
        <Crates player={player} />
        {!inLobby && <Pickups player={player} />}
        {!inLobby && <GroundGuns />}
        <WorldWarmup />
      </Suspense>
    </Canvas>
    </div>
    {/* the post chain's vignette, as a plain overlay when there is no post chain */}
    {!QUALITY[level].postFx && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.1)_70%,rgba(0,0,0,0.38)_100%)]" />}
    {/* the match HUD waits behind the lobby (hidden, not unmounted) */}
    <div className={inLobby ? 'hidden' : 'contents'}>
    <Hud />
    <FpsMeter />
    <ChainBadge />
    <Radar />
    <TopBar />
    <BountyBanner />
    <Toast />
    <CratePrompt />
    <CrateReveal />
    <LiveBoard />
    <KillFeed />
    <Scoreboard />
    </div>
    <TouchControls />
    <StartMenu />
    <MatchOver />
    <Countdown />
    <Loader />
    </div>
  )
}
