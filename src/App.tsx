import { Canvas } from '@react-three/fiber'

export default function App() {
  return (
    <Canvas shadows camera={{ position: [0, 1.65, 6], fov: 75 }}>
      <color attach="background" args={['#c9a77c']} />
      <hemisphereLight args={['#ffe2b8', '#6b5640', 1.2]} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[100, 100]} />
        <meshStandardMaterial color="#8a8a8a" />
      </mesh>
    </Canvas>
  )
}
