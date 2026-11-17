import { CuboidCollider, RigidBody } from '@react-three/rapier'

type Box = { pos: [number, number, number]; size: [number, number, number]; color: string; rot?: [number, number, number] }

const W = 40
const D = 130
const CZ = -45 // room spans z from +20 to -110
const WALL_H = 6
const wall = '#b9a07c'
const crate = '#8a6a44'

const boxes: Box[] = [
  { pos: [0, WALL_H / 2, CZ - D / 2], size: [W, WALL_H, 0.5], color: wall },
  { pos: [0, WALL_H / 2, CZ + D / 2], size: [W, WALL_H, 0.5], color: wall },
  { pos: [-W / 2, WALL_H / 2, CZ], size: [0.5, WALL_H, D], color: wall },
  { pos: [W / 2, WALL_H / 2, CZ], size: [0.5, WALL_H, D], color: wall },
  // crates of several heights
  { pos: [-6, 0.5, 2], size: [1, 1, 1], color: crate },
  { pos: [-4, 0.75, 2], size: [1.5, 1.5, 1.5], color: crate },
  { pos: [-1.5, 1, 2], size: [2, 2, 2], color: crate },
  // peek wall
  { pos: [6, 1, -2], size: [4, 2, 0.4], color: wall },
  // ramp
  { pos: [10, 0.9, 8], size: [3, 0.3, 7], color: '#9c8466', rot: [-0.27, 0, 0] },
]

// stairs: 8 steps of 0.25 m
for (let i = 0; i < 8; i += 1) {
  boxes.push({ pos: [-12, 0.125 + i * 0.125, 6 - i * 0.5], size: [3, 0.25 + i * 0.25, 0.5], color: '#a68b68' })
}

export function TestRoom() {
  return (
    <group name="world">
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[W / 2, 0.5, D / 2]} position={[0, -0.5, CZ]} />
      </RigidBody>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, CZ]} receiveShadow name="floor">
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#cdb48e" />
      </mesh>
      {boxes.map((b, i) => (
        <RigidBody key={i} type="fixed" colliders="cuboid" position={b.pos} rotation={b.rot}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={b.size} />
            <meshStandardMaterial color={b.color} />
          </mesh>
        </RigidBody>
      ))}
    </group>
  )
}
