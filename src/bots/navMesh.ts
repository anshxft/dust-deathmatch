import { init, NavMeshQuery } from 'recast-navigation'
import { generateSoloNavMesh } from 'recast-navigation/generators'
import type { Solid } from '../map/building'
import type { Bounds, Point2 } from './navGrid'

/**
 * Recast/Detour navmesh for bot routes (recast-navigation-js, MIT). Paths come out as the shortest corner-to-corner
 * line through walkable polygons, so bots take real corners instead of grid steps. The grid stays as the fallback
 * (until the WASM is ready, or if a query fails) and for per-step collision.
 */

const CS = 0.25
const CH = 0.1
/** Eroded wider than the grid's 0.35 m inflation, so a mesh corner never lands in a cell the grid calls blocked. */
const AGENT_RADIUS = 1.0
const AGENT_HEIGHT = 1.8
/** Boardwalks and sills (0.25 m) are stepped onto, like the player's 0.4 m autostep. */
const AGENT_CLIMB = 0.4
/** Snap start/goal only to ground-level polygons, never a rooftop or balcony above. */
const HALF_EXTENTS = { x: 2, y: 0.6, z: 2 }

let query: NavMeshQuery | null = null

/** One triangle soup: the ground quad plus a box for every solid. */
function townGeometry(solids: Solid[], b: Bounds): { positions: number[]; indices: number[] } {
  const positions = [b.minX, 0, b.minZ, b.maxX, 0, b.minZ, b.maxX, 0, b.maxZ, b.minX, 0, b.maxZ]
  const indices = [0, 2, 1, 0, 3, 2]
  // 12 triangles per box, wound counter-clockwise seen from outside (Recast wants upward-facing tops)
  const BOX = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]
  for (const s of solids) {
    const [x, y, z] = s.pos
    const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2]
    const base = positions.length / 3
    for (const yy of [y - hy, y + hy]) positions.push(x - hx, yy, z - hz, x + hx, yy, z - hz, x + hx, yy, z + hz, x - hx, yy, z + hz)
    for (const i of BOX) indices.push(base + i)
  }
  return { positions, indices }
}

/** Builds the navmesh once; returns false (grid fallback stays in use) if generation fails. */
export async function buildNavMesh(solids: Solid[], bounds: Bounds): Promise<boolean> {
  if (query) return true // once per page (StrictMode mounts twice; the town never changes)
  await init()
  const { positions, indices } = townGeometry(solids, bounds)
  const res = generateSoloNavMesh(positions, indices, {
    cs: CS,
    ch: CH,
    walkableRadius: Math.ceil(AGENT_RADIUS / CS),
    walkableHeight: Math.ceil(AGENT_HEIGHT / CH),
    walkableClimb: Math.floor(AGENT_CLIMB / CH),
    walkableSlopeAngle: 45,
    maxEdgeLen: 48,
    maxSimplificationError: 1.1,
    minRegionArea: 8,
    mergeRegionArea: 20,
  })
  if (!res.success) return false
  query = new NavMeshQuery(res.navMesh)
  return true
}

/** Shortest ground route a→b, or null when the mesh isn't ready or no route exists. */
export function meshPath(from: Point2, to: Point2): Point2[] | null {
  if (!query) return null
  const { success, path } = query.computePath({ x: from[0], y: 0, z: from[1] }, { x: to[0], y: 0, z: to[1] }, { halfExtents: HALF_EXTENTS })
  if (!success || path.length === 0) return null
  const end = path[path.length - 1]
  // Detour returns a partial path toward the nearest reachable poly when the goal is cut off: treat that as no route
  if (Math.hypot(end.x - to[0], end.z - to[1]) > 1.5) return null
  return path.map((p) => [p.x, p.z] as Point2)
}
