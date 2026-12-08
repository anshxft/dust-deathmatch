import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { dressGun } from '../weapons/gunLook'
import { GUN_MODELS } from '../weapons/Weapon'
import { FX_LAYER } from '../weapons/hitscan'
import { LOOT } from '../chain/rules'
import { useItems, type Item } from './crateLoot'
import { useDrops, type Drop } from './droppedGuns'
import { PickupModel } from './Pickups'
import { mountScope, SCOPE_URL, useScopeModels } from './scopeMesh'
import { useScopeDrops, type ScopeDrop } from './scopes'

const noRay = () => {}
/** A gun is a few pixels at this range but several draw calls. */
const DRAW_DIST = 40

/** A model lying on its side, ready to be put on the floor. */
function lieFlat(model: THREE.Object3D, scale: number, size: THREE.Vector3): THREE.Group {
  dressGun(model, scale)
  model.traverse((o) => {
    ;(o as THREE.Mesh).raycast = noRay
    o.castShadow = false // the sun's shadow map is baked once; a gun dropped later cannot be in it
  })
  const flat = new THREE.Group()
  flat.add(model)
  flat.scale.setScalar(scale)
  flat.rotation.x = Math.PI / 2
  flat.position.y = (size.z * scale) / 2 + 0.01
  return flat
}

/** A thing to pick up: the model, a ring on the floor under it, not drawn from far away. */
function Loot({ obj, pos, yaw, ring }: { obj: THREE.Object3D; pos: Drop['pos']; yaw: number; ring: string }) {
  const group = useRef<THREE.Group>(null)
  useFrame(({ camera }) => {
    const g = group.current
    if (g) g.visible = camera.position.distanceTo(g.position) < DRAW_DIST
  })
  return (
    <group ref={group} position={pos}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} raycast={noRay} onUpdate={(o) => o.layers.set(FX_LAYER)}>
        <ringGeometry args={[0.46, 0.54, 24]} />
        <meshBasicMaterial color={ring} transparent opacity={0.4} depthWrite={false} />
      </mesh>
      {/* yaw on its own group: on the gun itself it would be applied before the roll and tip the barrel up */}
      <group rotation-y={yaw}>
        <primitive object={obj} />
      </group>
    </group>
  )
}

function GunOnGround({ drop }: { drop: Drop }) {
  const { url, len } = GUN_MODELS[drop.gun]
  const { scene } = useGLTF(url)
  const sights = useScopeModels()
  const obj = useMemo(() => {
    const model = scene.clone()
    const box = new THREE.Box3().setFromObject(model) // models point along +X
    const size = box.getSize(new THREE.Vector3())
    if (drop.scope) mountScope(model, drop.gun, drop.scope, sights[drop.scope])
    model.position.sub(box.getCenter(new THREE.Vector3()))
    return lieFlat(model, len / size.x, size)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sights holds the cached GLTF scenes, which never change
  }, [scene, len, drop.gun, drop.scope])
  return <Loot obj={obj} pos={drop.pos} yaw={drop.key * 2.4} ring="#ffd27a" />
}

/** Drawn at twice life size: a real scope on the floor is a dark speck. */
const SCOPE_SCALE = 2

function ScopeOnGround({ drop }: { drop: ScopeDrop }) {
  const { scene } = useGLTF(SCOPE_URL[drop.kind])
  const obj = useMemo(() => {
    const model = scene.clone()
    const box = new THREE.Box3().setFromObject(model)
    model.position.sub(box.getCenter(new THREE.Vector3()))
    return lieFlat(model, SCOPE_SCALE, box.getSize(new THREE.Vector3()))
  }, [scene])
  return <Loot obj={obj} pos={drop.pos} yaw={drop.key * 2.4} ring="#7fd4ff" />
}

function AmmoBox() {
  return (
    <group>
      <mesh position={[0, 0.1, 0]} raycast={noRay}>
        <boxGeometry args={[0.34, 0.2, 0.2]} />
        <meshStandardMaterial color="#5c6b3d" roughness={0.7} metalness={0.2} />
      </mesh>
      {[-0.1, -0.03, 0.04, 0.11].map((x) => (
        <mesh key={x} position={[x, 0.23, 0]} raycast={noRay}>
          <cylinderGeometry args={[0.018, 0.022, 0.09, 8]} />
          <meshStandardMaterial color="#c99b45" roughness={0.35} metalness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

/** Crate loot that is not a gun or a sight. */
function ItemOnGround({ item }: { item: Item }) {
  return (
    <group position={item.pos}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} raycast={noRay} onUpdate={(o) => o.layers.set(FX_LAYER)}>
        <ringGeometry args={[0.28, 0.34, 24]} />
        <meshBasicMaterial color={LOOT[item.tier].color} transparent opacity={0.55} depthWrite={false} />
      </mesh>
      {item.kind === 'ammo' ? (
        <AmmoBox />
      ) : (
        <group position={[0, item.kind === 'armor' ? 0.32 : 0.12, 0]}>
          <PickupModel kind={item.kind === 'armor' ? 'armor' : 'inhaler'} />
        </group>
      )}
    </group>
  )
}

/** Every gun, scope and crate item lying on the ground. */
export function GroundGuns() {
  const drops = useDrops()
  const scopes = useScopeDrops()
  const items = useItems()
  return (
    <>
      {drops.map((d) => (
        <GunOnGround key={d.key} drop={d} />
      ))}
      {scopes.map((d) => (
        <ScopeOnGround key={`s${d.key}`} drop={d} />
      ))}
      {items.map((d) => (
        <ItemOnGround key={`i${d.key}`} item={d} />
      ))}
    </>
  )
}
