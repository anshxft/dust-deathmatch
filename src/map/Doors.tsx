import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody, type RapierCollider } from '@react-three/rapier'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { livingActors } from '../bots/actors'
import { doorDir, doorwayDistance, isDoorOpen, leafPose, openDoor, setDoors } from '../game/doors'
import { sfx } from '../audio/sfx'
import type { DoorLeaf } from './detail'

/** A ledged-and-braced plank door, 1 wide (scaled to the doorway): group 0 timber, group 1 the iron handles. */
const GEO = doorGeometry()
const IRON = new THREE.MeshStandardMaterial({ color: '#25211e', metalness: 0.7, roughness: 0.45 })

function doorGeometry(): THREE.BufferGeometry {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z)
  const wood = [box(1, 2.2, 0.05, 0, 0, 0)]
  const iron: THREE.BufferGeometry[] = []
  for (const face of [-1, 1]) {
    for (const y of [-0.82, 0, 0.82]) wood.push(box(0.92, 0.16, 0.025, 0, y, face * 0.036))
    for (const y of [-0.41, 0.41]) wood.push(box(1.05, 0.11, 0.02, 0, y, face * 0.034, 0.64))
    iron.push(box(0.07, 0.2, 0.012, 0.36, -0.06, face * 0.055), box(0.05, 0.035, 0.05, 0.36, -0.06, face * 0.08))
    for (const y of [-0.82, 0.82]) iron.push(box(0.34, 0.045, 0.008, -0.33, y, face * 0.052)) // strap hinges
  }
  return mergeGeometries([mergeGeometries(wood), mergeGeometries(iron)], true)
}
const UP = new THREE.Vector3(0, 1, 0)
const SWING_SEC = 0.3
/** Bots shoulder a door open from this far, early enough that they don't walk through the leaf. */
const BOT_OPENS = 1.8

/** Every town door as one instanced mesh, each with a collider that swings with its leaf. */
export function Doors({ doors, material }: { doors: DoorLeaf[]; material: THREE.Material }) {
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(GEO, [material, IRON], doors.length)
    doors.forEach((d, i) => place(im, i, d, 0))
    // no shadow casting: the sun's shadow map is baked once and a shut door's shadow would stay behind when it opens
    im.receiveShadow = true
    im.userData.penetrable = doors.map(() => true)
    im.userData.surface = 'planks'
    im.computeBoundingSphere()
    im.boundingSphere!.radius += 2 // swung leaves stay inside it
    return im
  }, [doors, material])
  const colliders = useRef<Array<RapierCollider | null>>([])
  const swung = useRef<number[]>([])

  useEffect(() => {
    setDoors(doors)
    swung.current = doors.map(() => 0)
  }, [doors])

  useFrame((_, dt) => {
    const bots = livingActors().filter((a) => a.kind === 'bot').map((a) => a.feet())
    let moved = false
    for (let i = 0; i < swung.current.length; i += 1) {
      if (!isDoorOpen(i)) {
        const bot = bots.find((p) => doorwayDistance(doors[i], p) < BOT_OPENS)
        if (bot) openDoor(i, bot)
      }
      const want = isDoorOpen(i) ? 1 : 0
      const t = swung.current[i]
      if (t === want) continue
      if (t === 0 || t === 1) {
        // just started moving
        sfx.playAt('switch', doors[i].hinge)
      }
      swung.current[i] = want > t ? Math.min(1, t + dt / SWING_SEC) : Math.max(0, t - dt / SWING_SEC)
      place(mesh, i, doors[i], swung.current[i])
      const { pos, yaw } = leafPose(doors[i], swung.current[i], doorDir(i))
      colliders.current[i]?.setTranslation({ x: pos[0], y: pos[1], z: pos[2] })
      colliders.current[i]?.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      moved = true
    }
    if (moved) mesh.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <primitive object={mesh} />
      <RigidBody type="fixed" colliders={false}>
        {doors.map((d, i) => {
          const { pos, yaw } = leafPose(d, 0)
          return (
            <CuboidCollider
              key={i}
              ref={(c) => {
                colliders.current[i] = c
              }}
              args={[d.w / 2, 1.1, 0.05]}
              position={pos}
              rotation={[0, yaw, 0]}
            />
          )
        })}
      </RigidBody>
    </>
  )
}

const matrix = new THREE.Matrix4()
const quat = new THREE.Quaternion()
const at = new THREE.Vector3()
const scale = new THREE.Vector3()

function place(im: THREE.InstancedMesh, i: number, d: DoorLeaf, t: number) {
  const { pos, yaw } = leafPose(d, t, doorDir(i))
  im.setMatrixAt(i, matrix.compose(at.set(...pos), quat.setFromAxisAngle(UP, yaw), scale.set(d.w, 1, 1)))
}
