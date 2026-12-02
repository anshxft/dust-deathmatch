/** Map chunk edge (m): instanced sets are split on this grid so the renderer can frustum-cull the parts behind you. */
export const CHUNK_M = 50

/**
 * Items grouped by the map chunk their (x, z) falls in. One InstancedMesh per group gets its own bounding sphere,
 * so a set spread over the whole town no longer draws in full whenever any one instance is on screen.
 */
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
