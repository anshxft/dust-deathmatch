import { Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Bots } from './bots/Bots'
import { PlayerHitbox } from './player/PlayerHitbox'
import { Atmosphere } from './scene/Atmosphere'
import { detectQuality, QUALITY } from './scene/atmosphereConfig'
import { TownMap } from './map/TownMap'
import { TOWN_SPAWNS } from './map/town'
import { FpsMeter, Hud } from './ui/Hud'
import { KillFeed, MatchClock, MatchOver, Scoreboard, StartMenu, TopBar } from './ui/MatchHud'
import { startMatch } from './game/matchStore'
import { BOT_NAMES } from './bots/Bots'
import { Crates } from './game/Crates'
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
const BOT_COUNT = 9
startMatch([{ id: 'player', name: 'You' }, ...Array.from({ length: BOT_COUNT }, (_, i) => ({ id: `bot-${i}`, name: BOT_NAMES[i] }))])
void initChain(CRATE_SPOTS.length, BOT_COUNT + 1)
const SHOW_PERF = new URLSearchParams(window.location.search).has('perf')

export default function App() {
  const player = useRef<PlayerHandle>(null)
  return (
    <div className="relative h-full w-full">
    <Canvas shadows dpr={QUALITY[QUALITY_LEVEL].dpr} camera={{ fov: 75, near: 0.05, far: 500 }}>
      <Atmosphere quality={QUALITY_LEVEL} />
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
    <KillFeed />
    <Scoreboard />
    <StartMenu />
    <MatchOver />
    <Loader />
    </div>
  )
}
