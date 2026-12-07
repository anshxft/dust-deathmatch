import type { Vec3 } from '../map/building'
import type { DoorLeaf } from '../map/detail'

/**
 * Which of the town's doors stand open. All start shut; the player opens and shuts them with F, bots push them open as
 * they reach them. Kept out of React so the weapon loop and the door mesh read the same thing every frame.
 */

/** How close (horizontal, from the middle of the doorway) F works from. */
const USE_RANGE = 1.7
/** A door never swings shut on anyone nearer than this to the middle of its doorway. */
const CLEAR = 0.95

type Feet = { x: number; y: number; z: number }

let leaves: DoorLeaf[] = []
let open: boolean[] = []

export function setDoors(next: DoorLeaf[]): void {
  leaves = next
  open = next.map(() => false)
}

export const isDoorOpen = (i: number): boolean => open[i] === true

/** Centre and yaw of a leaf that is `t` of the way open (0 shut, 1 swung back into the room). */
export function leafPose(d: DoorLeaf, t: number): { pos: Vec3; yaw: number } {
  const yaw = d.shut + d.swing * t
  return { pos: [d.hinge[0] + (Math.cos(yaw) * d.w) / 2, d.hinge[1], d.hinge[2] - (Math.sin(yaw) * d.w) / 2], yaw }
}

/** Horizontal distance from `p` to the middle of the doorway; Infinity when `p` is on another floor. */
export function doorwayDistance(d: DoorLeaf, p: Feet): number {
  if (Math.abs(p.y - (d.hinge[1] - 1.1)) > 1.2) return Infinity
  const { pos } = leafPose(d, 0)
  return Math.hypot(p.x - pos[0], p.z - pos[2])
}

export function nearestDoor(feet: Feet): number | null {
  let best: number | null = null
  let bestAt = USE_RANGE
  for (let i = 0; i < leaves.length; i += 1) {
    const at = doorwayDistance(leaves[i], feet)
    if (at < bestAt) {
      best = i
      bestAt = at
    }
  }
  return best
}

export function openDoor(i: number): void {
  open[i] = true
}

/** Opens a shut door, or shuts an open one unless somebody is standing in it. Returns whether it moved. */
export function toggleDoor(i: number, everyone: Feet[]): boolean {
  if (open[i] && everyone.some((p) => doorwayDistance(leaves[i], p) < CLEAR)) return false
  open[i] = !open[i]
  return true
}
