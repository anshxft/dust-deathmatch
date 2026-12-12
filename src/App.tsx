import { Suspense, useEffect, useRef, useState } from 'react'
import { perfStats } from './ui/perfStats'
import { getHud } from './ui/hudStore'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Bots } from './bots/Bots'
import { PlayerHitbox } from './player/PlayerHitbox'
import { Atmosphere as SnowAtmosphere } from './scene/Atmosphere'
import { SandAtmosphere } from './scene/SandAtmosphere'
import { MAPS, SNOW, usePickedMap } from './map/theme'
import { ScopePass } from './scene/ScopePass'
import { detectQuality, gpuName, QUALITY, shortGpuName, STEP_DOWN, STEP_DOWN_BELOW, type Quality } from './scene/atmosphereConfig'
import { setRenderBudget } from './scene/renderBudget'
import { TownMap } from './map/TownMap'
import { TOWN_SPAWNS } from './map/town'
import { FpsMeter, Hud } from './ui/Hud'
import { KillFeed, LiveBoard, MatchClock, MatchOver, Scoreboard, StartMenu, TopBar } from './ui/MatchHud'
import { useLobby } from './game/boot'
import { Crates } from './game/Crates'
import { Bombs } from './game/Bombs'
import { RemotePlayers } from './net/RemotePlayers'
import { BombHud } from './ui/BombHud'
import { MissionHud } from './ui/Missions'
import { isGlass } from './game/scopes'
import { Pickups } from './game/Pickups'
import { GroundGuns } from './game/GroundGuns'
import { BountyBanner, BountyIntro, ChainBadge, CratePrompt, Toast } from './ui/ChainHud'
import { FheLog } from './ui/FheLog'
import { LootCard } from './ui/LootCard'
import { getSettings } from './ui/settings'
import { SpatialAudio } from './audio/SpatialAudio'
import { Radar } from './ui/Radar'
import { ParticleLayer } from './weapons/ParticleLayer'
import { Weapon } from './weapons/Weapon'
import { Loader } from './ui/Loader'
import { Countdown } from './ui/Countdown'
import { DeployScreen } from './ui/DeployScreen'
import { TouchControls } from './ui/TouchControls'
import { WorldWarmup } from './game/WorldWarmup'
import { isWorldReady, useWorldReady } from './game/worldReady'
import { Grenades } from './weapons/Grenades'
import { Bench } from './ui/Bench'
import { hasStarted, isMatchLive, useMatch } from './game/matchStore'
import { deployGate } from './game/deployGate'

const Atmosphere = SNOW ? SnowAtmosphere : SandAtmosphere
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.85' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E")`
const BENCH = new URLSearchParams(window.location.search).has('bench')
const PLAYER_SPAWN_INDEX = 1
// dev only: ?at=x,z starts the player there, to review the edges of the map
const DEV_AT = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('at')?.split(',').map(Number) : undefined
const SPAWN = DEV_AT && DEV_AT.length === 2 && DEV_AT.every(Number.isFinite) ? ([DEV_AT[0], 1.2, DEV_AT[1]] as typeof TOWN_SPAWNS[number]['pos']) : TOWN_SPAWNS[PLAYER_SPAWN_INDEX].pos
const SAVED_QUALITY = getSettings().quality
const GPU = shortGpuName(gpuName())
const QUALITY_LEVEL = SAVED_QUALITY === 'auto' ? detectQuality() : SAVED_QUALITY

/** Frames slower than this read as a hitch (30 fps)... */
const HITCH_SEC = 1 / 30
/** ...and more than this share of them in a window feels like lag even when the average is fine. */
const HITCH_SHARE = 0.06
const WARMUP_SEC = 6
const WINDOW_SEC = 3
/** Behind the deploy screen: shorter, so measuring and stepping down fit before it lifts. */
const DEPLOY_WARMUP_SEC = 1.5
const DEPLOY_WINDOW_SEC = 2

/**
 * Calls onSlow once if, over a few seconds (after loading settles), the average frame rate is below minFps or
 * (with `hitches`) too many frames hitch. It judges the level first behind the deploy screen, which waits for the
 * verdict, then keeps measuring window after window: a heavy fight later in the match counts.
 */
