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
import { ClickToPlay, FpsMeter, Hud } from './ui/Hud'
import { Weapon } from './weapons/Weapon'

const PLAYER_SPAWN_INDEX = 1
const SPAWN = TOWN_SPAWNS[PLAYER_SPAWN_INDEX].pos
const QUALITY_LEVEL = detectQuality()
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
            <Bots count={9} playerSpawn={PLAYER_SPAWN_INDEX} />
            <PlayerHitbox player={player} />
          </group>
        </Physics>
        <Weapon player={player} />
      </Suspense>
    </Canvas>
    <Hud />
    {SHOW_PERF && <FpsMeter />}
    <ClickToPlay />
    </div>
  )
}
