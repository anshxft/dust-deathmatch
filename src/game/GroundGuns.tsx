import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { dressGun } from '../weapons/gunLook'
import { GUN_MODELS } from '../weapons/Weapon'
import { FX_LAYER } from '../weapons/hitscan'
import { useDrops, type Drop } from './droppedGuns'

const noRay = () => {}
/** A gun is a few pixels at this range but several draw calls. */
const DRAW_DIST = 40

function GunOnGround({ drop }: { drop: Drop }) {
  const { url, len } = GUN_MODELS[drop.gun]
  const { scene } = useGLTF(url)
  const group = useRef<THREE.Group>(null)
  const obj = useMemo(() => {
    const model = scene.clone()
    const box = new THREE.Box3().setFromObject(model) // models point along +X
    const size = box.getSize(new THREE.Vector3())
    const scale = len / size.x
    dressGun(model, scale)
    model.position.sub(box.getCenter(new THREE.Vector3()))
    model.traverse((o) => {
      ;(o as THREE.Mesh).raycast = noRay
      o.castShadow = false // the sun's shadow map is baked once; a gun dropped later cannot be in it
    })
    const flat = new THREE.Group()
    flat.add(model)
    flat.scale.setScalar(scale)
    flat.rotation.x = Math.PI / 2 // lying on its side
    flat.position.y = (size.z * scale) / 2 + 0.01
    return flat
  }, [scene, len])
  useFrame(({ camera }) => {
    const g = group.current
    if (g) g.visible = camera.position.distanceTo(g.position) < DRAW_DIST
  })
  return (
    <group ref={group} position={drop.pos}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} raycast={noRay} onUpdate={(o) => o.layers.set(FX_LAYER)}>
        <ringGeometry args={[0.46, 0.54, 24]} />
        <meshBasicMaterial color="#ffd27a" transparent opacity={0.4} depthWrite={false} />
      </mesh>
      {/* yaw on its own group: on the gun itself it would be applied before the roll and tip the barrel up */}
      <group rotation-y={drop.key * 2.4}>
        <primitive object={obj} />
      </group>
    </group>
  )
}

/** Every gun lying on the ground. */
export function GroundGuns() {
  const drops = useDrops()
  return (
    <>
      {drops.map((d) => (
        <GunOnGround key={d.key} drop={d} />
      ))}
    </>
  )
}
