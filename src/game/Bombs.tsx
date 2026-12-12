import { useEffect, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { PlayerHandle } from '../player/Player'
import { sfx } from '../audio/sfx'
import { damageTarget } from '../weapons/targets'
import { impact } from '../weapons/particles'
import { useLobby } from './boot'
import { DEFUSE_REACH, tickBombs } from './bombSquad'
import { BOMB_SPOTS } from './bombSpots'
import { getBombs, resetBombs, setBombs, useBombs } from './bombStore'
import { endMatchNow, isMatchLive } from './matchStore'

const BLAST_RADIUS = 9
/** a new bomb is never planted this close to the player: finding it is the game */
const PLANT_CLEAR = 25
const MESSAGES = { planted: 'Bomb planted. Find it on the map', defused: 'Bomb defused', blast: 'A bomb went off' } as const

/** Three red sticks strapped together with a blinking lamp, under a red light column that shows over the roofs. */
function BombModel() {
  const lamp = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (lamp.current) lamp.current.visible = Math.sin(clock.elapsedTime * 9) > 0
  })
  return (
    <group>
      {[-0.16, 0, 0.16].map((x) => (
        <mesh key={x} position={[x, 0.16, 0]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.075, 0.075, 0.62, 10]} />
          <meshStandardMaterial color="#a3261c" roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.27, 0]}>
        <boxGeometry args={[0.52, 0.07, 0.24]} />
        <meshStandardMaterial color="#1b1b1b" roughness={0.5} />
      </mesh>
      <mesh ref={lamp} position={[0, 0.36, 0]}>
        <sphereGeometry args={[0.06, 10, 8]} />
        <meshBasicMaterial color="#ff5747" />
      </mesh>
      {/* starts above head height, so it marks the spot from afar without blinding whoever is defusing */}
      <mesh position={[0, 13, 0]}>
        <cylinderGeometry args={[0.18, 0.4, 18, 12, 1, true]} />
        <meshBasicMaterial color="#ff5747" transparent opacity={0.28} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

/** Runs Bomb Squad: does nothing in the other modes. */
export function Bombs({ player }: { player: RefObject<PlayerHandle | null> }) {
  const on = useLobby().mode === 'bomb'
  const spot = useBombs((s) => s.live?.spot ?? null)

  useEffect(() => {
    resetBombs()
  }, [on])

  useFrame((_, rawDt) => {
    const pl = player.current
    if (!on || !pl || !isMatchLive()) return
    const s = getBombs()
    const feet = pl.getFeet()
    const at = s.live ? BOMB_SPOTS[s.live.spot] : null
    const near = !!at && !pl.isDead() && Math.hypot(feet.x - at[0], feet.z - at[2]) < DEFUSE_REACH
    const { state, event } = tickBombs(s, Math.min(rawDt, 0.25), near && pl.input().interact, BOMB_SPOTS.length, Math.random, (i) => Math.hypot(feet.x - BOMB_SPOTS[i][0], feet.z - BOMB_SPOTS[i][2]) > PLANT_CLEAR)
    if (event === 'planted') sfx.play('step', 1.6)
    if (event === 'blast' && at) {
      for (let i = 0; i < 24; i += 1) impact('dust', [at[0] + (Math.random() - 0.5) * 5, Math.random() * 2.5, at[2] + (Math.random() - 0.5) * 5], [0, 1, 0])
      if (!pl.isDead() && Math.hypot(feet.x - at[0], feet.z - at[2]) < BLAST_RADIUS) damageTarget('player', 400, false, 'Bomb')
    }
    setBombs({ ...s, ...state, near, message: event ? { text: MESSAGES[event], at: performance.now() } : s.message })
    if (state.result) endMatchNow(state.result === 'won' ? 'player' : null)
  })

  if (!on || spot === null) return null
  return (
    <group position={BOMB_SPOTS[spot]}>
      <BombModel />
    </group>
  )
}
