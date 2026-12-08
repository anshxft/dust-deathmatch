import type { RefObject } from 'react'
import { BotModel, type BotLook } from '../bots/BotModel'
import type { MaskKind } from '../bots/soldierMasks'
import { hasStarted, useMatch } from '../game/matchStore'
import { TOWN_SPAWNS } from '../map/town'

/** Standing easy, rifle at low ready. One shared object: nothing ever changes it. */
const STANDING: RefObject<BotLook> = {
  current: { anim: 'idle', flash: 0, muzzle: 0, speed: 0, turn: 0, twist: 0, reverse: false, upperAim: false, aimPitch: 0, crouch: false, reloading: false, hitAt: 0, hitHead: false },
}
/** [right, ahead] of the player's spawn in metres and how far each turns from the camera (rad). */
const PLACES: Array<{ at: [number, number]; turn: number; color: string; mask: MaskKind }> = [
  { at: [0, 3.1], turn: 0.8, color: '#c8553d', mask: 'bandana' },
  { at: [-1.25, 4], turn: 1.05, color: '#3d7bc8', mask: 'gas' },
  { at: [1.25, 4.2], turn: -0.9, color: '#6a9c4a', mask: 'skull' },
]

/** The squad that stands in the street behind the start menu; gone once the match begins. */
export function LobbySquad({ spawn }: { spawn: number }) {
  const started = useMatch(() => hasStarted())
  if (started) return null
  const { pos, yaw } = TOWN_SPAWNS[spawn]
  return (
    <group position={[pos[0], 0, pos[2]]} rotation-y={yaw}>
      {PLACES.map(({ at, turn, color, mask }) => (
        // yaw 0 looks down -z, so a half turn faces the model back at the camera
        <group key={color} position={[at[0], 0, -at[1]]} rotation-y={Math.PI + turn}>
          <BotModel look={STANDING} color={color} mask={mask} />
        </group>
      ))}
    </group>
  )
}
