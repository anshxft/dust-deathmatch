import type { Solid, Vec3 } from './building'
import type { KitKind, KitPiece } from './detail'

/**
 * Fence colliders drawn as Blender fence runs instead of plain boxes (kit 'fence' / 'ironfence': 2 m sections with a
 * post at one end, plus an end post closing the run). A run is any thin 1.2 m wooden wall or any iron fence box.
 */

const WOOD = '#a88a64'
const WOOD_DARK = '#7a6248'
/** Colour that marks a wrought-iron fence collider (graveyard.ts). */
export const IRON_FENCE = '#2a2826'
const SECTION = 2

const thin = (s: Solid) => Math.min(s.size[0], s.size[2]) <= 0.21 && Math.max(s.size[0], s.size[2]) >= 1.5
export const isWoodFence = (s: Solid) => (s.color === WOOD || s.color === WOOD_DARK) && s.size[1] === 1.2 && thin(s)
export const isIronFence = (s: Solid) => s.color === IRON_FENCE && thin(s)

/** One run along its long axis: sections scaled to fit the length exactly, and the closing post. */
export function fenceRun(centre: Vec3, length: number, alongX: boolean, section: KitKind, post: KitKind): KitPiece[] {
  const n = Math.max(1, Math.round(length / SECTION))
  const step = length / n
  // with yaw 0 the kit's +x is world +x; with yaw pi/2 it is world -z
  const [ux, uz] = alongX ? [1, 0] : [0, -1]
  const yaw = alongX ? 0 : Math.PI / 2
  const at = (d: number): Vec3 => [centre[0] + ux * d, 0, centre[2] + uz * d]
  const out: KitPiece[] = Array.from({ length: n }, (_, i) => ({ kind: section, pos: at(-length / 2 + (i + 0.5) * step), yaw, sx: step / SECTION, sy: 1 }))
  out.push({ kind: post, pos: at(length / 2), yaw, sx: 1, sy: 1 })
  return out
}

/** Kit pieces for every fence collider among `solids`. */
export function fencePieces(solids: Solid[]): KitPiece[] {
  return solids.flatMap((s) => {
    const alongX = s.size[0] >= s.size[2]
    const length = alongX ? s.size[0] : s.size[2]
    if (isWoodFence(s)) return fenceRun(s.pos, length, alongX, 'fence', 'fencepost')
    if (isIronFence(s)) return fenceRun(s.pos, length, alongX, 'ironfence', 'ironpost')
    return []
  })
}
