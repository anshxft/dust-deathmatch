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
/** From here the HUD says how far the sealed crate is. */
const NOTICE = 14
/** how long the light beam stands after a lid opens, seconds */
const BEAM_SEC = 2.6
const MOTES = 14
/** Zama yellow while sealed, a cool cyan for the motes around it */
const SEALED_COLOR = '#ffd208'
const MOTE_COLOR = '#7fe7ff'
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

/** bright at the lid, gone at the top: the light that comes out of an opened crate */
const BEAM_TEX = (() => {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createLinearGradient(0, 64, 0, 0)
    grad.addColorStop(0, 'rgba(255,255,255,0.9)')
    grad.addColorStop(0.4, 'rgba(255,255,255,0.3)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 4, 64)
  }
  return new THREE.CanvasTexture(c)
})()

/** open-ended cone standing on its base, shared by every crate */
const BEAM_GEO = new THREE.CylinderGeometry(0.7, 0.34, 7, 20, 1, true).translate(0, 3.5, 0)
/** the motes never leave this, so three can skip the ones behind the camera */
const MOTE_BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6)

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
  const beam = useRef<THREE.Mesh>(null)
  const openedAt = useRef<number | null>(null)
  const motes = useRef<THREE.Points>(null)
  const moteBuffer = useMemo(() => new Float32Array(MOTES * 3), [])
  const [x, y, z] = CRATE_SPOTS[index]
  const color = state.tier ? LOOT[state.tier].color : SEALED_COLOR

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
    if (beam.current) {
      if (state.status === 'open') openedAt.current ??= t
      else openedAt.current = null
      const age = openedAt.current === null ? Infinity : t - openedAt.current
      // shoots up fast, then thins out; a faint one stands while the chain is still drawing
      const power = state.status === 'opening' ? 0.3 + Math.sin(t * 12) * 0.1 : Math.max(0, 1 - age / BEAM_SEC)
      beam.current.visible = power > 0
      beam.current.scale.set(0.5 + power * 0.7, Math.min(1, state.status === 'opening' ? 0.45 : age * 5), 0.5 + power * 0.7)
      ;(beam.current.material as THREE.MeshBasicMaterial).opacity = power * 0.85
    }
    if (motes.current) {
      motes.current.visible = state.status !== 'open'
      const speed = state.status === 'opening' ? 1.6 : 0.22
      const at = motes.current.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < MOTES; i++) {
        const rise = (t * speed + i / MOTES) % 1
        const turn = i * 2.4 + t * 0.4
        const reach = 0.62 - rise * 0.25
        at.setXYZ(i, Math.cos(turn) * reach, 0.15 + rise * 1.5, Math.sin(turn) * reach)
      }
      at.needsUpdate = true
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
      <mesh ref={beam} geometry={BEAM_GEO} position={[0, CRATE_SIZE * 0.6, 0]} visible={false}>
        <meshBasicMaterial map={BEAM_TEX} color={color} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <points ref={motes}>
        <bufferGeometry boundingSphere={MOTE_BOUNDS}>
          <bufferAttribute attach="attributes-position" args={[moteBuffer, 3]} />
        </bufferGeometry>
        <pointsMaterial map={GLOW_TEX} color={MOTE_COLOR} size={0.09} transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
      </points>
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
    let closest = NOTICE
    getChain().crates.forEach((c, i) => {
      if (c.status !== 'closed') return
      const [x, y, z] = CRATE_SPOTS[i]
      const d = Math.hypot(feet.x - x, feet.z - z) + Math.abs(feet.y - y) * 0.5
      closest = Math.min(closest, d)
      if (d < best) {
        best = d
        near = i
      }
    })
    setNearCrate(near, near === null && closest < NOTICE ? Math.round(closest) : null)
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
