import layout from './vault.json'
import { besideWall, HIDDEN, WALL_T, type BuildingDef, type Side, type Solid, type Vec3 } from './building'
import type { KitPiece } from './detail'

/**
 * Walk-in steel vault in the bank's back corner (modelled in Blender from vault.json: kit_landmarks.py). The model is
 * one kit piece facing the street; its colliders are invisible boxes: the steel walls and ceiling, the front wall
 * round a man-sized clear opening inside the round door's hole, the open door, and the shelving inside.
 */

const [U, V] = layout.room
const H = layout.height
const T = layout.wall
const { x: DX, r: R, thick: THICK, clear } = layout.door
const [CLEAR_W, SILL, HEAD] = clear
const HINGE_X = DX + R + 0.12
const FACING: Record<Side, number> = { e: Math.PI / 2, w: -Math.PI / 2, s: 0, n: Math.PI }

/** Kit-local boxes (x along the vault front, z out through the door, y up). */
const LOCAL: Array<[number, number, number, number, number, number]> = [
  [-U / 2, U / 2, 0, H, -V / 2, -V / 2 + T], // back
  [-U / 2, -U / 2 + T, 0, H, -V / 2, V / 2], // sides
  [U / 2 - T, U / 2, 0, H, -V / 2, V / 2],
  [-U / 2, U / 2, H - 0.15, H, -V / 2, V / 2], // ceiling
  // front wall round the clear opening
  [-U / 2, DX - CLEAR_W / 2, 0, H, V / 2 - T, V / 2],
  [DX + CLEAR_W / 2, U / 2, 0, H, V / 2 - T, V / 2],
  [DX - CLEAR_W / 2, DX + CLEAR_W / 2, 0, SILL, V / 2 - T, V / 2],
  [DX - CLEAR_W / 2, DX + CLEAR_W / 2, HEAD, H, V / 2 - T, V / 2],
  // the door, swung 90 degrees out on its hinge
  [HINGE_X - THICK, HINGE_X + 0.05, layout.door.cy - R, layout.door.cy + R, V / 2 + 0.1, V / 2 + 0.12 + 2 * R],
  // gold shelves on the back wall, deposit boxes on the side
  [-U / 2 + T, U / 2 - T - 0.6, 0, 2, -V / 2 + T, -V / 2 + T + 0.42],
  [U / 2 - T - 0.2, U / 2 - T, 0.3, 2.25, -(V / 2 - T - 0.5), V / 2 - T - 0.9],
]

/** Where the vault stands in the bank: its back and side against the back corner of the room, door to the street. */
function placement(def: BuildingDef, front: Side): { centre: Vec3; yaw: number } {
  const alongX = front === 'n' || front === 's'
  const len = (alongX ? def.w : def.d) - WALL_T * 2
  const depth = (alongX ? def.d : def.w) - WALL_T * 2
  return { centre: besideWall(def, front, len / 2 - U / 2, -(WALL_T + depth - V / 2), 0), yaw: FACING[front] }
}

/** The vault's invisible colliders and its model, for a bank with this front. */
export function vaultParts(def: BuildingDef, front: Side): { solids: Solid[]; piece: KitPiece } {
  const { centre, yaw } = placement(def, front)
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const quarter = Math.abs(s) > 0.5 // yaw is a multiple of 90 degrees: sizes swap on the quarter turns
  const solids = LOCAL.map(([x0, x1, y0, y1, z0, z1]): Solid => {
    const [lx, lz] = [(x0 + x1) / 2, (z0 + z1) / 2]
    const [sx, sz] = [x1 - x0, z1 - z0]
    return {
      pos: [centre[0] + lx * c + lz * s, (y0 + y1) / 2, centre[2] - lx * s + lz * c],
      size: quarter ? [sz, y1 - y0, sx] : [sx, y1 - y0, sz],
      color: HIDDEN,
    }
  })
  return { solids, piece: { kind: 'vault', pos: centre, yaw, sx: 1, sy: 1 } }
}

/** Vault footprint (along the bank's front wall, inward from it), for laying out the rest of the room. */
export const VAULT_ROOM = { u: U, v: V }
