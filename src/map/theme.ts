/**
 * Which map is being played. Both share one layout (walls, cover, spawns, bots' paths); only the look and the
 * weather differ. Read once at start-up, because the town is built when its modules load: switching reloads the page.
 */
export type MapId = 'sand' | 'snow'

export const MAPS: Record<MapId, { name: string; blurb: string; image: string }> = {
  sand: { name: 'Dust Gulch', blurb: 'Western town, high sun, blowing dust', image: '/maps/sand.jpg' },
  snow: { name: 'Silver Creek', blurb: 'Winter town, low sun, falling snow', image: '/maps/snow.jpg' },
}

const KEY = 'dd-map'
const isMap = (v: unknown): v is MapId => v === 'sand' || v === 'snow'

function readMap(): MapId {
  if (typeof window === 'undefined') return 'snow'
  const fromUrl = new URLSearchParams(window.location.search).get('map')
  if (isMap(fromUrl)) return fromUrl
  try {
    const saved = window.localStorage.getItem(KEY)
    if (isMap(saved)) return saved
  } catch {
    // storage blocked (private window): play the default map
  }
  return 'snow'
}

export const MAP: MapId = readMap()
export const SNOW = MAP === 'snow'

export function chooseMap(id: MapId): void {
  if (id === MAP) return
  const url = new URL(window.location.href)
  try {
    window.localStorage.setItem(KEY, id)
    url.searchParams.delete('map')
  } catch {
    url.searchParams.set('map', id) // no storage: carry the choice in the address
  }
  window.location.replace(url)
}
