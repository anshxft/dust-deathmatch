import { Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Dummy } from './scene/Dummy'
import { Atmosphere } from './scene/Atmosphere'
import { detectQuality, QUALITY } from './scene/atmosphereConfig'
import { TownMap } from './map/TownMap'
import { TOWN_SPAWNS } from './map/town'
import { ClickToPlay, FpsMeter, Hud } from './ui/Hud'
import { Weapon } from './weapons/Weapon'

const SPAWN = TOWN_SPAWNS[1].pos
const QUALITY_LEVEL = detectQuality()
const SHOW_PERF = new URLSearchParams(window.location.search).has('perf')
/** Practice dummies spread through the town until bots arrive. */
const DUMMIES: Array<[number, number, number]> = [
  [2, 0, 8],
  [-5, 0, -8],
  [0, 0, -30],
  [-21, 0, 15],
  [21, 0, -20],
  [0, 6, -50],
  [38, 1, -5],
  [-45, 0, -2],
]

export default function App() {
  const player = useRef<PlayerHandle>(null)
  return (
    <div className="relative h-full w-full">
    <Canvas shadows dpr={QUALITY[QUALITY_LEVEL].dpr} camera={{ fov: 75, near: 0.05, far: 500 }}>
      <Atmosphere quality={QUALITY_LEVEL} />
      <Suspense fallback={null}>
        <Physics timeStep="vary">
          <TownMap />
          <Player ref={player} spawn={SPAWN} />
        </Physics>
        <group name="targets">
          {DUMMIES.map((p, i) => (
            <Dummy key={i} id={`dummy-${i}`} position={p} />
          ))}
        </group>
        <Weapon player={player} />
      </Suspense>
    </Canvas>
    <Hud />
    {SHOW_PERF && <FpsMeter />}
    <ClickToPlay />
    </div>
  )
}
