import { Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Dummy } from './scene/Dummy'
import { TownMap } from './map/TownMap'
import { TOWN_SPAWNS } from './map/town'
import { ClickToPlay, Hud } from './ui/Hud'
import { Weapon } from './weapons/Weapon'

const SPAWN = TOWN_SPAWNS[1].pos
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
    <Canvas shadows camera={{ fov: 75, near: 0.05, far: 500 }}>
      <color attach="background" args={['#d9b98a']} />
      <fog attach="fog" args={['#d9b98a', 60, 220]} />
      <hemisphereLight args={['#ffe2b8', '#6b5640', 0.9]} />
      <directionalLight position={[40, 60, 20]} intensity={2.2} color="#ffd29a" castShadow shadow-mapSize={[2048, 2048]}>
        <orthographicCamera attach="shadow-camera" args={[-75, 75, 75, -75, 1, 200]} />
      </directionalLight>
      <Suspense fallback={null}>
        <Physics>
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
    <ClickToPlay />
    </div>
  )
}
