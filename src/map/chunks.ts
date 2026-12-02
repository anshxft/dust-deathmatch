/**
 * Map chunk edge (m): instanced sets are split on this grid so the renderer can skip the parts behind you (frustum)
 * and DrawDistance can skip the parts far away.
 */
export const CHUNK_M = 60

/**
 * Items grouped by the map chunk their (x, z) falls in. One InstancedMesh per group gets its own bounding sphere,
 * so a set spread over the whole town no longer draws in full whenever any one instance is on screen.
 */
/** Below this many triangles a set is cheap to draw whole: splitting it would only add draw calls (CPU). */
export const CHUNK_MIN_TRIS = 30000

/** `chunked`, but only for a set heavy enough (count x triangles each) that culling its far parts pays. */
export function chunkedIfHeavy<T>(items: T[], at: (item: T) => [number, number], trisEach: number): T[][] {
  return items.length * trisEach >= CHUNK_MIN_TRIS ? chunked(items, at) : [items]
}

export function chunked<T>(items: T[], at: (item: T) => [number, number], size = CHUNK_M): T[][] {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const [x, z] = at(item)
    const key = `${Math.floor(x / size)},${Math.floor(z / size)}`
    const g = groups.get(key)
    if (g) g.push(item)
    else groups.set(key, [item])
  }
  return [...groups.values()]
}
