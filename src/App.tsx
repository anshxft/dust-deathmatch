import { Suspense, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Bots } from './bots/Bots'
import { PlayerHitbox } from './player/PlayerHitbox'
import { Atmosphere } from './scene/Atmosphere'
import { detectQuality, QUALITY } from './scene/atmosphereConfig'
import { TownMap } from './map/TownMap'
import { TOWN_SPAWNS } from './map/town'
import { FpsMeter, Hud } from './ui/Hud'
import { KillFeed, LiveBoard, MatchClock, MatchOver, Scoreboard, StartMenu, TopBar } from './ui/MatchHud'
import { startMatch } from './game/matchStore'
import { lobbyFrom, MODES } from './game/lobbyConfig'
import { BOT_NAMES } from './bots/Bots'
import { Crates } from './game/Crates'
import { Pickups } from './game/Pickups'
import { CRATE_SPOTS } from './game/crateSpots'
import { initChain } from './chain/chainStore'
import { BountyBanner, ChainBadge, CratePrompt, CrateReveal, Toast } from './ui/ChainHud'
import { getSettings } from './ui/settings'
import { SpatialAudio } from './audio/SpatialAudio'
import { Radar } from './ui/Radar'
import { Weapon } from './weapons/Weapon'
import { Loader } from './ui/Loader'
import { Grenades } from './weapons/Grenades'

const PLAYER_SPAWN_INDEX = 1
const SPAWN = TOWN_SPAWNS[PLAYER_SPAWN_INDEX].pos
const SAVED_QUALITY = getSettings().quality
const QUALITY_LEVEL = SAVED_QUALITY === 'auto' ? detectQuality() : SAVED_QUALITY
const LOBBY = lobbyFrom(window.location.search)
const BOT_COUNT = LOBBY.bots
startMatch(
  [{ id: 'player', name: 'You' }, ...Array.from({ length: BOT_COUNT }, (_, i) => ({ id: `bot-${i}`, name: BOT_NAMES[i % BOT_NAMES.length] }))],
  MODES[LOBBY.mode].sec,
  MODES[LOBBY.mode].kills,
)
void initChain(CRATE_SPOTS.length, BOT_COUNT + 1)
const SHOW_PERF = new URLSearchParams(window.location.search).has('perf')

const SLOW_FPS = 45
const WARMUP_SEC = 6
const WINDOW_SEC = 3

/** Calls onSlow once if the average frame rate over a few seconds (after loading settles) is below SLOW_FPS. */
function FrameRateGuard({ onSlow }: { onSlow: () => void }) {
  const t = useRef({ age: 0, frames: 0, time: 0, fired: false })
  useFrame((_, dt) => {
    const s = t.current
    if (s.fired) return
    s.age += dt
    if (s.age < WARMUP_SEC || dt > 0.5) return // skip loading hitches and backgrounded tabs
    s.frames += 1
    s.time += dt
    if (s.time < WINDOW_SEC) return
    if (s.frames / s.time < SLOW_FPS) {
      s.fired = true
      onSlow()
    }
    s.frames = 0
    s.time = 0
  })
  return null
}

export default function App() {
  const player = useRef<PlayerHandle>(null)
  // auto mode drops resolution + heavy effects if the frame rate sags, and stays there (no flip-flopping)
  const [degraded, setDegraded] = useState(false)
  const level = degraded ? 'low' : QUALITY_LEVEL
  return (
    <div className="relative h-full w-full">
    <Canvas shadows dpr={QUALITY[level].dpr} camera={{ fov: 75, near: 0.05, far: 500 }}>
      {SAVED_QUALITY === 'auto' && QUALITY_LEVEL === 'high' && (
        <FrameRateGuard onSlow={() => setDegraded(true)} />
      )}
      <Atmosphere quality={level} shadowQuality={QUALITY_LEVEL} />
      <Suspense fallback={null}>
        <Physics timeStep="vary">
          <TownMap />
          <Player ref={player} spawn={SPAWN} spawns={TOWN_SPAWNS} />
          <group name="targets">
            <Bots count={BOT_COUNT} playerSpawn={PLAYER_SPAWN_INDEX} />
            <PlayerHitbox player={player} />
          </group>
          <Grenades player={player} />
        </Physics>
        <Weapon player={player} />
        <MatchClock />
        <SpatialAudio />
        <Crates player={player} />
        <Pickups player={player} />
      </Suspense>
    </Canvas>
    <Hud />
    {SHOW_PERF && <FpsMeter />}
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
    <StartMenu />
    <MatchOver />
    <Loader />
    </div>
  )
}
