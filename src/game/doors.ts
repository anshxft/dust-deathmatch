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
/** Which way each door was last swung: 1 into the room, -1 out, always away from whoever opened it. */
let dirs: number[] = []

export function setDoors(next: DoorLeaf[]): void {
  leaves = next
  open = next.map(() => false)
  dirs = next.map(() => 1)
}

export const isDoorOpen = (i: number): boolean => open[i] === true
export const doorDir = (i: number): number => dirs[i] ?? 1

/** Centre and yaw of a leaf that is `t` of the way open (0 shut, 1 swung back into the room). */
export function leafPose(d: DoorLeaf, t: number, dir = 1): { pos: Vec3; yaw: number } {
  const yaw = d.shut + d.swing * dir * t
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

/** `p` measured from the middle of the shut leaf: across it (to either face) and along it. */
function fromLeaf(d: DoorLeaf, p: { x: number; z: number }) {
  const { pos } = leafPose(d, 0)
  const [dx, dz] = [p.x - pos[0], p.z - pos[2]]
  return { across: dx * Math.sin(d.shut) + dz * Math.cos(d.shut), along: dx * Math.cos(d.shut) - dz * Math.sin(d.shut) }
}

export function openDoor(i: number, from?: Feet): void {
  if (open[i]) return
  open[i] = true
  if (from) dirs[i] = fromLeaf(leaves[i], from).across * fromLeaf(leaves[i], { x: leafPose(leaves[i], 1).pos[0], z: leafPose(leaves[i], 1).pos[2] }).across > 0 ? -1 : 1
}

/** How near the face of a door you have to be for walking into it to shove it open. */
const PUSH_REACH = 0.7

/** Walking into a shut door pushes it open. `wish` is the direction the player is trying to move. */
export function pushDoor(feet: Feet, wishX: number, wishZ: number): void {
  for (let i = 0; i < leaves.length; i += 1) {
    const d = leaves[i]
    if (open[i] || doorwayDistance(d, feet) > 1.2) continue
    const { across, along } = fromLeaf(d, feet)
    const into = -(wishX * Math.sin(d.shut) + wishZ * Math.cos(d.shut)) * Math.sign(across)
    if (Math.abs(across) < PUSH_REACH && Math.abs(along) < d.w / 2 + 0.15 && into > 0.4) openDoor(i, feet)
  }
}

/** Opens a shut door, or shuts an open one unless somebody is standing in it. Returns whether it moved. */
export function toggleDoor(i: number, everyone: Feet[], by: Feet = everyone[0]): boolean {
  if (!open[i]) {
    openDoor(i, by)
    return true
  }
  if (everyone.some((p) => doorwayDistance(leaves[i], p) < CLEAR)) return false
  open[i] = false
  return true
}