function FrameRateGuard({ onSlow, minFps, hitches }: { onSlow: () => void; minFps: number; hitches: boolean }) {
  const t = useRef({ age: 0, frames: 0, hitches: 0, time: 0, fired: false, live: false })
  // a freshly mounted guard (each quality level gets one) has not accepted its level yet
  useEffect(() => {
    deployGate.probing = true
    return () => {
      deployGate.probing = false
    }
  }, [])
  useFrame((_, dt) => {
    const s = t.current
    if (s.fired || !isWorldReady() || !hasStarted()) return // the lobby's frame rate says nothing about a match
    const live = isMatchLive()
    if (live !== s.live) Object.assign(s, { live, age: 0, frames: 0, hitches: 0, time: 0 })
    if (!live && !deployGate.probing) return // this level already passed
    s.age += Math.min(dt, 0.2)
    // skip loading hitches and backgrounded tabs; a raised scope draws two views, which says nothing about the hip view
    if (s.age < (live ? WARMUP_SEC : DEPLOY_WARMUP_SEC) || dt > 0.5 || isGlass(getHud().scoped)) return
    s.frames += 1
    s.time += dt
    if (dt > HITCH_SEC) s.hitches += 1
    if (s.time < (live ? WINDOW_SEC : DEPLOY_WINDOW_SEC)) return
    if (s.frames / s.time < minFps || (hitches && s.hitches / s.frames > HITCH_SHARE)) {
      s.fired = true
      onSlow()
    } else if (!live) deployGate.probing = false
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
  const pickedMap = usePickedMap() // the lobby backdrop shows the map picked for the next match
  // full speed while loading (the warm-up counts frames), then no 3D at all in the lobby: drawing the town there, even
  // slowly, made the menu stutter on integrated GPUs, so a picture of the map stands in
  const idle = useWorldReady() && inLobby && !BENCH
  setRenderBudget(level) // draw distance and haze for this level (a plain store, read by the frame loop)
  const [fx, setFx] = useState(true) // only the ?bench self-test ever turns effects off
  return (
    <div className="relative h-full w-full">
    {/* the lobby backdrop drifts against the mouse; moving a picture costs the GPU almost nothing */}
    {idle && (
      <img
        src={MAPS[pickedMap].image}
        alt=""
        className="absolute inset-0 h-full w-full object-cover blur-[3px] will-change-transform"
        style={{ transform: 'translate(calc(var(--mx, 0) * -14px), calc(var(--my, 0) * -8px)) scale(1.08)' }}
      />
    )}
    <div className={`absolute inset-0 ${idle ? 'invisible' : ''}`}>
    {/* offsetSize: measure the layout box, never a CSS-transformed one, or the gun sights sit off the crosshair */}
    <Canvas resize={{ offsetSize: true }} shadows dpr={QUALITY[level].dpr} frameloop={idle ? 'never' : 'always'} camera={{ fov: 75, near: 0.05, far: 500 }} gl={{ toneMapping: THREE.CustomToneMapping }}>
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
            <Bots count={lobby.mode === 'friends' ? 0 : lobby.bots} level={lobby.level} playerSpawn={PLAYER_SPAWN_INDEX} />
            {lobby.mode === 'friends' && <RemotePlayers player={player} />}
            <PlayerHitbox player={player} />
          </group>
          <Grenades player={player} />
        </Physics>
        <Weapon player={player} />
        <ParticleLayer />
        <MatchClock />
        <SpatialAudio />
        <Crates player={player} />
        <Bombs player={player} />
        {/* mounted behind the lobby, hidden, so building them does not stall the first second of the match */}
        <group visible={!inLobby}>
          <Pickups player={player} />
          <GroundGuns />
        </group>
        <WorldWarmup />
      </Suspense>
    </Canvas>
    </div>
    {/* the post chain's vignette, as a plain overlay when there is no post chain */}
    {!QUALITY[level].postFx && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.1)_70%,rgba(0,0,0,0.38)_100%)]" />}
    {/* and its film grain: one still noise tile, no shader pass (a pass halves the frame rate on integrated GPUs) */}
    {SNOW && level === 'medium' && <div className="pointer-events-none absolute inset-0 opacity-[0.05]" style={{ backgroundImage: GRAIN }} />}
    {/* the match HUD waits behind the lobby (hidden, not unmounted) */}
    <div className={inLobby ? 'hidden' : 'contents'}>
    <Hud />
    <FpsMeter />
    <ChainBadge />
    <Radar />
    <TopBar />
    <BountyBanner />
    <BountyIntro />
    <Toast />
    <CratePrompt />
    <MissionHud />
    <BombHud />
    <FheLog />
    <LootCard />
    <LiveBoard />
    <KillFeed />
    <Scoreboard />
    </div>
    <TouchControls />
    <StartMenu />
    <MatchOver />
    <Countdown />
    <DeployScreen />
    <Loader />
    </div>
  )
}
