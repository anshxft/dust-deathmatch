import { Suspense, useRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Player, type PlayerHandle } from './player/Player'
import { Dummy } from './scene/Dummy'
import { TestRoom } from './scene/TestRoom'
import { ClickToPlay, Hud } from './ui/Hud'
import { Weapon } from './weapons/Weapon'

const SPAWN: [number, number, number] = [0, 2, 8]
const DUMMY_DISTANCES = [5, 15, 30, 60, 100]

export default function App() {
  const player = useRef<PlayerHandle>(null)
  return (
    <div className="relative h-full w-full">
    <Canvas shadows camera={{ fov: 75, near: 0.05, far: 500 }}>
      <color attach="background" args={['#d9b98a']} />
      <fog attach="fog" args={['#d9b98a', 40, 160]} />
      <hemisphereLight args={['#ffe2b8', '#6b5640', 0.9]} />
      <directionalLight position={[20, 30, 10]} intensity={2.2} color="#ffd29a" castShadow shadow-mapSize={[2048, 2048]}>
        <orthographicCamera attach="shadow-camera" args={[-40, 40, 40, -40, 1, 150]} />
      </directionalLight>
      <Suspense fallback={null}>
        <Physics>
          <TestRoom />
          <Player ref={player} spawn={SPAWN} />
        </Physics>
        <group name="targets">
          {DUMMY_DISTANCES.map((d, i) => (
            <Dummy key={d} id={`dummy-${d}`} position={[(i - 2) * 2.5, 0, SPAWN[2] - d]} />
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
