import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGLTF } from '@react-three/drei'
import type { PlayerHandle } from '../player/Player'
import { openCrate, setNearCrate, useChain, getChain, type CrateState } from '../chain/chainStore'
import { LOOT } from '../chain/rules'
import { FX_LAYER } from '../weapons/hitscan'
import { CRATE_SIZE, CRATE_SPOTS } from './crateSpots'

const REACH = 2.3
/** Strongbox with a domed lid hinged at the back (scripts/blender/props.py). */
const MODEL = '/models/crate.glb'

const GLOW_TEX = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,0.9)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.35)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
  }
  return new THREE.CanvasTexture(c)
})()

function Crate({ index, state }: { index: number; state: CrateState }) {
  const { scene } = useGLTF(MODEL)
  const model = useMemo(() => {
    const copy = scene.clone(true)
    copy.traverse((o) => {
      o.layers.set(FX_LAYER)
      o.castShadow = o.receiveShadow = true
    })
    return copy
  }, [scene])
  const lid = useMemo(() => model.getObjectByName('lid'), [model])
  // a glowing billboard, not a point light: 12 real lights made every lit pixel in town pay for each crate
  const glow = useRef<THREE.Sprite>(null)
  const [x, y, z] = CRATE_SPOTS[index]
  const color = state.tier ? LOOT[state.tier].color : '#ffd27a'

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (lid) {
      // rattles while the chain decides, then swings back on its hinge
      if (state.status === 'opening') lid.rotation.x = -Math.abs(Math.sin(t * 18)) * 0.09
      else if (state.status === 'open') lid.rotation.x = Math.max(-1.9, lid.rotation.x - 0.08)
      else lid.rotation.x = 0
    }
    if (glow.current) {
      const base = state.status === 'closed' ? 0.6 + Math.sin(t * 2.5 + index) * 0.25 : state.status === 'opening' ? 2 + Math.sin(t * 20) : 3
      glow.current.material.opacity = Math.min(1, 0.25 + base * 0.2)
      glow.current.scale.setScalar(1.1 + base * 0.35)
    }
  })

  return (
    <group position={[x, y, z]} onUpdate={(g) => g.traverse((o) => o.layers.set(FX_LAYER))}>
      {/* its front faces the main street */}
      <primitive object={model} rotation-y={x > 0 ? -Math.PI / 2 : Math.PI / 2} />
      {state.status !== 'closed' && (
        <mesh position={[0, CRATE_SIZE + 0.35, 0]}>
          <sphereGeometry args={[0.12, 12, 8]} />
          <meshBasicMaterial color={color} />
        </mesh>
      )}
      <sprite ref={glow} position={[0, CRATE_SIZE + 0.4, 0]}>
        <spriteMaterial map={GLOW_TEX} color={color} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </sprite>
    </group>
  )
}

/** All mystery crates, plus the "press E" interaction for the player. */
export function Crates({ player }: { player: RefObject<PlayerHandle | null> }) {
  const crates = useChain((s) => s.crates)
  const ePrev = useRef(false)

  useFrame(() => {
    const pl = player.current
    if (!pl || pl.isDead()) {
      setNearCrate(null)
      return
    }
    const feet = pl.getFeet()
    let near: number | null = null
    let best = REACH
    getChain().crates.forEach((c, i) => {
      if (c.status !== 'closed') return
      const [x, y, z] = CRATE_SPOTS[i]
      const d = Math.hypot(feet.x - x, feet.z - z) + Math.abs(feet.y - y) * 0.5
      if (d < best) {
        best = d
        near = i
      }
    })
    setNearCrate(near)
    const e = pl.input().interact
    if (e && !ePrev.current && near !== null) void openCrate(near)
    ePrev.current = e
  })

  return (
    <>
      {crates.map((c, i) => (
        <Crate key={i} index={i} state={c} />
      ))}
    </>
  )
}
