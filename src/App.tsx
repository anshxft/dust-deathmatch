import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import { Player } from './player/Player'
import { TestRoom } from './scene/TestRoom'

export default function App() {
  return (
    <Canvas shadows camera={{ fov: 75, near: 0.05, far: 500 }}>
      <color attach="background" args={['#d9b98a']} />
      <fog attach="fog" args={['#d9b98a', 30, 120]} />
      <hemisphereLight args={['#ffe2b8', '#6b5640', 0.9]} />
      <directionalLight position={[20, 30, 10]} intensity={2.2} color="#ffd29a" castShadow shadow-mapSize={[2048, 2048]}>
        <orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 1, 100]} />
      </directionalLight>
      <Suspense fallback={null}>
        <Physics>
          <TestRoom />
          <Player />
        </Physics>
      </Suspense>
    </Canvas>
  )
}
